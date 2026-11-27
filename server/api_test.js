/* End-to-end API test of the pilot: staff sign-in with an authenticator code, QR and consent, upload, reading job with
   translation, review against the original (rows, translations, acknowledgements), release, the member's note and
   summary, messages (outbox and Twilio), the 4-week survey, a lost link, help requests, metrics, erasure of originals
   after 30 days, withdrawal, the pilot's end, the privacy page and production checks.
   In-process server on a random port, temporary data directory, stored readings instead of a live LLM.
   Run: node server/api_test.js */
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { Store } = require('./store.js');
const { Worker } = require('./worker.js');
const { createApp } = require('./app.js');
const { load, problems } = require('./config.js');
const L = require('./llm.js');
const K = require('./crypto.js');
const TOTP = require('./totp.js');
const LC = require('./lifecycle.js');
const N = require('./notify.js');

const ROOT = path.join(__dirname, '..');
let ok = 0, bad = 0;
const eq = (a, b, m) => { if (JSON.stringify(a) === JSON.stringify(b)) ok++; else { bad++; console.log('FAIL', m, JSON.stringify(a), '!=', JSON.stringify(b)); } };
const yes = (v, m) => eq(!!v, true, m);
const DICT = JSON.parse(fs.readFileSync(path.join(ROOT, 'sample', 'translations.json'), 'utf8')).translate;
const C28 = JSON.parse(fs.readFileSync(path.join(ROOT, 'sample/c28.json'), 'utf8'));

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ansim-api-'));
  let clock = new Date('2026-12-01T09:00:00Z');
  const env = { ANSIM_KEYS: K.newKey('k1') };
  const store = new Store({ dir, env, now: () => clock });
  const cfg = Object.assign(load({ ANSIM_ENV: 'test', ANSIM_CONTACT_EMAIL: 'team@pilot.example.test' }), { publicUrl: 'https://pilot.example.test' });
  let nextLlm = () => L.replay({ extract: [C28], translate: DICT });
  const worker = new Worker({ store, llmFor: (dataClass, ctx) => nextLlm(dataClass, ctx), asOf: () => '2026-11-23', policy: cfg.policy, cfg, noteOpts: { contact: cfg.contact } });
  const server = http.createServer(createApp({ store, cfg, asOf: () => '2026-11-23' }));
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (method, p, o) => {
    o = o || {};
    const h = Object.assign({}, o.headers || {});
    if (o.token) h.Authorization = 'Bearer ' + o.token;
    if (o.qr) h['X-Ansim-Token'] = o.qr;
    let body;
    if (o.raw) { body = o.raw; h['Content-Type'] = 'application/octet-stream'; } else if (o.json !== undefined) { body = JSON.stringify(o.json); h['Content-Type'] = 'application/json'; }
    const r = await fetch(base + p, { method, headers: h, body });
    const type = r.headers.get('content-type') || '';
    const data = type.includes('json') ? await r.json() : Buffer.from(await r.arrayBuffer());
    return { status: r.status, data, headers: r.headers };
  };

  /* ---------- staff sign-in ---------- */
  const coordA = store.addStaff('Coordinator (test)', 'coordinator'), revA = store.addStaff('Reviewer Kim (test)', 'reviewer', { totp: true });
  const analystA = store.addStaff('Analyst (test)', 'analyst'), adminA = store.addStaff('Admin (test)', 'admin');
  yes(revA.totpSecret && revA.totpUri.startsWith('otpauth://totp/'), 'a staff account can carry an authenticator secret');
  const login = async (acc, otp) => call('POST', '/api/staff/login', { json: { token: acc.token, otp } });
  let r = await login(revA);
  eq([r.status, r.data.error], [401, 'otp_required'], 'an account with an authenticator needs the code');
  r = await login(revA, '000000');
  eq([r.status, r.data.error], [401, 'otp_invalid'], 'a wrong code is refused');
  const code0 = TOTP.code(revA.totpSecret, clock.getTime());
  r = await login(revA, code0);
  eq(r.status, 200, 'token and code sign in');
  let rev = r.data.session;
  r = await login(revA, code0);
  eq(r.data.error, 'otp_invalid', 'a code is accepted only once');
  const coord = (await login(coordA)).data.session, analyst = (await login(analystA)).data.session, admin = (await login(adminA)).data.session;
  yes(coord && analyst && admin, 'accounts without an authenticator sign in outside production');
  eq((await call('GET', '/api/staff/me', { token: coordA.token })).status, 401, 'the staff token itself is not a session');
  // lockout and production rules, at the store
  const lockA = store.addStaff('Lock (test)', 'reviewer', { totp: true });
  for (let i = 0; i < 4; i++) try { store.staffLogin(lockA.token, '000000'); } catch (e) { /* counted */ }
  let lockCode = null; try { store.staffLogin(lockA.token, '000000'); } catch (e) { lockCode = e.code; }
  eq(lockCode, 'locked', 'five wrong codes lock the account');
  lockCode = null; try { store.staffLogin(lockA.token, TOTP.code(lockA.totpSecret, clock.getTime())); } catch (e) { lockCode = e.code; }
  eq(lockCode, 'locked', 'even the right code waits out the lock');
  lockCode = null; try { store.staffLogin(coordA.token, null, { requireTotp: true }); } catch (e) { lockCode = e.code; }
  eq(lockCode, 'otp_setup', 'production refuses an account without an authenticator');
  // a session ends after 30 idle minutes
  const idle = store.createStaffSession(analystA.id, 720);
  clock = new Date(clock.getTime() + 31 * 60000);
  eq((await call('GET', '/api/staff/me', { token: idle.token })).status, 401, 'an idle session ends');
  const fresh = () => { rev = store.createStaffSession(revA.id, 720).token; return { coord: store.createStaffSession(coordA.id, 720).token, analyst: store.createStaffSession(analystA.id, 720).token, admin: store.createStaffSession(adminA.id, 720).token }; };
  let S = fresh();

  /* ---------- QR and consent ---------- */
  r = await call('POST', '/api/staff/members', { token: S.coord, json: { center: 'center1', identity: { name: '테스트회원', phone: '010-0000-0000', birthDate: '1968-09-01' }, profile: { synthetic: true } } });
  eq(r.status, 200, 'coordinator issues a QR link');
  const memberId = r.data.member, qr = r.data.token;
  yes(r.data.url.startsWith('https://pilot.example.test/upload/#t='), 'token travels in the URL fragment, not the query');
  eq((await call('POST', '/api/staff/members', { token: rev, json: {} })).status, 403, 'a reviewer cannot issue QR links');
  eq((await call('POST', '/api/staff/members', { json: {} })).status, 401, 'no session, no access');
  r = await call('GET', '/api/m/start', { qr });
  eq([r.status, r.data.consented, r.data.consent.version, r.data.consent.items.filter(i => i.required).map(i => i.id)], [200, false, 'ko.v3', ['collect', 'sensitive', 'overseas']], 'start shows the consent text');
  eq([r.data.session, r.data.contact], [undefined, 'team@pilot.example.test'], 'no session before consent; contact shown');
  eq((await call('GET', '/api/m/start', { qr: qr.slice(0, -2) + 'xx' })).status, 401, 'a forged QR token is refused');
  r = await call('POST', '/api/m/consent', { qr, json: { answers: { collect: true, sensitive: true } } });
  eq([r.status, r.data.error, r.data.missing], [400, 'consent_required', ['overseas']], 'overseas transfer consent is required');
  r = await call('POST', '/api/m/consent', { qr, json: { answers: { collect: true, sensitive: true, overseas: true, followup: true } } });
  eq(r.status, 200, 'consent recorded');
  const ms = r.data.session;
  eq(store.consent(memberId).items.followup, true, 'optional item stored as answered');
  eq(store.consent(memberId).evidence.length, 64, 'hash of the consent text shown is kept');

  /* ---------- upload ---------- */
  eq((await call('POST', '/api/m/profile', { token: ms, json: { birthYear: 1968, sex: 'X' } })).status, 400, 'invalid profile refused');
  eq((await call('POST', '/api/m/profile', { token: ms, json: { birthYear: 1966, sex: 'M' } })).status, 200, 'profile saved (birth year and sex only)');
  r = await call('POST', '/api/m/uploads', { token: ms });
  const up = r.data.id;
  const p1 = fs.readFileSync(path.join(ROOT, 'sample/c28_p1.jpg')), p2 = fs.readFileSync(path.join(ROOT, 'sample/c28_p2.jpg'));
  eq((await call('PUT', `/api/m/uploads/${up}/pages/1/1`, { token: ms, raw: p1 })).status, 200, 'page 1 stored');
  eq((await call('PUT', `/api/m/uploads/${up}/pages/2/1`, { token: ms, raw: p2 })).status, 200, 'page 2 stored');
  eq((await call('PUT', `/api/m/uploads/${up}/pages/3/1`, { token: ms, raw: Buffer.from('%PDF-1.7 not an image') })).status, 415, 'a non-image page is refused');
  eq((await call('PUT', `/api/m/uploads/${up}/pages/101/1`, { token: ms, raw: p1 })).status, 400, 'page number limit');
  eq((await call('PUT', `/api/m/uploads/${up}/pages/1/1`, { token: qr, raw: p1 })).status, 401, 'the QR token is not an upload session');
  const onDisk = fs.readdirSync(path.join(dir, 'blobs', up)).map(f => fs.readFileSync(path.join(dir, 'blobs', up, f)));
  eq(onDisk.some(b => b.includes(p1.subarray(0, 64))), false, 'page files are encrypted on disk');
  r = await call('POST', `/api/m/uploads/${up}/submit`, { token: ms, json: {} });
  eq(r.status, 200, 'upload submitted');
  const rid = r.data.report;
  eq((await call('PUT', `/api/m/uploads/${up}/pages/3/1`, { token: ms, raw: p1 })).status, 409, 'a submitted upload is closed');

  /* ---------- reading job ---------- */
  eq(await worker.tick(), 1, 'worker ran one job');
  let rep = store.report(rid, true);
  eq([rep.status, rep.decision, rep.priority], ['review', 'md_review', 'routine'], 'shadow mode: report waits for review');
  yes(rep.versions.prompt && rep.versions.engine === '1.3.1' && rep.versions.guidance && rep.versions.note, 'prompt, engine, guidance and note versions recorded');
  eq(rep.cost.calls, 3, 'cost record counts the calls (read, second look, translation)');
  r = await call('GET', '/api/m/reports', { token: ms });
  eq([r.data[0].status, r.data[0].summary], ['review', undefined], 'member sees "in review", no results yet');
  eq((await call('GET', `/api/m/reports/${rid}/note`, { token: ms })).status, 404, 'no note before release');

  /* ---------- review against the original ---------- */
  r = await call('GET', '/api/review/queue', { token: rev });
  eq(r.data.map(x => x.id), [rid], 'report in the review queue');
  r = await call('GET', `/api/review/reports/${rid}`, { token: rev });
  eq(r.status, 200, 'reviewer opens the report');
  eq(r.headers.get('cache-control'), 'no-store', 'health data is never cached');
  yes(r.headers.get('content-security-policy').includes("frame-ancestors 'none'"), 'security headers set');
  let d = r.data;
  const egd = d.rows.find(x => x.key === 'egd'), ldl = d.rows.find(x => x.key === 'ldl'), hbs = d.rows.find(x => x.key === 'hbsag');
  eq(d.pages.length, 2, 'two page images listed');
  eq(JSON.stringify(d).includes('테스트회원'), false, 'the review view carries no identity');
  yes(hbs.critical && egd.critical && !d.rows.find(x => x.key === 'height').critical, 'signs, readings and marked results are critical rows; plain ones are not');
  yes(d.translation.length >= 3 && d.translation.every(t => t.en && !t.confirmed), 'translations listed, not yet confirmed');
  eq(d.blockers.map(b => b.code), ['rows', 'translation'], 'release waits for rows and translations');
  yes(d.internal_plan.length > 0, 'the engine plan is shown to the reviewer as internal reference');
  r = await call('GET', `/api/review/pages/${d.pages[0].id}`, { token: rev });
  eq(Buffer.compare(r.data, p1), 0, 'page image decrypted for the reviewer');
  eq((await call('GET', `/api/review/reports/${rid}`, { token: S.analyst })).status, 403, 'an analyst cannot see health data');
  r = await call('POST', `/api/review/reports/${rid}/sign`, { token: rev, json: { decision: 'release' } });
  eq([r.status, r.data.error, r.data.blockers.map(b => b.code)], [409, 'not_ready', ['rows', 'translation']], 'release refused while rows and translations are unchecked');
  r = await call('POST', `/api/review/reports/${rid}/edit`, { token: rev, json: { edits: [{ row: ldl.row, action: 'set', value: '99', unit: 'mg/dL' }, { row: egd.row, action: 'confirm' }], assign: [], comment: '원본 확인' } });
  eq(r.status, 200, 'edit saved');
  const ldl2 = r.data.rows.find(x => x.key === 'ldl');
  eq([ldl2.value, ldl2.editedFrom, !!ldl2.reviewed], ['99', '98 mg/dL', true], 'edited value keeps what it replaced');
  eq(r.data.version, 2, 'report version bumped');
  eq((await call('POST', `/api/review/reports/${rid}/edit`, { token: rev, json: { edits: [{ row: ldl.row, action: 'set', value: '9999' }] } })).data.error, 'range', 'out-of-range edit refused');
  eq((await call('POST', `/api/review/reports/${rid}/edit`, { token: rev, json: { assign: [{ row: egd.row, icd: 'XX' }] } })).data.error, 'icd', 'malformed ICD refused');
  eq((await call('POST', `/api/review/reports/${rid}/edit`, { token: rev, json: { translations: [{ k: d.translation[0].k, en: '한글 번역' }] } })).data.error, 'translation_text', 'a translation must be English');
  d = r.data;
  const summaryT = d.translation.find(t => /B형간염/.test(t.ko));
  r = await call('POST', `/api/review/reports/${rid}/edit`, { token: rev, json: {
    edits: d.rows.filter(x => !x.reviewed).map(x => ({ row: x.row, action: 'confirm' })),
    translations: d.translation.map(t => t.k === summaryT.k ? { k: t.k, en: 'Hepatitis B; liver nodule 1.6 cm; AFP 11.2: gastroenterology visit and contrast-enhanced CT or MRI recommended (team edit).' } : { k: t.k }) } });
  eq([r.status, r.data.blockers], [200, []], 'every row and translation confirmed: nothing blocks release');
  r = await call('POST', `/api/review/reports/${rid}/sign`, { token: rev, json: { decision: 'release', comment: '확인 완료' } });
  eq([r.status, r.data.status], [200, 'released'], 'reviewer releases the note');
  r = await call('GET', `/api/review/reports/${rid}/note`, { token: S.coord });
  let html = String(r.data);
  yes(html.includes('Reviewer Kim (test) (team member, not a physician) checked every line') && !html.includes('DRAFT'), 'released note names the reviewer, no draft mark');
  yes(html.includes('(team edit)'), 'the reviewer\'s translation is in the note');
  yes(html.includes('(name appears on the copy given to the patient)'), 'staff copy without a name unless asked');
  r = await call('GET', `/api/review/reports/${rid}/note?format=txt&name=1`, { token: S.coord });
  yes(String(r.data).startsWith('KOREAN HEALTH CHECKUP RESULTS: ENGLISH TRANSLATION\n') && String(r.data).includes('Patient: 테스트회원.'), 'coordinator copy with the name, plain text for fax or portal');
  r = await call('GET', '/api/m/reports', { token: ms });
  eq(r.data[0].status, 'released', 'member sees the result');
  const sm = r.data[0].summary;
  yes(sm.flagged.some(f => /HBs/.test(f.name) && f.flag === '양성') && sm.physician.includes('B형간염'), 'member summary: what the report marked, the physician\'s words');
  yes(sm.questions.length >= 3 && sm.questions[0].en.startsWith('My Korean checkup physician wrote'), 'questions to bring to the physician');
  eq(JSON.stringify(sm).includes('6개월마다'), false, 'no engine recommendation in the member summary');
  r = await call('GET', `/api/m/reports/${rid}/note`, { token: ms });
  yes(r.status === 200 && r.data.html.includes('Patient: 테스트회원.') && r.data.text.includes('Patient: 테스트회원.'), 'the member\'s own note carries their name');
  yes(store.events(['note_opened']).length === 1 && store.events(['note_viewed']).length === 1, 'opening the note is counted once');
  await call('GET', '/api/m/reports', { token: ms });
  eq(store.events(['note_viewed']).length, 1, 'polling does not inflate the count');

  /* ---------- messages ---------- */
  let n = store.notifications({ member: memberId });
  eq(n.map(x => x.kind).sort(), ['result_ready', 'survey', 'survey_reminder'], 'release schedules the ready message and, with the follow-up consent, the survey');
  let sw = await worker.sweep();
  eq(sw.messages, { due: 1, sent: 0, failed: 0, cancelled: 0 }, 'manual channel: the ready message goes to the outbox');
  r = await call('GET', '/api/staff/outbox', { token: S.coord });
  const due = r.data.due.find(x => x.kind === 'result_ready');
  yes(due && !JSON.stringify(r.data).includes('테스트회원'), 'outbox lists due messages without names');
  r = await call('GET', `/api/staff/outbox/${due.id}`, { token: S.coord });
  yes(r.data.text.includes('[안심 파일럿]') && r.data.text.includes('https://pilot.example.test/upload/#t=') && r.data.to === '+821000000000' && r.data.toPretty === '010-0000-0000', 'the coordinator gets the text with a fresh link and the number');
  eq(/[0-9]+\s*(mg|U\/L)|B형간염|간/.test(r.data.text.replace('[안심 파일럿]', '')), false, 'a message carries no health information');
  yes(store.auditLog(3).some(a => a.action === 'identity.read'), 'opening a message to send is an audited identity read');
  eq((await call('POST', `/api/staff/outbox/${due.id}/sent`, { token: S.coord })).status, 200, 'marked sent');
  eq(store.notification(due.id).status, 'sent', 'outbox entry closed');

  /* ---------- survey (4 weeks) ---------- */
  r = await call('GET', '/api/m/survey', { token: ms });
  eq(r.data.survey, null, 'no survey before 4 weeks');
  clock = new Date(clock.getTime() + 29 * 86400000); S = fresh();
  sw = await worker.sweep();
  yes(sw.messages.due >= 1 && store.notifications({ member: memberId, status: ['due'] }).some(x => x.kind === 'survey'), 'the survey message comes due after 4 weeks');
  const ms2 = (await call('GET', '/api/m/start', { qr: LC.qrToken(store.ring, memberId, 'center1', 30) })).data.session;
  r = await call('GET', '/api/m/survey', { token: ms2 });
  eq(r.data.survey && r.data.survey.report, rid, 'survey open for the released report');
  eq((await call('POST', '/api/m/survey', { token: ms2, json: { report: rid, shown: 'maybe' } })).status, 400, 'only fixed answers');
  r = await call('POST', '/api/m/survey', { token: ms2, json: { report: rid, shown: 'yes', visit: '2026-12', reaction: 'used', new_info: 'yes', followup: 'done', helpful: 5, comment: '주치의가 노트를 보고 CT를 잡아 줬어요' } });
  eq(r.status, 200, 'survey answered');
  yes(store.events(['pcp_visit']).length === 1 && store.events(['followup_done']).length === 1, 'answers become the PCP visit and follow-up events');
  eq(store.notifications({ member: memberId, status: ['scheduled', 'due'] }).filter(x => /survey/.test(x.kind)).length, 0, 'survey messages cancelled once answered');
  eq((await call('POST', '/api/m/survey', { token: ms2, json: { report: rid, shown: 'yes' } })).data.error, 'survey_not_due', 'one answer per report');
  r = await call('GET', '/api/staff/surveys', { token: S.coord });
  eq(r.data[0].answers.comment, '주치의가 노트를 보고 CT를 잡아 줬어요', 'coordinator reads the comment (sealed at rest)');
  eq((await call('GET', '/api/staff/surveys', { token: S.analyst })).status, 403, 'an analyst cannot read survey comments');

  /* ---------- codes ---------- */
  eq((await call('POST', '/api/codes/decide', { token: rev, json: { system: 'LOINC', code: '4548-4', status: 'approved', note: 'checked' } })).status, 200, 'reviewer approves a code');
  r = await call('GET', '/api/codes', { token: rev });
  eq(r.data.codes.find(c => c.code === '4548-4').status, 'approved', 'approval layered over the code list');
  eq(r.data.codes.some(c => c.status === 'retired'), false, 'retired codes are not offered for approval');
  eq((await call('POST', '/api/codes/decide', { token: rev, json: { system: 'LOINC', code: '0000-0', status: 'approved' } })).status, 404, 'unknown code refused');

  /* ---------- metrics ---------- */
  r = await call('GET', '/api/metrics/funnel', { token: S.analyst });
  eq(r.data.steps.map(s => s.n), [1, 1, 1, 1, 1, 1, 1, 1, 1], 'one member through every step');
  eq(r.data.review, { read: 1, wouldAuto: 0 }, 'shadow review counted');
  eq([r.data.pilot.uploadRate, r.data.pilot.pcpRate, r.data.pilot.followupRate, r.data.pilot.newToPcpRate], [100, 100, 100, 100], 'pilot rates');
  yes(r.data.accuracy.rowsChecked > 20 && r.data.accuracy.corrected.numeric === 1 && r.data.accuracy.translationsRewritten === 1, 'reviewer corrections counted by kind (accuracy on real forms)');
  yes(r.data.survey.helpfulAvg === 5 && r.data.survey.pcpUsedNote === 1, 'survey answers aggregated');
  yes(typeof r.data.pilot.reviewMinutesMedian === 'number' && r.data.pilot.costPerReportUsd === 0, 'review minutes and cost per report');
  r = await call('GET', '/api/metrics/funnel.csv', { token: S.analyst });
  yes(String(r.data).split('\n')[1].startsWith(memberId + ',center1,'), 'CSV row per member');
  eq(String(r.data).includes('테스트회원'), false, 'metrics carry no identity');

  /* ---------- audit ---------- */
  r = await call('GET', '/api/admin/audit', { token: S.admin });
  eq(r.data.verify.ok, true, 'audit chain intact');
  const acts = store.auditLog(500).map(x => x.action);
  eq(['staff.login', 'staff.login_failed', 'report.view', 'page.view', 'report.edit', 'report.release', 'note.export', 'note.own', 'code.approved', 'notify.sent', 'survey.read'].filter(a => !acts.includes(a)), [], 'sign-ins and every access to health data are audited');
  eq(JSON.stringify(r.data).includes('테스트회원'), false, 'audit carries no identity');
  r = await call('GET', `/api/staff/members/${memberId}/identity`, { token: S.coord });
  eq([r.data.name, r.data.phonePretty], ['테스트회원', '010-0000-0000'], 'coordinator can read identity');

  /* ---------- originals erased 30 days after the note ---------- */
  {
    const pageId = store.pages(up)[0].id;
    sw = await worker.sweep();
    eq(sw.originals, 0, 'originals stay for 30 days after the note');
    clock = new Date(clock.getTime() + 2 * 86400000); S = fresh();
    sw = await worker.sweep();
    eq(sw.originals, 1, 'originals of a note released over 30 days ago are erased');
    eq([fs.existsSync(path.join(dir, 'blobs', up)), store.pages(up).length], [false, 0], 'page files and rows gone');
    eq((await call('GET', `/api/review/pages/${pageId}`, { token: rev })).status, 404, 'page no longer served');
    eq((await call('POST', `/api/review/reports/${rid}/sign`, { token: rev, json: { decision: 'reread' } })).status, 409, 'a released report cannot be read again');
    r = await call('GET', `/api/review/reports/${rid}`, { token: rev });
    yes(r.data.originals_erased_at && r.data.pages.length === 0 && r.data.note.text.includes('checked every line'), 'the reading and note stay until the pilot ends');
    eq(store.uploadText(up), null, 'the PDF text layer is gone too');
    yes(store.auditLog(20).some(a => a.action === 'originals.erase'), 'erasure is audited');
  }

  /* ---------- failures ---------- */
  {
    const m2 = store.createMember({ center: 'center1', identity: {}, profile: { synthetic: true, country: 'KR', birthYear: 1970, sex: 'F' } });
    require('./consent.js').record(store, m2, 'ko.v1', { collect: true, sensitive: true, overseas: true });
    const u2 = store.createUpload(m2); store.putPage(u2, 1, 1, p1, 'image/jpeg'); store.submitUpload(u2, [1]);
    const r2 = store.createReport(m2, u2); store.enqueue('read', r2);
    nextLlm = () => ({ name: 'flaky', images: true, maxCount: 6, s: async () => { throw Object.assign(new Error('overloaded'), { status: 529 }); } });
    await worker.tick();
    eq([store.jobs('queued').length, store.report(r2).status], [1, 'reading'], 'overload: job back in the queue');
    eq(await worker.tick(), 0, 'not retried before its backoff');
    clock = new Date(clock.getTime() + 31000);
    nextLlm = () => ({ name: 'refuse', images: true, maxCount: 6, s: async () => { throw Object.assign(new Error('refusal'), { code: 'refusal' }); } });
    await worker.tick();
    eq([store.report(r2).status, store.report(r2).error], ['failed', 'refusal'], 'refusal: report failed, visible to reviewers');
    S = fresh();
    r = await call('GET', '/api/review/queue', { token: rev });
    yes(r.data.some(x => x.id === r2 && x.status === 'failed'), 'failed report in the queue');
    const m3 = store.createMember({ identity: {}, profile: {} }), u3 = store.createUpload(m3); store.putPage(u3, 1, 1, p1, 'image/jpeg');
    const r3 = store.createReport(m3, u3); store.enqueue('read', r3); nextLlm = () => L.replay({});
    await worker.tick();
    eq(store.report(r3).error, 'consent_missing', 'no reading without consent on record');
    // member data reaches a live provider only if the consent text the member agreed to names it as a recipient
    const seen = [], sent = [];
    const client = { messages: { stream: b => { sent.push(b.model); return { on() {}, finalMessage: async () => ({ model: b.model, stop_reason: 'end_turn', usage: { input_tokens: 1, output_tokens: 1 }, content: [{ type: 'text', text: '{"items": []}' }] }) }; } } };
    nextLlm = (dataClass, ctx) => { seen.push([dataClass, ctx && ctx.recipients]); return L.claude({ provider: 'anthropic', dataClass, recipients: ctx && ctx.recipients, env: { ANSIM_LLM_TERMS: 'checked 2026-11-25' }, client }); };
    const phiReport = version => {
      const m = store.createMember({ identity: {}, profile: { country: 'KR', birthYear: 1970, sex: 'F' } });
      require('./consent.js').record(store, m, version, { collect: true, sensitive: true, overseas: true });
      const u = store.createUpload(m); store.putPage(u, 1, 1, p1, 'image/jpeg'); store.submitUpload(u, [1]);
      const rr = store.createReport(m, u); store.enqueue('read', rr); return rr;
    };
    const r4 = phiReport('ko.v1');
    await worker.tick();
    eq([seen[0], store.report(r4).status, store.report(r4).error, sent.length], [['phi', []], 'failed', 'recipient_not_disclosed', 0], 'consent text naming no provider: member data never sent');
    const r5 = phiReport('ko.v3');
    await worker.tick();
    eq([seen[1], sent.length], [['phi', ['team', 'anthropic', 'twilio']], 1], 'consent text naming Anthropic: the worker passes it on and the request is made');
    yes(!['recipient_not_disclosed', 'terms_required'].includes(store.report(r5).error), 'no consent or terms refusal under ko.v3');
  }

  /* ---------- center QR, reminders, lost link, help ---------- */
  r = await call('POST', '/api/staff/center-qr', { token: S.coord, json: { center: 'center1' } });
  yes(r.status === 200 && r.data.svg.startsWith('<svg'), 'center QR with its image');
  const cq = r.data.token, before = store.reports().length;
  r = await call('GET', '/api/m/start', { qr: cq });
  eq([r.data.center, r.data.consented], [true, false], 'center QR opens the consent screen');
  r = await call('POST', '/api/m/consent', { qr: cq, json: { answers: { collect: true, sensitive: true, overseas: true }, identity: { name: '', phone: '' } } });
  eq(r.data.error, 'identity_required', 'center QR asks for name and phone');
  r = await call('POST', '/api/m/consent', { qr: cq, json: { answers: { collect: true, sensitive: true, overseas: true }, identity: { name: '센터회원', phone: '12345' } } });
  eq(r.data.error, 'phone_invalid', 'a phone number that is neither Korean nor US is refused');
  r = await call('POST', '/api/m/consent', { qr: cq, json: { answers: { collect: true, sensitive: true }, identity: { name: '센터회원', phone: '(617) 555-0101' } } });
  eq([r.data.error, r.data.missing], ['consent_required', ['overseas']], 'center QR: no member without every required consent');
  eq(store.events(['qr_issued']).filter(e => e.meta && e.meta.via === 'center_qr').length, 0, 'nothing stored before consent');
  const due10 = new Date(clock.getTime() + 10 * 86400000).toISOString().slice(0, 10);
  r = await call('POST', '/api/m/consent', { qr: cq, json: { answers: { collect: true, sensitive: true, overseas: true }, identity: { name: '센터회원', phone: '(617) 555-0101' }, resultDue: due10 } });
  yes(r.status === 200 && r.data.session && r.data.personal, 'center QR consent creates a member with a personal link');
  const cMember = K.verifyToken(store.ring, r.data.personal, 'qr').m, cs = r.data.session;
  eq(store.notifications({ member: cMember }).map(x => x.kind + ':' + x.due_at.slice(0, 10)), ['welcome:' + clock.toISOString().slice(0, 10), 'upload_reminder:' + due10, 'upload_reminder:' + LC.addDays(due10 + 'T15:00:00.000Z', 4).slice(0, 10)], 'welcome now, reminders on the expected result day and four days later');
  r = await call('GET', '/api/m/start', { qr: r.data.personal });
  eq(r.data.consented, true, 'the personal link returns to the consented member');
  eq(store.reports().length, before, 'no report before an upload');
  eq((await call('POST', '/api/m/help', { token: cs, json: { reason: 'upload_failed' } })).status, 200, 'the member asks the team for help');
  r = await call('GET', '/api/staff/members', { token: S.coord });
  yes(r.data.find(x => x.id === cMember).help && !JSON.stringify(r.data).includes('센터회원'), 'the coordinator sees who needs help, without names');
  // lost link: same answer whether or not the number is known
  eq((await call('POST', '/api/m/link', { json: { phone: '617-555-0101' } })).data, { ok: true }, 'a lost link is requested by phone number');
  eq((await call('POST', '/api/m/link', { json: { phone: '617-555-0199' } })).data, { ok: true }, 'an unknown number gets the same answer');
  eq(store.notifications({ member: cMember, kind: 'link' }).length, 1, 'only the registered member gets a link message');
  // Twilio: the reminder goes out by text once due; nothing goes once something was uploaded
  const twCfg = Object.assign({}, cfg, { notify: { channel: 'twilio', twilio: { sid: 'AC' + '0'.repeat(32), token: 't', from: '+16175550000' } } });
  const calls = [];
  const fakeFetch = async (url, o) => { calls.push({ url, body: new URLSearchParams(o.body) }); return { ok: true, status: 201, json: async () => ({ sid: 'SM1' }) }; };
  const out = await LC.dispatch(store, twCfg, { fetch: fakeFetch });
  yes(out.sent >= 2 && calls.every(c => c.body.get('To') === '+16175550101' || c.body.get('To') === '+821000000000'), 'Twilio sends due messages to the stored number');
  yes(calls.some(c => c.body.get('Body').includes('STOP')) && calls.every(c => !/B형간염|mg\/dL/.test(c.body.get('Body'))), 'the welcome text says how to stop; no health information');
  // an upload before the expected day cancels the reminders
  eq((await call('POST', '/api/m/profile', { token: cs, json: { birthYear: 1962, sex: 'F' } })).status, 200, 'center member profile');
  const cu = (await call('POST', '/api/m/uploads', { token: cs })).data.id;
  await call('PUT', `/api/m/uploads/${cu}/pages/1/1`, { token: cs, raw: p1 });
  eq((await call('POST', `/api/m/uploads/${cu}/submit`, { token: cs, json: {} })).status, 200, 'center member uploads');
  eq(store.notifications({ member: cMember, kind: 'upload_reminder', status: ['scheduled', 'due'] }).length, 0, 'an upload cancels the reminders');
  clock = new Date(due10 + 'T16:00:00Z'); S = fresh();
  eq((await LC.dispatch(store, twCfg, { fetch: fakeFetch })).sent, 0, 'nothing left to send on the reminder day');

  /* ---------- withdrawal ---------- */
  eq((await call('POST', '/api/m/withdraw', { token: ms2 })).status, 200, 'member withdraws');
  eq(store.member(memberId).status, 'erased', 'member erased');
  eq(store.identity(memberId, adminA), null, 'identity gone');
  eq(store.report(rid, true).data, null, 'report data gone');
  eq(store.surveys(memberId)[0].answers, null, 'survey answers gone');
  eq((await call('GET', '/api/m/start', { qr })).status, 410, 'QR link dead after withdrawal');
  eq(store.consents(memberId).length > 0 && !!store.consents(memberId)[0].withdrawn_at, true, 'consent record kept with withdrawal time');
  eq(store.membersByPhone('+821000000000'), [], 'the phone lookup is gone too');
  eq(store.verifyAudit().ok, true, 'audit chain still intact');

  /* ---------- retention cap ---------- */
  {
    const w2 = new Worker({ store, llmFor: () => L.replay({}), cfg: Object.assign({}, cfg, { retentionDays: 30 }), log: () => {} });
    const old = store.createMember({ identity: { name: 'old' }, profile: {} });
    clock = new Date(clock.getTime() + 31 * 86400000);
    const young = store.createMember({ identity: { name: 'new' }, profile: {} });
    const s = await w2.sweep();
    eq([store.member(old).status, store.member(young).status], ['erased', 'active'], 'retention sweep erases members past the period only');
    yes(s.erased >= 1 && s.head && s.head.ok, 'sweep logs the audit head');
  }

  /* ---------- pages and production checks ---------- */
  S = fresh();
  r = await call('GET', '/upload/reader_core.js');
  yes(r.status === 200 && String(r.data).includes('async function rdIntake'), 'upload page gets the demo reader intake');
  eq((await call('GET', '/upload/../../.data/ansim.db')).status, 404, 'no path traversal');
  eq((await call('GET', '/healthz')).data.ok, true, 'health check');
  r = await call('GET', '/privacy/');
  html = String(r.data);
  yes(r.status === 200 && html.includes('국외 이전') && html.includes('Anthropic, PBC') && html.includes('team@pilot.example.test') && html.includes('법률 검토 전 초안'), 'privacy page from the consent text, with the contact address');
  const prod = problems(load({ ANSIM_ENV: 'production' }), { ANSIM_ENV: 'production' });
  eq(prod.length, 9, 'production refuses to start without keys, data terms, live LLM, https, the proxy setting, a reviewed and filled-in consent text, contact and end date');
  const prodOk = { ANSIM_ENV: 'production', ANSIM_KEYS: K.newKey('k1'), ANSIM_LLM_TERMS: 'Anthropic commercial terms, checked 2026-11-25', ANSIM_LLM: 'anthropic', ANSIM_PUBLIC_URL: 'https://x.example', ANSIM_CONTACT_EMAIL: 'team@x.example', ANSIM_PILOT_END: '2027-02-28', ANSIM_TRUST_PROXY: '1' };
  const left = problems(load(prodOk), prodOk);
  eq([left.length, left[0], left[1].startsWith('consent text ko.v3 still has [placeholders]')], [2, 'consent text ko.v3 is not approved by legal review', true], 'the draft consent text alone blocks production');
  const tw = Object.assign({}, prodOk, { ANSIM_NOTIFY: 'twilio' });
  yes(problems(load(tw), tw).some(x => x.startsWith('ANSIM_NOTIFY=twilio needs TWILIO_ACCOUNT_SID')), 'Twilio needs its account settings');
  const bed = Object.assign({}, prodOk, { ANSIM_LLM: 'bedrock' });
  yes(problems(load(bed), bed).includes('consent text ko.v3 does not name the LLM provider (aws) as an overseas recipient'), 'Bedrock needs a consent text naming AWS');
  const v1 = Object.assign({}, prodOk, { ANSIM_CONSENT_VERSION: 'ko.v1' });
  yes(problems(load(v1), v1).includes('consent text ko.v1 does not name the LLM provider (anthropic) as an overseas recipient'), 'a consent text without the provider blocks production');
  eq(problems(load(Object.assign({}, prodOk, { ANSIM_POLICY: 'gated' })), prodOk).length, 3, 'gated release needs a recorded sign-off');
  yes(problems(load({ ANSIM_ORIGINALS_DAYS: '45' })).length === 1, 'originals cannot be kept longer than the consent text says');
  eq([N.e164('010-1234-5678'), N.e164('(617) 555-0101'), N.e164('+82 10 1234 5678'), N.e164('1-617-555-0101'), N.e164('555-0101')], ['+821012345678', '+16175550101', '+821012345678', '+16175550101', null], 'phone numbers as typed become E.164');

  /* ---------- review findings (2026-11-25) ---------- */
  {
    S = fresh();
    // a malformed request line answers 400 and the server keeps running
    const net = require('net');
    const raw = await new Promise(res => { const c = net.connect(server.address().port, '127.0.0.1', () => c.write('GET //a:b HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n')); let d = ''; c.on('data', x => { d += x; }); c.on('end', () => res(d)); c.on('error', () => res(d)); });
    eq([/^HTTP\/1\.1 400/.test(raw), (await call('GET', '/healthz')).data.ok], [true, true], 'a malformed URL is a 400, not a crash');
    // the member token is checked before a body is read
    eq((await call('POST', '/api/m/consent', { qr: 'x.y', json: { pad: 'x'.repeat(100000) } })).status, 401, 'a bad member token is refused before the body');
    // withdrawal while the model is reading: nothing comes back
    const mw = store.createMember({ identity: { name: 'race' }, profile: { synthetic: true, country: 'KR', birthYear: 1966, sex: 'M' } });
    require('./consent.js').record(store, mw, 'ko.v3', { collect: true, sensitive: true, overseas: true });
    const uw = store.createUpload(mw); store.putPage(uw, 1, 1, p1, 'image/jpeg'); store.submitUpload(uw, [1]);
    const rw = store.createReport(mw, uw); store.enqueue('read', rw);
    let release; const gate = new Promise(r => { release = r; });
    nextLlm = () => { const C = L.replay({ extract: [C28], translate: DICT }); const s0 = C.s.bind(C); C.s = async (pr, o) => { await gate; return s0(pr, o); }; return C; };
    const running = worker.tick();
    await new Promise(r => setTimeout(r, 50));
    require('./consent.js').withdraw(store, mw, { id: mw, role: 'member' });
    release(); await running;
    eq([store.report(rw).status, store.report(rw, true).data], ['erased', null], 'a reading that finishes after withdrawal is discarded');
    // a failed translation call: the reviewer writes the English, and the note can go out
    nextLlm = () => { const C = L.replay({ extract: [C28] }); const s0 = C.s.bind(C); C.s = async (pr, o) => { if (/^You translate/.test(pr)) throw Object.assign(new Error('x'), { code: 'overloaded' }); return s0(pr, o); }; return C; };
    const mt = store.createMember({ identity: { name: 't' }, profile: { synthetic: true, country: 'KR', birthYear: 1966, sex: 'M' } });
    require('./consent.js').record(store, mt, 'ko.v3', { collect: true, sensitive: true, overseas: true });
    const ut = store.createUpload(mt); store.putPage(ut, 1, 1, p1, 'image/jpeg'); store.submitUpload(ut, [1]);
    const rt = store.createReport(mt, ut); store.enqueue('read', rt);
    await worker.tick();
    let dt = (await call('GET', `/api/review/reports/${rt}`, { token: rev })).data;
    yes(dt.exam.trError === 'overloaded' && dt.translation.every(t => !t.en), 'translation call failed: every string pending');
    r = await call('POST', `/api/review/reports/${rt}/edit`, { token: rev, json: { edits: dt.rows.map(x => ({ row: x.row, action: 'confirm' })), translations: dt.translation.map(t => ({ k: t.k, en: DICT[t.ko] })) } });
    eq([r.status, r.data.blockers], [200, []], 'the reviewer writes every translation the model never gave');
    eq((await call('POST', `/api/review/reports/${rt}/sign`, { token: rev, json: { decision: 'release' } })).data.status, 'released', 'and the note goes out');
    // keys that are not translation keys or row numbers are refused; nothing leaks into shared prototypes
    const ms3 = store.createMember({ identity: {}, profile: { synthetic: true, country: 'KR', birthYear: 1966, sex: 'M' } });
    require('./consent.js').record(store, ms3, 'ko.v3', { collect: true, sensitive: true, overseas: true });
    const u3b = store.createUpload(ms3); store.putPage(u3b, 1, 1, p1, 'image/jpeg'); store.submitUpload(u3b, [1]);
    const r3b = store.createReport(ms3, u3b); store.enqueue('read', r3b); nextLlm = () => L.replay({ extract: [C28], translate: DICT }); await worker.tick();
    eq((await call('POST', `/api/review/reports/${r3b}/edit`, { token: rev, json: { translations: [{ k: '__proto__' }] } })).data.error, 'translation', 'a non-key translation is refused');
    eq((await call('POST', `/api/review/reports/${r3b}/edit`, { token: rev, json: { edits: [{ row: '__proto__', action: 'confirm' }] } })).data.error, 'row', 'a non-number row is refused');
    eq([({}).by, [].reviewed], [undefined, undefined], 'no shared prototype was touched');
    // at most three open uploads per member
    const mu = (await call('POST', '/api/m/consent', { qr: cq, json: { answers: { collect: true, sensitive: true, overseas: true }, identity: { name: '업로드', phone: '617-555-0177' } } })).data.session;
    for (let i = 0; i < 3; i++) await call('POST', '/api/m/uploads', { token: mu });
    eq((await call('POST', '/api/m/uploads', { token: mu })).data.error, 'too_many_uploads', 'open uploads are capped');
    // Twilio gets a number only when the member's own consent text names it
    const mv2 = store.createMember({ identity: { name: 'v2', phone: '+16175550188' }, profile: {} });
    require('./consent.js').record(store, mv2, 'ko.v2', { collect: true, sensitive: true, overseas: true });
    store.notify(mv2, 'link');
    const sentTo = [];
    await LC.dispatch(store, twCfg, { fetch: async (u, o) => { sentTo.push(new URLSearchParams(o.body).get('To')); return { ok: true, status: 201, json: async () => ({ sid: 'SM2' }) }; } });
    eq([sentTo.includes('+16175550188'), store.notifications({ member: mv2 })[0].status], [false, 'due'], 'a member under a text without Twilio stays in the manual outbox');
  }

  /* ---------- the pilot's end ---------- */
  {
    const end = Object.assign({}, cfg, { pilotEnd: clock.toISOString().slice(0, 10) });
    const s2 = http.createServer(createApp({ store, cfg: end }));
    await new Promise(res => s2.listen(0, '127.0.0.1', res));
    const b2 = `http://127.0.0.1:${s2.address().port}`;
    eq((await fetch(b2 + '/api/m/consent', { method: 'POST', headers: { 'X-Ansim-Token': cq, 'Content-Type': 'application/json' }, body: '{}' })).status, 400, 'on the last day registration is still open (this call only lacks answers)');
    clock = new Date(clock.getTime() + 86400000);
    eq((await (await fetch(b2 + '/api/m/consent', { method: 'POST', headers: { 'X-Ansim-Token': cq, 'Content-Type': 'application/json' }, body: '{}' })).json()).error, 'pilot_ended', 'after the last day no one can register');
    const he = LC.housekeeping(store, end);
    yes(he.ended && he.erased >= 1 && store.activeMembers().length === 0, 'after the last day every member is erased');
    eq(store.member(cMember).status, 'erased', 'including the center member');
    eq(store.verifyAudit().ok, true, 'audit chain intact after the end');
    await new Promise(res => s2.close(res));
  }

  server.close(); store.close(); fs.rmSync(dir, { recursive: true, force: true });
  console.log(`api: ${ok} passed, ${bad} failed`);
  process.exitCode = bad ? 1 : 0;
})().catch(e => { console.error(e); process.exit(1); });
