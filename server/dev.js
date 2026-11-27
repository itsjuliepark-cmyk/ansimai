#!/usr/bin/env node
/* Local development server with synthetic data only.
   - data in .data/dev with a key kept in .data/dev/dev.key (so restarts can read earlier data)
   - stored readings instead of a live model (ANSIM_REPLAY, default sample/c28.json, a fictional member) and stored
     translations (sample/translations.json)
   - demo date 2026-11-23; the 4-week survey opens at once (ANSIM_SURVEY_DAYS=0) so the whole flow can be tried
   - messages go to the outbox in the review console (manual channel)
   - on first start: one staff account per role (no authenticator; production always asks for one), a personal link
     and the center QR link, printed to the console
   Run: node server/dev.js   (or npm run serve:pilot) then open http://localhost:8780/review/
        node server/dev.js --port 8790 --dir .data/dev2    a second server with its own data (fresh accounts) */
'use strict';
const fs = require('fs');
const path = require('path');
const K = require('./crypto.js');

const arg = k => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const port = String(arg('--port') || process.env.ANSIM_PORT || 8780);
const dir = arg('--dir') ? path.resolve(path.join(__dirname, '..'), arg('--dir')) : path.join(__dirname, '..', '.data', 'dev');
fs.mkdirSync(dir, { recursive: true });
const keyFile = path.join(dir, 'dev.key');
if (!fs.existsSync(keyFile)) fs.writeFileSync(keyFile, K.newKey('dev1'));
Object.assign(process.env, Object.assign({
  ANSIM_ENV: 'development', ANSIM_LLM: 'replay', ANSIM_REPLAY: path.join(__dirname, '..', 'sample', 'c28.json'), ANSIM_AS_OF: '2026-11-23',
  ANSIM_SURVEY_DAYS: '0', ANSIM_CONTACT_EMAIL: 'pilot-team@example.org'
}, Object.fromEntries(Object.entries(process.env).filter(([k]) => k.startsWith('ANSIM_') || k === 'PORT')), { ANSIM_DATA_DIR: dir, ANSIM_PORT: port, ANSIM_PUBLIC_URL: `http://localhost:${port}`, ANSIM_KEYS: fs.readFileSync(keyFile, 'utf8').trim() }));

const first = !fs.existsSync(path.join(dir, 'ansim.db'));
const { Store } = require('./store.js');
if (first) {
  const s = new Store({ dir });
  const accounts = ['admin', 'reviewer', 'coordinator', 'analyst'].map(r => s.addStaff(`${r} (dev)`, r));
  const m = s.createMember({ center: 'center1', identity: { name: '데모회원', phone: '+16175550101' }, profile: { synthetic: true, country: 'KR' } });
  s.event('qr_issued', m, null, { center: 'center1' });
  const token = K.signToken(s.ring, { typ: 'qr', m, c: 'center1' }, 30 * 86400);
  fs.writeFileSync(path.join(dir, 'dev-accounts.json'), JSON.stringify({ staff: accounts, member: m, upload: `http://localhost:${port}/upload/#t=${token}` }, null, 1));
  s.close();
}
const acc = JSON.parse(fs.readFileSync(path.join(dir, 'dev-accounts.json'), 'utf8'));
const s2 = new Store({ dir });
const center = `http://localhost:${port}/upload/#t=${K.signToken(s2.ring, { typ: 'cq', c: 'center1' }, 180 * 86400)}`;
s2.close();
console.log(`dev staff tokens (sign in at http://localhost:${port}/review/):`); acc.staff.forEach(a => console.log(`  ${a.role.padEnd(12)} ${a.token}`));
console.log(`dev member link (synthetic member): ${acc.upload}`);
console.log(`dev center QR link (new member each time): ${center}`);
process.argv = [process.argv[0], path.join(__dirname, 'main.js'), 'serve'];
require('./main.js');
