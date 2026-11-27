#!/usr/bin/env node
/* Pilot server entry point.
     node server/main.js serve                       start the API, pages, reading worker and housekeeping
     node server/main.js check                       print configuration problems (exit 1 if any)
     node server/main.js staff <name> <role>         add a staff account; prints its token and authenticator secret once
                                                     (role: admin | reviewer | coordinator | analyst)
     node server/main.js staff-list                  staff accounts (no secrets)
     node server/main.js staff-totp <staffId>        a new authenticator secret for a lost phone
     node server/main.js staff-disable <staffId>     disable an account and end its sessions
     node server/main.js center-qr <center>          the center QR link (180 days) and an SVG file of it to print
     node server/main.js housekeeping                run the erasure rules now (originals, pilot end, retention)
     node server/main.js backup <dir>                consistent copy of the database and encrypted files
     node server/main.js keygen [kid]                a new line for ANSIM_KEYS
     node server/main.js audit                       verify the audit chain
   Environment: see docs/DEPLOY.md. Logs carry ids and error codes only, never health data. */
'use strict';
const fs = require('fs');
const path = require('path');
const http = require('http');
const { load, problems } = require('./config.js');
const { Store } = require('./store.js');
const { Worker } = require('./worker.js');
const { createApp } = require('./app.js');
const L = require('./llm.js');
const K = require('./crypto.js');
const QR = require('./qr.js');
const LC = require('./lifecycle.js');

const log = (...a) => console.log(new Date().toISOString(), ...a);
// error codes only, never messages (they can carry document text)
process.on('unhandledRejection', e => log('unhandled_rejection', (e && (e.code || e.name)) || 'error'));
process.on('uncaughtException', e => { log('uncaught_exception', (e && (e.code || e.name)) || 'error'); process.exit(1); });
const ROOT = path.join(__dirname, '..');

function llmFor(cfg) {
  return (dataClass, ctx) => {
    if (cfg.llm === 'replay') {
      // development only: ANSIM_REPLAY=sample/c28.json answers every upload with that stored reading, and translation
      // calls come from sample/translations.json (fictional samples), to try the screens end to end
      const f = process.env.ANSIM_REPLAY, tr = path.join(ROOT, 'sample', 'translations.json');
      return L.replay(f ? { extract: [JSON.parse(fs.readFileSync(f, 'utf8'))], translate: fs.existsSync(tr) ? JSON.parse(fs.readFileSync(tr, 'utf8')).translate : {} } : {});
    }
    return L.claude({ provider: cfg.llm, dataClass, recipients: ctx && ctx.recipients, model: process.env.ANSIM_MODEL, effort: process.env.ANSIM_EFFORT || 'high', fallbacks: process.env.ANSIM_LLM_FALLBACK !== 'off', awsRegion: process.env.AWS_REGION });
  };
}

function main(argv) {
  const cmd = argv[0], cfg = load();
  cfg.log = log;
  if (cmd === 'keygen') { console.log(K.newKey(argv[1] || 'k1')); return; }
  const bad = problems(cfg);
  if (cmd === 'check') { bad.forEach(b => console.log('-', b)); console.log(bad.length ? `${bad.length} problem(s)` : `ok (${cfg.mode})`); process.exitCode = bad.length ? 1 : 0; return; }
  if (bad.length && cmd === 'serve') { bad.forEach(b => console.error('config:', b)); process.exit(1); }
  const store = new Store({ dir: cfg.dataDir });
  if (store.ring.dev) log('warning: no ANSIM_KEYS; using a throwaway key (development only, data unreadable after restart)');
  const cli = { id: 'cli', role: 'admin' };
  if (cmd === 'staff') {
    const s = store.addStaff(argv[1], argv[2], { totp: !argv.includes('--no-totp') });
    store.audit(cli, 'staff.add', s.id, { role: s.role, totp: !!s.totpSecret });
    if (s.totpUri) fs.writeFileSync(path.join(cfg.dataDir, `staff-${s.id}-totp.svg`), QR.svg(s.totpUri, { px: 6 }));
    console.log(JSON.stringify(s, null, 1));
    if (s.totpUri) console.log(`\nScan ${path.join(cfg.dataDir, `staff-${s.id}-totp.svg`)} with an authenticator app, give the token to ${s.name} over a safe channel, then delete the SVG.`);
    return;
  }
  if (cmd === 'staff-list') { console.log(JSON.stringify(store.listStaff(), null, 1)); return; }
  if (cmd === 'staff-totp') {
    const s = store.listStaff().find(x => x.id === argv[1]); if (!s) { console.error('no such staff id'); process.exitCode = 1; return; }
    const t = store.resetTotp(s.id, s.name); store.audit(cli, 'staff.totp_reset', s.id);
    fs.writeFileSync(path.join(cfg.dataDir, `staff-${s.id}-totp.svg`), QR.svg(t.totpUri, { px: 6 }));
    console.log(JSON.stringify(t, null, 1)); return;
  }
  if (cmd === 'staff-disable') { store.disableStaff(argv[1]); store.audit(cli, 'staff.disable', argv[1]); console.log('disabled', argv[1]); return; }
  if (cmd === 'center-qr') {
    const center = String(argv[1] || ''); if (!/^[a-z0-9_-]{2,40}$/i.test(center)) { console.error('center: 2-40 letters, digits, - or _'); process.exitCode = 1; return; }
    const url = LC.uploadUrl(cfg.publicUrl, K.signToken(store.ring, { typ: 'cq', c: center }, 180 * 86400)), file = path.join(cfg.dataDir, `center-${center}-qr.svg`);
    fs.writeFileSync(file, QR.svg(url, { px: 8 })); store.audit(cli, 'center.qr', center);
    console.log(url); console.log(`QR image: ${file} (valid 180 days)`); return;
  }
  if (cmd === 'housekeeping') { console.log(JSON.stringify(LC.housekeeping(store, cfg))); return; }
  if (cmd === 'backup') {
    const dir = argv[1]; if (!dir) { console.error('usage: backup <dir>'); process.exitCode = 1; return; }
    const out = path.join(dir, `ansim-${store.iso().replace(/[:.]/g, '-')}`);
    fs.mkdirSync(out, { recursive: true });
    store.db.exec(`vacuum into '${path.join(out, 'ansim.db').replace(/'/g, "''")}'`);
    fs.cpSync(path.join(cfg.dataDir, 'blobs'), path.join(out, 'blobs'), { recursive: true });
    store.audit(cli, 'backup', null, { at: out });
    console.log('backup written to', out, '(page files stay encrypted; the database fields stay encrypted; keep ANSIM_KEYS separately)'); return;
  }
  if (cmd === 'audit') { console.log(JSON.stringify(store.verifyAudit(), null, 1)); return; }
  if (cmd !== 'serve') { console.log('usage: node server/main.js serve | check | staff <name> <role> | staff-list | staff-totp <id> | staff-disable <id> | center-qr <center> | housekeeping | backup <dir> | keygen [kid] | audit'); return; }
  const asOf = cfg.asOf ? () => cfg.asOf : null;
  const worker = new Worker({ store, llmFor: llmFor(cfg), asOf: asOf || undefined, policy: cfg.policy, log, cfg, noteOpts: { contact: cfg.contact || null } }).start(2000);
  const server = http.createServer(createApp({ store, cfg, asOf }));
  server.requestTimeout = 120000; server.headersTimeout = 20000;
  server.listen(cfg.port, cfg.host, () => log(`ansim pilot server (${cfg.mode}, llm ${cfg.llm}, messages ${cfg.notify.channel}, policy ${cfg.policy.mode}) on ${cfg.host}:${cfg.port}`));
  const stop = () => { worker.stop(); server.close(() => { store.close(); process.exit(0); }); setTimeout(() => process.exit(0), 5000).unref(); };
  process.on('SIGINT', stop); process.on('SIGTERM', stop);
}

main(process.argv.slice(2));
