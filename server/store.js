/* Pilot data store: SQLite (node:sqlite, built into Node) plus encrypted page files.
   What is encrypted (AES-256-GCM, server/crypto.js), bound to its record id and field:
     member identity (name, phone, birth date), member profile (health answers), report data (readings, plan, note),
     page images, PDF text layers, reviewer edits and comments
   What stays in clear: pseudonymous ids, statuses, timestamps, code decisions, metric events, the audit chain.
   Identity and health data never share a field, so a reviewer sees health data under the pseudonymous id only.
   The audit table is append-only and hash-chained (45 CFR 164.312(b)); verifyAudit() detects an edited or removed row.
   Originals (page images and PDF text) are erased 30 days after the note is released or the report is closed
   (purgeOriginals); everything about a member is erased on withdrawal, at the end of the pilot, or past the retention
   period (eraseMember). Consent records, pseudonymous metric events and the audit chain stay as evidence.
   For the 50-member pilot one SQLite file on an encrypted disk is enough; the same calls map onto Postgres later. */
'use strict';
const fs = require('fs');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');
const K = require('./crypto.js');

const SCHEMA = `
create table if not exists members (id text primary key, center text, status text not null default 'active', identity blob, profile blob, created_at text not null, erased_at text);
create table if not exists consents (id text primary key, member_id text not null, version text not null, items text not null, method text, evidence text, given_at text not null, withdrawn_at text);
create table if not exists uploads (id text primary key, member_id text not null, status text not null, created_at text not null, submitted_at text, pages text, textlayer blob);
create table if not exists pages (id text primary key, upload_id text not null, n integer not null, strip integer not null, mime text not null, bytes integer, sha256 text, path text not null, created_at text not null, unique (upload_id, n, strip));
create table if not exists reports (id text primary key, member_id text not null, upload_id text, status text not null, decision text, priority text, would_auto integer, version integer not null default 0, data blob, versions text, cost text, error text, created_at text not null, read_at text, released_at text, updated_at text not null);
create table if not exists jobs (id text primary key, kind text not null, ref_id text not null, status text not null, attempts integer not null default 0, next_at text not null, last_error text, created_at text not null, updated_at text not null);
create table if not exists reviews (id text primary key, report_id text not null, reviewer text not null, action text not null, changes blob, comment blob, at text not null);
create table if not exists code_decisions (system text not null, code text not null, status text not null, reviewer text not null, note text, at text not null, primary key (system, code));
create table if not exists events (id integer primary key autoincrement, type text not null, member_id text, report_id text, at text not null, meta text);
create table if not exists staff (id text primary key, name text not null, role text not null, token_hash text not null unique, created_at text not null, disabled_at text);
create table if not exists audit (seq integer primary key autoincrement, at text not null, actor text not null, role text, action text not null, target text, detail text, ip text, prev text not null, hash text not null);
create index if not exists ix_reports_status on reports (status);
create index if not exists ix_jobs_next on jobs (status, next_at);
create index if not exists ix_events_type on events (type, at);
create table if not exists notifications (id text primary key, member_id text not null, kind text not null, status text not null, due_at text not null, ref_id text, sent_at text, sent_by text, attempts integer not null default 0, last_error text, created_at text not null, updated_at text not null);
create index if not exists ix_notify_due on notifications (status, due_at);
create table if not exists surveys (id text primary key, member_id text not null, report_id text, answers blob, at text not null);
create table if not exists staff_sessions (id_hash text primary key, staff_id text not null, created_at text not null, last_at text not null, expires_at text not null);
`;
// columns added after the first pilot build; migrate() adds them to an existing database
const COLUMNS = {
  members: [['phone_hash', 'text']],
  staff: [['totp', 'blob'], ['totp_step', 'integer'], ['fail_count', 'integer not null default 0'], ['locked_until', 'text']],
  uploads: [['originals_erased_at', 'text']]
};
const NOTIFY_KINDS = ['welcome', 'upload_reminder', 'result_ready', 'survey', 'survey_reminder', 'link'];
const LOCK = { fails: 5, minutes: 15 };
const ROLES = ['admin', 'reviewer', 'coordinator', 'analyst'];
const GENESIS = '0'.repeat(64);

class Store {
  constructor(opts) {
    opts = opts || {};
    this.dir = opts.dir || path.join(process.cwd(), '.data');
    this.ring = opts.ring || K.keyring(opts.env);
    this.now = opts.now || (() => new Date());
    fs.mkdirSync(path.join(this.dir, 'blobs'), { recursive: true });
    this.db = new DatabaseSync(opts.memory ? ':memory:' : path.join(this.dir, 'ansim.db'));
    // secure_delete: erased ciphertext is overwritten, not left in free pages
    this.db.exec('pragma journal_mode = wal; pragma foreign_keys = on; pragma secure_delete = on;');
    this.db.exec(SCHEMA);
    this.migrate();
  }
  migrate() {
    for (const [table, cols] of Object.entries(COLUMNS)) {
      const have = new Set(this.db.prepare(`pragma table_info(${table})`).all().map(c => c.name));
      for (const [name, type] of cols) if (!have.has(name)) this.db.exec(`alter table ${table} add column ${name} ${type}`);
    }
    this.db.exec('create index if not exists ix_members_phone on members (phone_hash)');
  }
  close() { this.db.close(); }
  iso() { return this.now().toISOString(); }
  q(sql) { return this.db.prepare(sql); }
  tx(fn) { this.db.exec('begin'); try { const r = fn(); this.db.exec('commit'); return r; } catch (e) { this.db.exec('rollback'); throw e; } }
  seal(obj, aad) { return obj == null ? null : K.sealJSON(this.ring, obj, aad); }
  open(box, aad) { return box == null ? null : K.openJSON(this.ring, box, aad); }

  /* ---------- audit (no health data, no identity: ids, actions, keyed IP hash) ---------- */
  audit(actor, action, target, detail, ip) {
    const last = this.q('select hash from audit order by seq desc limit 1').get();
    const row = { at: this.iso(), actor: actor.id || String(actor), role: actor.role || null, action, target: target || null, detail: detail ? JSON.stringify(detail) : null, ip: ip ? K.hmacId(this.ring, ip) : null };
    const prev = last ? last.hash : GENESIS, hash = K.sha256(prev + JSON.stringify(row));
    this.q('insert into audit (at, actor, role, action, target, detail, ip, prev, hash) values (?, ?, ?, ?, ?, ?, ?, ?, ?)').run(row.at, row.actor, row.role, row.action, row.target, row.detail, row.ip, prev, hash);
    return hash;
  }
  verifyAudit() {
    let prev = GENESIS, n = 0;
    for (const r of this.q('select * from audit order by seq').all()) {
      const row = { at: r.at, actor: r.actor, role: r.role, action: r.action, target: r.target, detail: r.detail, ip: r.ip };
      if (r.prev !== prev || r.hash !== K.sha256(prev + JSON.stringify(row))) return { ok: false, brokenAt: r.seq, checked: n };
      prev = r.hash; n++;
    }
    return { ok: true, checked: n, head: prev };
  }
  auditLog(limit) { return this.q('select seq, at, actor, role, action, target, detail from audit order by seq desc limit ?').all(limit || 200); }

  /* ---------- staff ---------- */
  // opts.totp: also create an authenticator secret (production requires one for every account)
  addStaff(name, role, opts) {
    if (!ROLES.includes(role)) throw new Error(`role must be one of ${ROLES.join(', ')}`);
    if (!String(name || '').trim()) throw new Error('name required');
    const id = K.randomId('S', 4), token = K.secret();
    this.q('insert into staff (id, name, role, token_hash, created_at) values (?, ?, ?, ?, ?)').run(id, String(name).trim(), role, K.sha256(token), this.iso());
    const out = { id, name: String(name).trim(), role, token };   // shown once; only a hash of the token and a sealed secret are kept
    if (opts && opts.totp) Object.assign(out, this.resetTotp(id, out.name));
    return out;
  }
  resetTotp(id, label) {
    const TOTP = require('./totp.js'), secret = TOTP.newSecret();
    this.q('update staff set totp = ?, totp_step = null where id = ?').run(this.seal({ secret }, `staff:${id}:totp`), id);
    return { totpSecret: secret, totpUri: TOTP.uri(secret, label || id) };
  }
  // the long-lived staff token alone (scripts); people sign in with staffLogin
  staffByToken(token) {
    const r = token ? this.q('select id, name, role from staff where token_hash = ? and disabled_at is null').get(K.sha256(String(token))) : null;
    return r ? Object.assign({}, r) : null;
  }
  /* sign-in: staff token plus a one-time code when the account has an authenticator (always in production).
     Five wrong codes lock the account for 15 minutes. Throws staff_auth | locked | otp_setup | otp_required | otp_invalid. */
  staffLogin(token, otp, opts) {
    opts = opts || {};
    const fail = code => Object.assign(new Error(code), { code });
    const r = token ? this.q('select * from staff where token_hash = ? and disabled_at is null').get(K.sha256(String(token))) : null;
    if (!r) throw fail('staff_auth');
    if (r.locked_until && r.locked_until > this.iso()) throw fail('locked');
    if (!r.totp) { if (opts.requireTotp) throw fail('otp_setup'); }
    else {
      const TOTP = require('./totp.js'), { secret } = this.open(r.totp, `staff:${r.id}:totp`);
      if (!otp) throw fail('otp_required');
      const s = TOTP.verify(secret, otp, { now: this.now().getTime(), lastStep: r.totp_step });
      if (s == null) {
        const n = (r.fail_count || 0) + 1, lock = n >= LOCK.fails ? new Date(this.now().getTime() + LOCK.minutes * 60000).toISOString() : null;
        this.q('update staff set fail_count = ?, locked_until = ? where id = ?').run(lock ? 0 : n, lock, r.id);
        throw fail(lock ? 'locked' : 'otp_invalid');
      }
      this.q('update staff set totp_step = ? where id = ?').run(s, r.id);
    }
    this.q('update staff set fail_count = 0, locked_until = null where id = ?').run(r.id);
    return { id: r.id, name: r.name, role: r.role, totp: !!r.totp };
  }
  createStaffSession(staffId, ttlMin) {
    const token = K.secret(), t = this.iso(), exp = new Date(this.now().getTime() + (ttlMin || 720) * 60000).toISOString();
    this.q('insert into staff_sessions (id_hash, staff_id, created_at, last_at, expires_at) values (?, ?, ?, ?, ?)').run(K.sha256(token), staffId, t, t, exp);
    return { token, expires_at: exp };
  }
  // a session ends at its expiry or after idleMin minutes without a request
  staffBySession(token, idleMin) {
    if (!token) return null;
    const h = K.sha256(String(token)), s = this.q('select * from staff_sessions where id_hash = ?').get(h);
    if (!s) return null;
    const now = this.iso(), idleCut = new Date(this.now().getTime() - (idleMin || 60) * 60000).toISOString();
    if (s.expires_at < now || s.last_at < idleCut) { this.q('delete from staff_sessions where id_hash = ?').run(h); return null; }
    const r = this.q('select id, name, role from staff where id = ? and disabled_at is null').get(s.staff_id);
    if (!r) return null;
    this.q('update staff_sessions set last_at = ? where id_hash = ?').run(now, h);
    return Object.assign({}, r, { session_expires_at: s.expires_at });
  }
  endStaffSession(token) { if (token) this.q('delete from staff_sessions where id_hash = ?').run(K.sha256(String(token))); }
  disableStaff(id) { this.q('update staff set disabled_at = ? where id = ?').run(this.iso(), id); this.q('delete from staff_sessions where staff_id = ?').run(id); }
  listStaff() { return this.q('select id, name, role, created_at, disabled_at, totp from staff').all().map(r => ({ id: r.id, name: r.name, role: r.role, created_at: r.created_at, disabled_at: r.disabled_at, totp: !!r.totp })); }

  /* ---------- members ---------- */
  createMember({ center, identity, profile }) {
    const id = K.randomId('M', 5), phone = identity && identity.phone;
    this.q('insert into members (id, center, identity, profile, created_at, phone_hash) values (?, ?, ?, ?, ?, ?)').run(id, center || null, this.seal(identity || {}, `member:${id}:identity`), this.seal(profile || {}, `member:${id}:profile`), this.iso(), phone ? K.hmacId(this.ring, 'phone:' + phone) : null);
    return id;
  }
  // active members registered with this phone number (a couple can share one phone)
  membersByPhone(phone) { return phone ? this.q("select id from members where phone_hash = ? and status = 'active'").all(K.hmacId(this.ring, 'phone:' + phone)).map(r => r.id) : []; }
  // identity for the system itself (sending a message, the name on the member's own note); audited like a staff read
  identityFor(id, purpose) {
    const r = this.q('select identity from members where id = ?').get(id);
    if (!r || !r.identity) return null;
    this.audit({ id: 'system', role: 'system' }, 'identity.use', id, { purpose });
    return this.open(r.identity, `member:${id}:identity`);
  }
  activeMembers() { return this.q("select id from members where status = 'active'").all().map(r => r.id); }
  member(id) {
    const r = this.q('select id, center, status, profile, created_at, erased_at from members where id = ?').get(id);
    return r ? { id: r.id, center: r.center, status: r.status, created_at: r.created_at, erased_at: r.erased_at, profile: this.open(r.profile, `member:${id}:profile`) } : null;
  }
  // identity is read on its own path and always audited
  identity(id, actor) {
    const r = this.q('select identity from members where id = ?').get(id);
    if (!r || !r.identity) return null;
    this.audit(actor, 'identity.read', id);
    return this.open(r.identity, `member:${id}:identity`);
  }
  setProfile(id, profile) { this.q('update members set profile = ? where id = ?').run(this.seal(profile, `member:${id}:profile`), id); }

  /* ---------- consents ---------- */
  addConsent(memberId, { version, items, method, evidence }) {
    const id = K.randomId('C', 5);
    this.q('insert into consents (id, member_id, version, items, method, evidence, given_at) values (?, ?, ?, ?, ?, ?, ?)').run(id, memberId, version, JSON.stringify(items), method || null, evidence || null, this.iso());
    return id;
  }
  consent(memberId) {
    const r = this.q('select * from consents where member_id = ? and withdrawn_at is null order by given_at desc limit 1').get(memberId);
    return r ? Object.assign({}, r, { items: JSON.parse(r.items) }) : null;
  }
  consents(memberId) { return this.q('select * from consents where member_id = ? order by given_at').all(memberId).map(r => Object.assign({}, r, { items: JSON.parse(r.items) })); }
  withdrawConsents(memberId) { this.q('update consents set withdrawn_at = ? where member_id = ? and withdrawn_at is null').run(this.iso(), memberId); }

  /* ---------- uploads and pages ---------- */
  createUpload(memberId) {
    const id = K.randomId('U', 5);
    this.q("insert into uploads (id, member_id, status, created_at) values (?, ?, 'open', ?)").run(id, memberId, this.iso());
    return id;
  }
  upload(id) { const r = this.q('select id, member_id, status, created_at, submitted_at, pages from uploads where id = ?').get(id); return r ? Object.assign({}, r, { pages: r.pages ? JSON.parse(r.pages) : null }) : null; }
  putPage(uploadId, n, strip, buf, mime) {
    const id = `${uploadId}-${n}-${strip}`, rel = path.join('blobs', uploadId, `${n}_${strip}.bin`), abs = path.join(this.dir, rel);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, K.seal(this.ring, buf, `page:${id}`));
    this.q('insert or replace into pages (id, upload_id, n, strip, mime, bytes, sha256, path, created_at) values (?, ?, ?, ?, ?, ?, ?, ?, ?)').run(id, uploadId, n, strip, mime, buf.length, K.sha256(buf), rel, this.iso());
    return id;
  }
  pages(uploadId) { return this.q('select id, n, strip, mime, bytes, sha256 from pages where upload_id = ? order by n, strip').all(uploadId).map(r => Object.assign({}, r)); }
  pageBytes(pageId) {
    const r = this.q('select path, sha256 from pages where id = ?').get(pageId);
    if (!r) return null;
    const buf = K.open(this.ring, fs.readFileSync(path.join(this.dir, r.path)), `page:${pageId}`);
    if (K.sha256(buf) !== r.sha256) throw new K.CryptoError('page_hash', 'page content does not match its recorded hash');
    return buf;
  }
  submitUpload(uploadId, pageMeta, textByPage) {
    this.q("update uploads set status = 'submitted', submitted_at = ?, pages = ?, textlayer = ? where id = ?").run(this.iso(), JSON.stringify(pageMeta || null), textByPage ? this.seal(textByPage, `upload:${uploadId}:text`) : null, uploadId);
  }
  uploadText(uploadId) { const r = this.q('select textlayer from uploads where id = ?').get(uploadId); return r ? this.open(r.textlayer, `upload:${uploadId}:text`) : null; }
  // the pipeline's page list for one upload: [{ n, images: [Buffer], text }]
  pipelinePages(uploadId) {
    const text = this.uploadText(uploadId) || {}, by = new Map();
    for (const p of this.pages(uploadId)) { if (!by.has(p.n)) by.set(p.n, []); by.get(p.n).push(this.pageBytes(p.id)); }
    return [...by.entries()].sort((a, b) => a[0] - b[0]).map(([n, images]) => ({ n, images, text: text[n] || '' }));
  }

  // uploads whose originals are due for erasure: days after the note was released, or after the report was rejected or
  // failed for good; an upload never submitted (the member gave up half way) after 2 days
  uploadsToPurge(days) {
    const cut = new Date(this.now().getTime() - days * 86400000).toISOString(), stale = new Date(this.now().getTime() - 2 * 86400000).toISOString();
    const done = this.q(`select distinct u.id from uploads u join reports r on r.upload_id = u.id
      where u.originals_erased_at is null and u.status != 'erased' and ((r.status = 'released' and r.released_at < ?) or (r.status in ('rejected', 'failed') and r.updated_at < ?))`).all(cut, cut).map(r => r.id);
    const open = this.q("select id from uploads where status = 'open' and originals_erased_at is null and created_at < ?").all(stale).map(r => r.id);
    return done.concat(open);
  }
  openUploads(memberId) { return this.q("select count(*) as n from uploads where member_id = ? and status = 'open' and originals_erased_at is null").get(memberId).n; }
  uploadBytes(uploadId) { return this.q('select coalesce(sum(bytes), 0) as n from pages where upload_id = ?').get(uploadId).n; }
  // after an erasure: fold the write-ahead log into the database so erased ciphertext does not linger in it
  checkpoint() { this.db.exec('pragma wal_checkpoint(TRUNCATE)'); }
  // erases page images and the PDF text layer; the reading, note and summary stay until the pilot ends
  purgeOriginals(uploadId, actor) {
    fs.rmSync(path.join(this.dir, 'blobs', uploadId), { recursive: true, force: true });
    this.q('delete from pages where upload_id = ?').run(uploadId);
    this.q("update uploads set textlayer = null, originals_erased_at = ?, status = case when status = 'open' then 'abandoned' else status end where id = ?").run(this.iso(), uploadId);
    this.audit(actor || { id: 'retention', role: 'system' }, 'originals.erase', uploadId);
  }
  originalsErased(uploadId) { const r = this.q('select originals_erased_at from uploads where id = ?').get(uploadId); return r ? r.originals_erased_at : null; }

  /* ---------- reports ---------- */
  createReport(memberId, uploadId) {
    const id = K.randomId('R', 5), t = this.iso();
    this.q("insert into reports (id, member_id, upload_id, status, created_at, updated_at) values (?, ?, ?, 'queued', ?, ?)").run(id, memberId, uploadId || null, t, t);
    return id;
  }
  setReport(id, f) {
    const cols = [], vals = [];
    for (const [k, v] of Object.entries(f)) {
      if (k === 'data') { cols.push('data = ?'); vals.push(this.seal(v, `report:${id}:data`)); continue; }
      if (['versions', 'cost'].includes(k)) { cols.push(`${k} = ?`); vals.push(v == null ? null : JSON.stringify(v)); continue; }
      if (!['status', 'decision', 'priority', 'would_auto', 'version', 'error', 'read_at', 'released_at'].includes(k)) throw new Error(`report field ${k}`);
      cols.push(`${k} = ?`); vals.push(v);
    }
    cols.push('updated_at = ?'); vals.push(this.iso());
    this.q(`update reports set ${cols.join(', ')} where id = ?`).run(...vals, id);
  }
  report(id, withData) {
    const r = this.q('select * from reports where id = ?').get(id);
    if (!r) return null;
    const out = Object.assign({}, r, { versions: r.versions ? JSON.parse(r.versions) : null, cost: r.cost ? JSON.parse(r.cost) : null });
    out.data = withData ? this.open(r.data, `report:${id}:data`) : undefined;
    return out;
  }
  reports(where) {
    const w = where || {}, cond = [], args = [];
    if (w.status) { cond.push(`status in (${w.status.map(() => '?').join(', ')})`); args.push(...w.status); }
    if (w.member) { cond.push('member_id = ?'); args.push(w.member); }
    return this.q(`select id, member_id, upload_id, status, decision, priority, would_auto, version, error, created_at, read_at, released_at, updated_at from reports ${cond.length ? 'where ' + cond.join(' and ') : ''} order by created_at`).all(...args).map(r => Object.assign({}, r));
  }

  /* ---------- jobs ---------- */
  enqueue(kind, refId) {
    const id = K.randomId('J', 5), t = this.iso();
    this.q("insert into jobs (id, kind, ref_id, status, next_at, created_at, updated_at) values (?, ?, ?, 'queued', ?, ?, ?)").run(id, kind, refId, t, t, t);
    return id;
  }
  claimJob() {
    return this.tx(() => {
      const j = this.q("select * from jobs where status = 'queued' and next_at <= ? order by next_at limit 1").get(this.iso());
      if (!j) return null;
      this.q("update jobs set status = 'running', attempts = attempts + 1, updated_at = ? where id = ?").run(this.iso(), j.id);
      return Object.assign({}, j, { attempts: j.attempts + 1 });
    });
  }
  finishJob(id) { this.q("update jobs set status = 'done', updated_at = ? where id = ?").run(this.iso(), id); }
  retryJob(id, err, at) { this.q("update jobs set status = 'queued', last_error = ?, next_at = ?, updated_at = ? where id = ?").run(String(err).slice(0, 200), at, this.iso(), id); }
  failJob(id, err) { this.q("update jobs set status = 'failed', last_error = ?, updated_at = ? where id = ?").run(String(err).slice(0, 200), this.iso(), id); }
  jobs(status) { return this.q(`select * from jobs ${status ? 'where status = ?' : ''} order by created_at`).all(...(status ? [status] : [])).map(r => Object.assign({}, r)); }
  // a crash leaves jobs "running"; put them back on start
  requeueStale() { return this.q("update jobs set status = 'queued', updated_at = ? where status = 'running'").run(this.iso()).changes; }

  /* ---------- reviews ---------- */
  addReview(reportId, reviewer, action, changes, comment) {
    const id = K.randomId('V', 5);
    this.q('insert into reviews (id, report_id, reviewer, action, changes, comment, at) values (?, ?, ?, ?, ?, ?, ?)').run(id, reportId, reviewer, action, this.seal(changes || null, `review:${id}:changes`), this.seal(comment || null, `review:${id}:comment`), this.iso());
    return id;
  }
  reviews(reportId) { return this.q('select * from reviews where report_id = ? order by at').all(reportId).map(r => ({ id: r.id, reviewer: r.reviewer, action: r.action, at: r.at, changes: this.open(r.changes, `review:${r.id}:changes`), comment: this.open(r.comment, `review:${r.id}:comment`) })); }

  /* ---------- code decisions (the advisor's approvals, layered over terminology/codes.v1.json) ---------- */
  decideCode(system, code, status, reviewer, note) {
    if (!['approved', 'rejected', 'pending'].includes(status)) throw new Error('status');
    this.q('insert or replace into code_decisions (system, code, status, reviewer, note, at) values (?, ?, ?, ?, ?, ?)').run(system, code, status, reviewer, note || '', this.iso());
  }
  codeDecisions() { return this.q('select * from code_decisions').all().map(r => Object.assign({}, r)); }
  // the review list the pipeline uses: the file in the repository with this store's decisions on top
  codeList(base) {
    const list = JSON.parse(JSON.stringify(base)), by = new Map(list.codes.map(c => [`${c.system}|${c.code}`, c]));
    for (const d of this.codeDecisions()) { const c = by.get(`${d.system}|${d.code}`); if (c) Object.assign(c, { status: d.status, reviewer: d.reviewer, reviewed_at: d.at, note: d.note || c.note }); }
    return list;
  }

  /* ---------- notifications (an outbox; the text is made at send time, so nothing personal is stored here) ---------- */
  // one open message per member, kind and report; asking again only moves it earlier
  notify(memberId, kind, dueAt, refId) {
    if (!NOTIFY_KINDS.includes(kind)) throw new Error(`notification kind ${kind}`);
    const t = this.iso(), due = dueAt || t;
    const p = this.q("select id, due_at from notifications where member_id = ? and kind = ? and coalesce(ref_id, '') = ? and status in ('scheduled', 'due')").get(memberId, kind, refId || '');
    if (p) { if (due < p.due_at) this.q('update notifications set due_at = ?, updated_at = ? where id = ?').run(due, t, p.id); return p.id; }
    const id = K.randomId('N', 5);
    this.q("insert into notifications (id, member_id, kind, status, due_at, ref_id, created_at, updated_at) values (?, ?, ?, 'scheduled', ?, ?, ?, ?)").run(id, memberId, kind, due, refId || null, t, t);
    return id;
  }
  notification(id) { const r = this.q('select * from notifications where id = ?').get(id); return r ? Object.assign({}, r) : null; }
  notifications(where) {
    const w = where || {}, cond = [], args = [];
    if (w.status) { cond.push(`status in (${w.status.map(() => '?').join(', ')})`); args.push(...w.status); }
    if (w.member) { cond.push('member_id = ?'); args.push(w.member); }
    if (w.kind) { cond.push('kind = ?'); args.push(w.kind); }
    if (w.dueBy) { cond.push('due_at <= ?'); args.push(w.dueBy); }
    return this.q(`select * from notifications ${cond.length ? 'where ' + cond.join(' and ') : ''} order by due_at`).all(...args).map(r => Object.assign({}, r));
  }
  setNotification(id, f) {
    const cols = [], vals = [];
    for (const [k, v] of Object.entries(f)) { if (!['status', 'sent_at', 'sent_by', 'attempts', 'last_error', 'due_at'].includes(k)) throw new Error(`notification field ${k}`); cols.push(`${k} = ?`); vals.push(v); }
    cols.push('updated_at = ?'); vals.push(this.iso());
    this.q(`update notifications set ${cols.join(', ')} where id = ?`).run(...vals, id);
  }
  cancelNotifications(memberId, kinds) {
    const k = kinds || NOTIFY_KINDS;
    return this.q(`update notifications set status = 'cancelled', updated_at = ? where member_id = ? and status in ('scheduled', 'due') and kind in (${k.map(() => '?').join(', ')})`).run(this.iso(), memberId, ...k).changes;
  }

  /* ---------- surveys (answers sealed: free text can carry health information) ---------- */
  addSurvey(memberId, reportId, answers) {
    const id = K.randomId('Q', 5);
    this.q('insert into surveys (id, member_id, report_id, answers, at) values (?, ?, ?, ?, ?)').run(id, memberId, reportId || null, this.seal(answers, `survey:${id}`), this.iso());
    return id;
  }
  surveys(memberId) {
    const rows = memberId ? this.q('select * from surveys where member_id = ? order by at').all(memberId) : this.q('select * from surveys order by at').all();
    return rows.map(r => ({ id: r.id, member: r.member_id, report: r.report_id, at: r.at, answers: r.answers ? this.open(r.answers, `survey:${r.id}`) : null }));
  }

  /* ---------- metric events (pseudonymous ids and timestamps only) ---------- */
  event(type, memberId, reportId, meta, at) {
    this.q('insert into events (type, member_id, report_id, at, meta) values (?, ?, ?, ?, ?)').run(type, memberId || null, reportId || null, at || this.iso(), meta ? JSON.stringify(meta) : null);
  }
  hasEvent(type, memberId, reportId) { return !!this.q('select 1 from events where type = ? and member_id is ? and report_id is ? limit 1').get(type, memberId || null, reportId || null); }
  events(types) {
    const rows = types ? this.q(`select * from events where type in (${types.map(() => '?').join(', ')}) order by at`).all(...types) : this.q('select * from events order by at').all();
    return rows.map(r => Object.assign({}, r, { meta: r.meta ? JSON.parse(r.meta) : null }));
  }

  // members past the retention period (counted from when the member was created)
  expiredMembers(days) {
    const cutoff = new Date(this.now().getTime() - days * 86400000).toISOString();
    return this.q("select id from members where status = 'active' and created_at < ?").all(cutoff).map(r => r.id);
  }

  /* ---------- erasure on consent withdrawal ---------- */
  // removes identity, health data and images; keeps the consent record (proof of consent and of withdrawal),
  // pseudonymous metric events and the audit chain
  eraseMember(memberId, actor) {
    for (const u of this.q('select id from uploads where member_id = ?').all(memberId)) {
      fs.rmSync(path.join(this.dir, 'blobs', u.id), { recursive: true, force: true });
      this.q('delete from pages where upload_id = ?').run(u.id);
      this.q("update uploads set textlayer = null, pages = null, status = 'erased', originals_erased_at = coalesce(originals_erased_at, ?) where id = ?").run(this.iso(), u.id);
    }
    for (const r of this.q('select id from reports where member_id = ?').all(memberId)) {
      this.q('update reviews set changes = null, comment = null where report_id = ?').run(r.id);
      this.q("update jobs set status = 'cancelled' where ref_id = ? and status in ('queued', 'running')").run(r.id);
    }
    this.q("update reports set data = null, status = 'erased', updated_at = ? where member_id = ?").run(this.iso(), memberId);
    this.cancelNotifications(memberId);
    this.q('update surveys set answers = null where member_id = ?').run(memberId);
    this.q("update members set identity = null, profile = null, phone_hash = null, status = 'erased', erased_at = ? where id = ?").run(this.iso(), memberId);
    this.audit(actor, 'member.erase', memberId);
  }
}

module.exports = { Store, ROLES, NOTIFY_KINDS, LOCK };
