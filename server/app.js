/* HTTP API and pages for the pilot. node:http only, no framework.
   Who can do what
     member       a signed link (center QR or personal) opens the member page; consent turns it into a short session
                  (profile, upload, status, note, survey, withdraw)
     coordinator  members and their progress, QR links, identity when needed (audited), the message outbox, surveys
     reviewer     checks each reading against the original pages (values, translations, codes) and releases the note
     analyst      pilot metrics only (no health data)
     admin        everything above plus the audit chain
   Staff sign in with their staff token and an authenticator code (server/totp.js) and get a session that ends after
   12 hours or 30 idle minutes. Every read of health data or identity by staff is written to the audit chain.
   Responses that carry health data are never cached. Tokens travel in headers, never in a URL. */
'use strict';
const fs = require('fs');
const path = require('path');
const K = require('./crypto.js');
const T = require('./terminology.js');
const R = require('./reader_core.js');
const consent = require('./consent.js');
const metrics = require('./metrics.js');
const LC = require('./lifecycle.js');
const N = require('./notify.js');
const privacy = require('./privacy.js');
const { finish } = require('./pipeline.js');
const { applyEdits, assignedCodes, criticalRows, releaseBlockers } = require('./review.js');
const { reasonText, CRITICAL } = require('./triage.js');
const { noteHtml, noteText } = require('./note.js');
const TR = require('./translate.js');
const QR = require('./qr.js');

class HttpError extends Error { constructor(status, code, extra) { super(code); this.status = status; this.code = code; this.extra = extra; } }
const STATUS_OF = { consent_required: 400, consent_version: 400, consent_draft: 503, consent_missing: 403, token_format: 401, token_signature: 401, token_type: 401, token_expired: 401,
  row: 400, value: 400, range: 400, icd: 400, action: 400, ack: 400, translation: 400, translation_text: 400,
  staff_auth: 401, otp_required: 401, otp_invalid: 401, otp_setup: 403, locked: 423 };

const ROOT = path.join(__dirname, '..');
const PUB = path.join(__dirname, 'public');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml' };
const STATIC = {
  '/upload/': path.join(PUB, 'upload.html'), '/upload/upload.js': path.join(PUB, 'upload.js'), '/upload/app.css': path.join(PUB, 'app.css'),
  '/upload/note.html': path.join(PUB, 'note.html'), '/upload/note.js': path.join(PUB, 'note.js'),
  '/upload/logo.svg': path.join(ROOT, 'assets', 'brand', 'ansim-wordmark-white.svg'), '/upload/icon.svg': path.join(ROOT, 'assets', 'brand', 'ansim-app-icon.svg'),
  '/upload/pdfjs/pdf.min.js': path.join(ROOT, 'pdfjs', 'pdf.min.js'), '/upload/pdfjs/pdf.worker.min.js': path.join(ROOT, 'pdfjs', 'pdf.worker.min.js'), '/upload/pdfjs/cmaps-ko.json': path.join(ROOT, 'pdfjs', 'cmaps-ko.json'),
  '/upload/pdfjs/legacy/pdf.min.js': path.join(ROOT, 'pdfjs', 'legacy', 'pdf.min.js'), '/upload/pdfjs/legacy/pdf.worker.min.js': path.join(ROOT, 'pdfjs', 'legacy', 'pdf.worker.min.js'),
  '/review/': path.join(PUB, 'review.html'), '/review/review.js': path.join(PUB, 'review.js'), '/review/app.css': path.join(PUB, 'app.css'), '/review/logo.svg': path.join(ROOT, 'assets', 'brand', 'ansim-wordmark-white.svg')
};
// the browser half of the reader (photo crop, strips, PDF pages): the same file the demo uses, cut at the same marker
const READER_JS = () => fs.readFileSync(path.join(ROOT, 'src', 'reader.js'), 'utf8').split('/* ---------- screens')[0];

const IMG = buf => buf.length > 3 && ((buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) ? 'image/jpeg' : (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e) ? 'image/png' : (buf.slice(0, 4).toString() === 'RIFF' && buf.slice(8, 12).toString() === 'WEBP') ? 'image/webp' : null);
// pages: a page number is the page's place in the files the member picked (blank pages count), so it can pass 30
const LIMIT = { json: 256 * 1024, submit: 4 * 1024 * 1024, page: 4 * 1024 * 1024, pages: 100, strips: 4, uploadBytes: 80 * 1024 * 1024, openUploads: 3 };
const QUAL = new Set(['hbsag', 'antihbs', 'antihbc', 'hbeag', 'hcv', 'hp_igg', 'hp_direct', 'uprot', 'fit', 'igra', 'hpv']);
// the name as a US clinic would file it: "SOONJA KIM (김순자)" when the member gave the English spelling
const nameEnOf = v => String(v || '').replace(/[^A-Za-z .'-]/g, '').replace(/\s+/g, ' ').trim().slice(0, 60);
const displayName = idn => !idn ? null : idn.nameEn ? `${idn.nameEn}${idn.name ? ` (${idn.name})` : ''}` : (idn.name || null);
// the follow-up survey (4 weeks after the note): fixed answers only, plus one optional comment
const SURVEY = {
  shown: ['yes', 'not_yet', 'no_pcp'],
  reaction: ['used', 'read', 'not_read', 'unknown'],
  new_info: ['yes', 'no', 'unknown'],
  followup: ['done', 'scheduled', 'none', 'unknown'],
  helpful: [1, 2, 3, 4, 5]
};

function createApp({ store, cfg, asOf }) {
  cfg = Object.assign({ notify: { channel: 'manual' }, staff: { requireTotp: false, sessionHours: 12, idleMin: 30 }, originalsDays: 30, surveyDays: 28, qrTtlDays: 30, sessionTtlMin: 120 }, cfg);
  const routes = [];
  // who: null (public), 'qr' or 'ms' (member token, checked in the handler), or the staff roles allowed
  const route = (method, pattern, who, fn, opts) => routes.push({ method, re: new RegExp('^' + pattern.replace(/:(\w+)/g, '(?<$1>[^/]+)') + '$'), who, fn, opts: opts || {} });
  const list = () => store.codeList(T.readList());
  const rate = new Map();
  const noteOpts = extra => Object.assign({ contact: cfg.contact || null }, extra || {});

  /* ---------- helpers ---------- */
  function limited(ip, bucket, max, windowMs) {
    const k = bucket + '|' + ip, t = Date.now(), r = rate.get(k);
    if (!r || r.reset < t) { rate.set(k, { n: 1, reset: t + (windowMs || 60000) }); if (rate.size > 20000) rate.clear(); return false; }
    return ++r.n > max;
  }
  // personal QR (one member) and center QR (one code for a whole center, printed on the leaflet at the center; each scan
  // that gives consent creates a new member)
  const qrToken = (memberId, center) => LC.qrToken(store.ring, memberId, center, cfg.qrTtlDays);
  const centerToken = center => K.signToken(store.ring, { typ: 'cq', c: center }, 180 * 86400);
  const session = memberId => K.signToken(store.ring, { typ: 'ms', m: memberId }, cfg.sessionTtlMin * 60);
  const uploadUrl = token => LC.uploadUrl(cfg.publicUrl, token);
  const qrOut = token => ({ token, url: uploadUrl(token), svg: QR.svg(uploadUrl(token), { px: 5 }) });
  function memberOf(ctx, typ) {
    const hdr = typ === 'qr' ? ctx.req.headers['x-ansim-token'] : (ctx.req.headers.authorization || '').replace(/^Bearer\s+/i, '');
    const t = K.verifyToken(store.ring, hdr, typ);
    const m = store.member(t.m);
    if (!m || m.status !== 'active') throw new HttpError(410, 'member_inactive');
    return m;
  }
  // the QR header holds either a personal or a center token
  const qrKind = ctx => { const t = K.verifyToken(store.ring, ctx.req.headers['x-ansim-token']); if (!['qr', 'cq'].includes(t.typ)) throw new HttpError(401, 'token_type'); return t; };
  function ownUpload(m, id) { const u = store.upload(id); if (!u || u.member_id !== m.id) throw new HttpError(404, 'upload'); return u; }
  function ownReport(id) { const r = store.report(id, true); if (!r) throw new HttpError(404, 'report'); return r; }
  const intIn = (v, lo, hi) => Number.isInteger(+v) && +v >= lo && +v <= hi ? +v : null;
  // a date the member expects results: today to 120 days ahead
  const dueDate = v => { if (!v) return null; if (!/^\d{4}-\d{2}-\d{2}$/.test(v) || isNaN(Date.parse(v)) || new Date(v + 'T00:00:00Z').toISOString().slice(0, 10) !== v) throw new HttpError(400, 'date'); const d = (Date.parse(v) - Date.parse(store.iso().slice(0, 10))) / 864e5; if (d < 0 || d > 120) throw new HttpError(400, 'date'); return v; };
  const pilotOver = () => LC.pilotOver(cfg, store.iso());
  const surveyDue = r => r && r.status === 'released' && r.released_at && (Date.parse(store.iso()) - Date.parse(r.released_at)) / 864e5 >= cfg.surveyDays;

  // the reviewer's view of one report: every row with its checks, codes and where it sits on the page
  function detail(r) {
    const d = r.data, meta = d.meta, out = d.outputs, rows = meta.items.concat(meta.other), nItems = meta.items.length;
    const codesOf = i => i < nItems ? ((out.coded.readings.find(x => x.i === i) || out.coded.observations.find(x => x.i === i) || {}).found || []) : [];
    const loincOf = i => i < nItems ? (out.coded.observations.find(x => x.i === i) || {}).loinc || null : (out.coded.other.find(x => x.j === i - nItems) || {}).loinc || null;
    const tri = new Map(out.triage.items.map(x => [x.i, x])), crit = new Set(criticalRows(meta, out));
    const erased = r.upload_id ? store.originalsErased(r.upload_id) : null;
    return {
      id: r.id, member: r.member_id, status: r.status, priority: r.priority, decision: r.decision, wouldAuto: !!r.would_auto, version: r.version,
      created_at: r.created_at, read_at: r.read_at, released_at: r.released_at, versions: r.versions, cost: r.cost, asOf: d.asOf, policy: cfg.policy.mode, error: r.error || null,
      exam: { center: meta.center, type: meta.type, date: meta.date, origin: meta.origin, summary: meta.summary, unread: meta.unread, dateCheck: !!meta.dateCheck, verify: meta.verify || null,
        sex: meta.sex || null, birthYear: meta.birthYear || null, failed: meta.failed || [], trError: meta.trError || null, ack: meta.ack || [] },
      member_profile: { birthYear: d.member.birthYear, sex: d.member.sex },
      rows: rows.map((x, i) => {
        const t = tri.get(i), c = R.RD_BY[x.key];
        return { row: i, key: x.key, term: c ? c.en : null, ko: c ? c.ko : null, label: x.label, value: x.value, unit: x.unit, ref: x.ref, flag: x.flag, date: x.date || null, page: x.page, img: x.img, y: x.y,
          conf: x.conf, text: R.RD_TEXT_KEYS.has(x.key), held: R.rdHeld(x), reviewed: x.reviewed || null, editedFrom: x.editedFrom || null, fixedFrom: x.fixedFrom || null, added: !!x.added, assigned: x.assigned || [],
          critical: crit.has(i), kind: QUAL.has(x.key) ? 'polarity' : R.RD_TEXT_KEYS.has(x.key) ? 'reading' : 'numeric',
          reasons: t ? t.reasons.map(c2 => ({ code: c2, ko: reasonText(c2, 'ko') })) : [], risks: t ? t.risks.map(c2 => ({ code: c2, ko: CRITICAL[c2] ? CRITICAL[c2].ko : c2 })) : [],
          why: (x.xwhy || []).map(c2 => R.RD_XWHY[c2] ? R.RD_XWHY[c2][0] : c2), loinc: loincOf(i), codes: codesOf(i), past: x.past || [] };
      }),
      report_reasons: out.triage.report.map(c2 => ({ code: c2, ko: reasonText(c2, 'ko') })),
      translation: (out.translation || []).map(t => Object.assign({}, t, { problems: t.problems.map(p => ({ code: p, ko: TR.PROBLEM[p] || (p === 'missing' ? '번역 없음' : p) })) })),
      blockers: r.status === 'review' ? releaseBlockers(meta, out) : [],
      unmapped: out.coded.unmapped,
      // the engine's own plan: internal reference for the pilot's metrics, never shown to the member or in the note
      internal_plan: out.coded.plan.map(p => ({ id: p.id, tier: p.tier, title: p.title })),
      note: out.note, summary: out.summary,
      originals_erased_at: erased,
      pages: r.upload_id && !erased ? store.pages(r.upload_id).map(p => ({ id: p.id, n: p.n, strip: p.strip })) : [],
      reviews: store.reviews(r.id).map(v => ({ reviewer: v.reviewer, action: v.action, at: v.at, comment: v.comment }))
    };
  }
  function recompute(r, extra) {
    const d = r.data;
    const rep = finish(d.meta, d.member, { asOf: d.asOf, policy: cfg.policy, list: list(), note: noteOpts(extra) });
    d.outputs = { coded: rep.coded, triage: rep.triage, note: rep.note, summary: rep.summary, translation: rep.translation };
    return rep;
  }
  // count, never content: what a reviewer changed, by kind (the real-form accuracy measure of the pilot)
  function tally(meta, edits, extra) {
    const rows = meta.items.concat(meta.other), st = meta.reviewStats = meta.reviewStats || { confirmed: 0, corrected: { numeric: 0, polarity: 0, reading: 0 }, dropped: 0, codes: 0, translationsConfirmed: 0, translationsRewritten: 0 };
    for (const e of edits || []) {
      const r = rows[e.row]; if (!r) continue;
      if (e.action === 'confirm') st.confirmed++;
      else if (e.action === 'drop') st.dropped++;
      else if (e.action === 'set') st.corrected[QUAL.has(r.key) ? 'polarity' : R.RD_TEXT_KEYS.has(r.key) ? 'reading' : 'numeric']++;
    }
    for (const t of (extra && extra.translations) || []) { if (t.en == null) st.translationsConfirmed++; else st.translationsRewritten++; }
    return st;
  }
  function memberReports(m) {
    return store.reports({ member: m.id }).map(r => {
      const o = { id: r.id, status: ['queued', 'reading'].includes(r.status) ? 'reading' : ['released', 'rejected', 'failed'].includes(r.status) ? r.status : 'review', created_at: r.created_at };
      if (r.status === 'released') { const full = store.report(r.id, true); o.summary = full.data.outputs.summary; o.released_at = r.released_at; if (!store.hasEvent('note_viewed', m.id, r.id)) store.event('note_viewed', m.id, r.id); }
      return o;
    });
  }
  function surveyFor(m) {
    if (!consent.allowed(store, m.id, 'followup')) return null;
    const done = new Set(store.surveys(m.id).map(s => s.report));
    const r = store.reports({ member: m.id, status: ['released'] }).reverse().find(x => !done.has(x.id) && surveyDue(x));
    return r ? { report: r.id, released_at: r.released_at } : null;
  }

  /* ---------- public ---------- */
  route('GET', '/healthz', null, () => ({ ok: true, mode: cfg.mode, engine: require('../engine.js').VERSION, queued: store.jobs('queued').length, failed: store.reports({ status: ['failed'] }).length, outbox: store.notifications({ status: ['due'] }).length }));
  route('GET', '/privacy/', null, () => ({ $raw: Buffer.from(privacy.page(cfg)), type: 'text/html; charset=utf-8', cache: 'no-cache' }));
  // development only: the fictional sample reports, so the upload screen can be tried in a desktop browser
  if (cfg.mode !== 'production') route('GET', '/dev/sample/:name', null, ctx => {
    if (!/^((c10|c28|c37|c38)_p[12]\.jpg|report\.pdf)$/.test(ctx.params.name)) throw new HttpError(404, 'not_found');
    return { $raw: fs.readFileSync(path.join(ROOT, 'sample', ctx.params.name)), type: /pdf$/.test(ctx.params.name) ? 'application/pdf' : 'image/jpeg' };
  });

  /* ---------- member (QR link, then session) ---------- */
  route('GET', '/api/m/start', 'qr', ctx => {
    const base = { consent: consent.publicText(cfg.consentVersion), contact: cfg.contact || null, pilotOver: pilotOver() };
    if (qrKind(ctx).typ === 'cq') return Object.assign(base, { consented: false, center: true, profile: {}, reports: [] });
    const m = memberOf(ctx, 'qr'), c = store.consent(m.id), p = m.profile || {};
    const out = Object.assign(base, { consented: !!(c && consent.allowed(store, m.id, 'process')), profile: { birthYear: p.birthYear || null, sex: p.sex || null, resultDue: p.resultDue || null }, followup: !!(c && consent.allowed(store, m.id, 'followup')) });
    if (out.consented) { out.session = session(m.id); out.reports = memberReports(m); out.survey = surveyFor(m); }
    return out;
  });
  route('POST', '/api/m/consent', 'qr', ctx => {
    const t = qrKind(ctx), b = ctx.json || {}, answers = b.answers || {};
    if (pilotOver()) throw new HttpError(410, 'pilot_ended');
    const due = dueDate(b.resultDue);
    if (t.typ === 'cq') {
      // center QR: the member gives name and phone here; nothing is stored unless every required consent is given.
      // The printed code is public, so registrations per address are capped.
      if (limited(ctx.ip, 'register', 20, 3600000)) throw new HttpError(429, 'rate_limited');
      const idn = b.identity || {}, name = R.rdScrub(String(idn.name || '')).replace(/\s+/g, ' ').trim().slice(0, 60), phone = N.e164(idn.phone);
      if (!name) throw new HttpError(400, 'identity_required');
      if (!phone) throw new HttpError(400, 'phone_invalid');
      const missing = consent.text(cfg.consentVersion).items.filter(it => it.required && answers[it.id] !== true).map(it => it.id);
      if (missing.length) throw Object.assign(new HttpError(400, 'consent_required'), { missing });
      const id = store.createMember({ center: t.c, identity: { name, nameEn: nameEnOf(idn.nameEn) || null, phone }, profile: { country: 'KR', resultDue: due } });
      store.event('qr_issued', id, null, { center: t.c, via: 'center_qr' });
      consent.record(store, id, cfg.consentVersion, answers, 'web');
      store.audit({ id, role: 'member' }, 'consent.give', id, { version: cfg.consentVersion, via: 'center_qr' }, ctx.ip);
      LC.afterRegister(store, id, due);
      // a personal link to come back to the status page later (also sent in the welcome message)
      return { session: session(id), personal: qrToken(id, t.c) };
    }
    const m = memberOf(ctx, 'qr');
    consent.record(store, m.id, cfg.consentVersion, answers, 'web');
    store.audit({ id: m.id, role: 'member' }, 'consent.give', m.id, { version: cfg.consentVersion }, ctx.ip);
    if (due) { store.setProfile(m.id, Object.assign({}, m.profile, { resultDue: due })); LC.afterRegister(store, m.id, due); }
    return { session: session(m.id) };
  });
  route('POST', '/api/m/profile', 'ms', ctx => {
    const m = memberOf(ctx, 'ms'), b = ctx.json || {}, y = new Date(store.iso()).getUTCFullYear(), p = Object.assign({ country: 'KR' }, m.profile || {});
    const by = intIn(b.birthYear, 1910, y - 18);
    if (by == null || !['F', 'M'].includes(b.sex)) throw new HttpError(400, 'profile_invalid');
    Object.assign(p, { birthYear: by, sex: b.sex });
    if (b.resultDue !== undefined) { p.resultDue = dueDate(b.resultDue); if (p.resultDue) LC.afterRegister(store, m.id, p.resultDue); }
    store.setProfile(m.id, p);
    return { ok: true };
  });
  route('POST', '/api/m/uploads', 'ms', ctx => {
    const m = memberOf(ctx, 'ms');
    consent.assertAllowed(store, m.id, 'process');
    if (pilotOver()) throw new HttpError(410, 'pilot_ended');
    if (store.openUploads(m.id) >= LIMIT.openUploads) throw new HttpError(429, 'too_many_uploads');
    return { id: store.createUpload(m.id) };
  });
  route('PUT', '/api/m/uploads/:id/pages/:n/:strip', 'ms', ctx => {
    const m = memberOf(ctx, 'ms'), u = ownUpload(m, ctx.params.id);
    if (u.status !== 'open') throw new HttpError(409, 'upload_closed');
    const n = intIn(ctx.params.n, 1, LIMIT.pages), s = intIn(ctx.params.strip, 1, LIMIT.strips);
    if (n == null || s == null) throw new HttpError(400, 'page_number');
    const mime = IMG(ctx.raw);
    if (!mime) throw new HttpError(415, 'image_type');
    if (store.uploadBytes(u.id) + ctx.raw.length > LIMIT.uploadBytes) throw new HttpError(413, 'too_large');
    store.putPage(u.id, n, s, ctx.raw, mime);
    return { ok: true };
  }, { raw: LIMIT.page });
  route('POST', '/api/m/uploads/:id/submit', 'ms', ctx => {
    const m = memberOf(ctx, 'ms'), u = ownUpload(m, ctx.params.id);
    if (u.status !== 'open') throw new HttpError(409, 'upload_closed');
    consent.assertAllowed(store, m.id, 'process');
    const p = m.profile || {};
    if (!p.birthYear || !p.sex) throw new HttpError(400, 'profile_required');
    const pages = store.pages(u.id);
    if (!pages.length) throw new HttpError(400, 'no_pages');
    const text = {};
    for (const [k, v] of Object.entries((ctx.json && ctx.json.text) || {})) if (intIn(k, 1, LIMIT.pages) != null && typeof v === 'string') text[+k] = v.slice(0, 20000);
    if (pages.length > 200) throw new HttpError(413, 'too_large');
    store.submitUpload(u.id, [...new Set(pages.map(x => x.n))], Object.keys(text).length ? text : null);
    const rid = store.createReport(m.id, u.id);
    store.enqueue('read', rid);
    store.event('upload_submitted', m.id, rid, { pages: new Set(pages.map(x => x.n)).size, images: pages.length, pdf: Object.keys(text).length > 0, assisted: !!(ctx.json && ctx.json.assisted) });
    store.audit({ id: m.id, role: 'member' }, 'upload.submit', rid, null, ctx.ip);
    LC.afterUpload(store, m.id);
    return { report: rid };
  }, { json: LIMIT.submit });
  // "안심팀에 맡기기": the member could not finish on their own; the coordinator sees it and calls
  route('POST', '/api/m/help', 'ms', ctx => {
    const m = memberOf(ctx, 'ms'), reason = String((ctx.json && ctx.json.reason) || 'other');
    if (!['upload_failed', 'no_report', 'reading_failed', 'other'].includes(reason)) throw new HttpError(400, 'reason');
    if (limited(m.id, 'help', 5, 3600000)) throw new HttpError(429, 'rate_limited');
    store.event('help_requested', m.id, null, { reason });
    store.audit({ id: m.id, role: 'member' }, 'help.request', m.id, { reason }, ctx.ip);
    return { ok: true };
  });
  route('GET', '/api/m/reports', 'ms', ctx => memberReports(memberOf(ctx, 'ms')));
  // the member's own note, with their name on it, as a page to show, print or save
  route('GET', '/api/m/reports/:id/note', 'ms', ctx => {
    const m = memberOf(ctx, 'ms'), r = store.report(ctx.params.id, true);
    if (!r || r.member_id !== m.id || r.status !== 'released') throw new HttpError(404, 'report');
    const idn = store.identityFor(m.id, 'own_note'), note = r.data.outputs.note;
    if (!store.hasEvent('note_opened', m.id, r.id)) store.event('note_opened', m.id, r.id);
    store.audit({ id: m.id, role: 'member' }, 'note.own', r.id, null, ctx.ip);
    return { html: noteHtml(note, { name: displayName(idn) }), text: noteText(note, displayName(idn)) };
  });
  route('GET', '/api/m/survey', 'ms', ctx => ({ survey: surveyFor(memberOf(ctx, 'ms')), options: SURVEY }));
  route('POST', '/api/m/survey', 'ms', ctx => {
    const m = memberOf(ctx, 'ms'), b = ctx.json || {}, s = surveyFor(m);
    if (!s || b.report !== s.report) throw new HttpError(409, 'survey_not_due');
    const a = {};
    for (const [k, opts] of Object.entries(SURVEY)) { if (b[k] != null && !opts.includes(b[k])) throw new HttpError(400, 'survey_answer'); a[k] = b[k] == null ? null : b[k]; }
    if (!a.shown) throw new HttpError(400, 'survey_answer');
    if (b.visit && !/^\d{4}-\d{2}$/.test(b.visit)) throw new HttpError(400, 'survey_answer');
    a.visit = b.visit || null;
    a.comment = b.comment ? R.rdScrub(String(b.comment)).slice(0, 500) : null;
    store.addSurvey(m.id, s.report, a);
    store.event('survey_answered', m.id, s.report, { shown: a.shown, reaction: a.reaction, new_info: a.new_info, followup: a.followup, helpful: a.helpful });
    if (a.shown === 'yes') store.event('pcp_visit', m.id, s.report, { via: 'survey' }, a.visit ? `${a.visit}-15T12:00:00.000Z` : undefined);
    if (a.followup === 'done') store.event('followup_done', m.id, s.report, { via: 'survey' });
    if (a.followup === 'scheduled') store.event('followup_booked', m.id, s.report, { via: 'survey' });
    LC.afterSurvey(store, m.id, s.report);
    return { ok: true };
  });
  // a lost link: the member types their phone number; whoever registered with it gets a new link by message. The answer
  // is the same whether or not the number is known, so the page cannot be used to test numbers.
  route('POST', '/api/m/link', null, ctx => {
    if (limited(ctx.ip, 'link', 5, 3600000)) throw new HttpError(429, 'rate_limited');
    const phone = N.e164(ctx.json && ctx.json.phone);
    if (!phone) throw new HttpError(400, 'phone_invalid');
    for (const id of store.membersByPhone(phone)) { store.notify(id, 'link'); store.event('link_requested', id); }
    return { ok: true };
  });
  route('POST', '/api/m/withdraw', 'ms', ctx => {
    const m = memberOf(ctx, 'ms');
    consent.withdraw(store, m.id, { id: m.id, role: 'member' });
    return { ok: true };
  });

  /* ---------- staff sign-in ---------- */
  route('POST', '/api/staff/login', null, ctx => {
    if (limited(ctx.ip, 'login', 10)) throw new HttpError(429, 'rate_limited');
    const b = ctx.json || {};
    let s;
    try { s = store.staffLogin(b.token, b.otp, { requireTotp: cfg.staff.requireTotp }); }
    catch (e) { store.audit({ id: 'unknown', role: 'staff' }, 'staff.login_failed', null, { code: e.code }, ctx.ip); throw e; }
    const sess = store.createStaffSession(s.id, cfg.staff.sessionHours * 60);
    store.audit(s, 'staff.login', s.id, { totp: s.totp }, ctx.ip);
    return { session: sess.token, expires_at: sess.expires_at, staff: { id: s.id, name: s.name, role: s.role }, idleMin: cfg.staff.idleMin };
  });
  route('POST', '/api/staff/logout', ['admin', 'reviewer', 'coordinator', 'analyst'], ctx => { store.endStaffSession(ctx.bearer); store.audit(ctx.staff, 'staff.logout', ctx.staff.id, null, ctx.ip); return { ok: true }; });
  route('GET', '/api/staff/me', ['admin', 'reviewer', 'coordinator', 'analyst'], ctx => ctx.staff);

  /* ---------- coordinator ---------- */
  // members by pseudonymous id, with where each one is in the pilot (no identity, no health data)
  route('GET', '/api/staff/members', ['coordinator', 'admin'], () => {
    const ev = store.events(), by = new Map();
    for (const e of ev) { if (!e.member_id) continue; const x = by.get(e.member_id) || {}; x[e.type] = x[e.type] || e.at; if (e.type === 'help_requested') x.helpAt = e.at; if (e.type === 'upload_submitted') x.lastUpload = e.at; by.set(e.member_id, x); }
    return store.q("select id, center, status, created_at from members order by created_at desc").all().map(m => {
      const x = by.get(m.id) || {}, reps = store.reports({ member: m.id }), last = reps[reps.length - 1];
      return { id: m.id, center: m.center, status: m.status, created_at: m.created_at, report: last ? { id: last.id, status: last.status } : null,
        help: !!(x.helpAt && (!x.lastUpload || x.lastUpload < x.helpAt)), survey: !!x.survey_answered, pcp: !!x.pcp_visit, outbox: store.notifications({ member: m.id, status: ['due'] }).length };
    });
  });
  route('POST', '/api/staff/members', ['coordinator', 'admin'], ctx => {
    const b = ctx.json || {}, idn = b.identity || {}, prof = Object.assign({ country: 'KR' }, b.profile || {});
    if (cfg.mode === 'production' && prof.synthetic) throw new HttpError(400, 'synthetic_in_production');
    const phone = idn.phone ? N.e164(idn.phone) : null;
    if (idn.phone && !phone) throw new HttpError(400, 'phone_invalid');
    const id = store.createMember({ center: b.center || null, identity: { name: idn.name || null, nameEn: nameEnOf(idn.nameEn) || null, phone, birthDate: idn.birthDate || null }, profile: prof });
    const token = qrToken(id, b.center);
    store.event('qr_issued', id, null, { center: b.center || null });
    store.audit(ctx.staff, 'member.create', id, { center: b.center || null }, ctx.ip);
    return Object.assign({ member: id }, qrOut(token));
  });
  route('POST', '/api/staff/members/:id/qr', ['coordinator', 'admin'], ctx => {
    const m = store.member(ctx.params.id);
    if (!m || m.status !== 'active') throw new HttpError(404, 'member');
    store.audit(ctx.staff, 'member.qr', m.id, null, ctx.ip);
    return qrOut(qrToken(m.id, m.center));
  });
  route('POST', '/api/staff/center-qr', ['coordinator', 'admin'], ctx => {
    const center = String((ctx.json && ctx.json.center) || '').trim();
    if (!/^[a-z0-9_-]{2,40}$/i.test(center)) throw new HttpError(400, 'center');
    store.audit(ctx.staff, 'center.qr', center, null, ctx.ip);
    return qrOut(centerToken(center));
  });
  route('GET', '/api/staff/members/:id/identity', ['coordinator', 'admin'], ctx => {
    const idn = store.identity(ctx.params.id, ctx.staff);
    if (!idn) throw new HttpError(404, 'member');
    return Object.assign({}, idn, { phonePretty: N.pretty(idn.phone) });
  });
  route('POST', '/api/events', ['coordinator', 'admin'], ctx => {
    const b = ctx.json || {};
    if (!['note_delivered', 'pcp_booked', 'pcp_visit', 'followup_done'].includes(b.type)) throw new HttpError(400, 'event_type');
    const m = store.member(b.member);
    if (!m) throw new HttpError(404, 'member');
    const at = b.at && !isNaN(Date.parse(b.at)) ? new Date(b.at).toISOString() : undefined;
    store.event(b.type, m.id, b.report || null, { via: 'coordinator' }, at);
    store.audit(ctx.staff, 'event.' + b.type, m.id, null, ctx.ip);
    return { ok: true };
  });
  // the message outbox: what is due (manual channel) or failed three times (Twilio)
  route('GET', '/api/staff/outbox', ['coordinator', 'admin'], () => ({ channel: cfg.notify.channel, due: store.notifications({ status: ['due'] }), scheduled: store.notifications({ status: ['scheduled'] }).slice(0, 200) }));
  route('GET', '/api/staff/outbox/:id', ['coordinator', 'admin'], ctx => {
    const n = store.notification(ctx.params.id);
    if (!n || !['due', 'scheduled'].includes(n.status)) throw new HttpError(404, 'notification');
    if (!LC.stillWanted(store, n)) { store.setNotification(n.id, { status: 'cancelled' }); throw new HttpError(410, 'not_needed'); }
    return Object.assign({ id: n.id, kind: n.kind, member: n.member_id }, LC.compose(store, cfg, n, ctx.staff));
  });
  route('POST', '/api/staff/outbox/:id/:action', ['coordinator', 'admin'], ctx => {
    const n = store.notification(ctx.params.id);
    if (!n || !['due', 'scheduled'].includes(n.status)) throw new HttpError(404, 'notification');
    if (ctx.params.action === 'sent') { store.setNotification(n.id, { status: 'sent', sent_at: store.iso(), sent_by: ctx.staff.id }); store.event('message_sent', n.member_id, n.ref_id && n.ref_id.startsWith('R-') ? n.ref_id : null, { kind: n.kind, via: 'manual' }); }
    else if (ctx.params.action === 'cancel') store.setNotification(n.id, { status: 'cancelled' });
    else throw new HttpError(400, 'action');
    store.audit(ctx.staff, 'notify.' + ctx.params.action, n.id, { kind: n.kind }, ctx.ip);
    return { ok: true };
  });
  route('POST', '/api/staff/members/:id/link', ['coordinator', 'admin'], ctx => {
    const m = store.member(ctx.params.id);
    if (!m || m.status !== 'active') throw new HttpError(404, 'member');
    store.notify(m.id, 'link');
    store.audit(ctx.staff, 'notify.link', m.id, null, ctx.ip);
    return { ok: true };
  });
  route('GET', '/api/staff/surveys', ['coordinator', 'admin'], ctx => { store.audit(ctx.staff, 'survey.read', null, null, ctx.ip); return store.surveys(); });

  /* ---------- reviewer ---------- */
  const PRI = { urgent: 0, high: 1, routine: 2 };
  route('GET', '/api/review/queue', ['reviewer', 'admin'], () => store.reports({ status: ['review', 'failed', 'queued', 'reading'] })
    .map(r => ({ id: r.id, member: r.member_id, status: r.status, priority: r.priority, wouldAuto: !!r.would_auto, error: r.error, created_at: r.created_at, read_at: r.read_at }))
    .sort((a, b) => (a.status === 'review' ? 0 : 1) - (b.status === 'review' ? 0 : 1) || (PRI[a.priority] ?? 3) - (PRI[b.priority] ?? 3) || a.created_at.localeCompare(b.created_at)));
  route('GET', '/api/review/done', ['reviewer', 'admin'], () => store.reports({ status: ['released', 'rejected'] }).reverse().slice(0, 100)
    .map(r => ({ id: r.id, member: r.member_id, status: r.status, released_at: r.released_at, updated_at: r.updated_at })));
  route('GET', '/api/review/reports/:id', ['reviewer', 'admin'], ctx => {
    const r = ownReport(ctx.params.id);
    if (!r.data) throw new HttpError(409, 'not_read', { status: r.status, error: r.error });
    store.audit(ctx.staff, 'report.view', r.id, null, ctx.ip);
    if (r.status === 'review' && !store.hasEvent('review_opened', r.member_id, r.id)) store.event('review_opened', r.member_id, r.id);
    return detail(r);
  });
  route('GET', '/api/review/pages/:id', ['reviewer', 'admin'], ctx => {
    const buf = store.pageBytes(ctx.params.id);
    if (!buf) throw new HttpError(404, 'page');
    store.audit(ctx.staff, 'page.view', ctx.params.id, null, ctx.ip);
    return { $raw: buf, type: IMG(buf) || 'application/octet-stream' };
  });
  route('POST', '/api/review/reports/:id/edit', ['reviewer', 'admin'], ctx => {
    const r = ownReport(ctx.params.id), b = ctx.json || {};
    if (r.status !== 'review') throw new HttpError(409, 'not_in_review');
    // known: the strings the note uses, so a reviewer can write a translation the model never gave
    const extra = { translations: b.translations || [], ack: b.ack || [], known: (r.data.outputs && r.data.outputs.translation) || [] };
    tally(r.data.meta, b.edits, extra);
    applyEdits(r.data.meta, b.edits || [], b.assign || [], ctx.staff, store.iso(), extra);
    const rep = recompute(r);
    store.setReport(r.id, { data: r.data, version: r.version + 1, priority: rep.triage.priority });
    store.addReview(r.id, ctx.staff.id, 'edit', { edits: b.edits || [], assign: b.assign || [], translations: extra.translations, ack: extra.ack }, b.comment || null);
    store.audit(ctx.staff, 'report.edit', r.id, { edits: (b.edits || []).length, assign: (b.assign || []).length, translations: extra.translations.length, ack: extra.ack }, ctx.ip);
    return detail(store.report(r.id, true));
  });
  route('POST', '/api/review/reports/:id/sign', ['reviewer', 'admin'], ctx => {
    const r = ownReport(ctx.params.id), b = ctx.json || {};
    if (!['review', 'failed'].includes(r.status)) throw new HttpError(409, 'not_in_review');
    if (b.decision === 'release') {
      if (r.status !== 'review') throw new HttpError(409, 'not_read');
      recompute(r);
      const block = releaseBlockers(r.data.meta, r.data.outputs);
      if (block.length) throw new HttpError(409, 'not_ready', { blockers: block });
      recompute(r, { review: { signedBy: ctx.staff.name, date: store.iso().slice(0, 10) } });
      store.setReport(r.id, { data: r.data, status: 'released', released_at: store.iso(), version: r.version + 1 });
      const opened = store.events(['review_opened']).find(e => e.report_id === r.id);
      store.event('review_done', r.member_id, r.id, { decision: 'release', wouldAuto: !!r.would_auto, minutes: opened ? Math.round((Date.parse(store.iso()) - Date.parse(opened.at)) / 60000) : null, stats: r.data.meta.reviewStats || null });
      store.event('note_released', r.member_id, r.id, { by: 'reviewer' });
      LC.afterRelease(store, cfg, r.member_id, r.id);
      const proposals = assignedCodes(r.data.meta);
      if (proposals.length) store.audit(ctx.staff, 'lexicon.propose', r.id, { codes: proposals.length }, ctx.ip);
    } else if (b.decision === 'reject') {
      store.setReport(r.id, { status: 'rejected' });
      store.event('review_done', r.member_id, r.id, { decision: 'reject' });
    } else if (b.decision === 'reread') {
      if (r.upload_id && store.originalsErased(r.upload_id)) throw new HttpError(410, 'originals_erased');
      store.setReport(r.id, { status: 'queued', error: null });
      store.enqueue('read', r.id);
    } else throw new HttpError(400, 'decision');
    store.addReview(r.id, ctx.staff.id, b.decision, null, b.comment || null);
    store.audit(ctx.staff, 'report.' + b.decision, r.id, null, ctx.ip);
    return { ok: true, status: store.report(r.id).status };
  });
  // the note as the reviewer sees it (no name), or for the coordinator to hand over (?name=1 adds the member's name,
  // which is an audited identity read)
  route('GET', '/api/review/reports/:id/note', ['reviewer', 'coordinator', 'admin'], ctx => {
    const r = ownReport(ctx.params.id);
    if (!r.data) throw new HttpError(409, 'not_read');
    if (ctx.staff.role === 'coordinator' && r.status !== 'released') throw new HttpError(403, 'not_released');
    const name = ctx.query.name === '1' && ['coordinator', 'admin'].includes(ctx.staff.role) ? displayName(store.identity(r.member_id, ctx.staff)) : null;
    store.audit(ctx.staff, 'note.export', r.id, { format: ctx.query.format || 'html', name: !!name }, ctx.ip);
    const note = r.data.outputs.note;
    return ctx.query.format === 'txt' ? { $raw: Buffer.from(noteText(note, name)), type: 'text/plain; charset=utf-8' } : { $raw: Buffer.from(noteHtml(note, { name })), type: 'text/html; charset=utf-8' };
  });

  /* ---------- codes ---------- */
  route('GET', '/api/codes', ['reviewer', 'admin'], () => ({ codes: list().codes.filter(c => c.status !== 'retired'), lexicon: T.LEX.findings.concat(T.LEX.observations.map(o => Object.assign({ observation: true }, o))) }));
  route('POST', '/api/codes/decide', ['reviewer', 'admin'], ctx => {
    const b = ctx.json || {};
    if (!list().codes.some(c => c.system === b.system && c.code === b.code)) throw new HttpError(404, 'code');
    store.decideCode(b.system, b.code, b.status, ctx.staff.id, b.note);
    store.audit(ctx.staff, 'code.' + b.status, `${b.system}|${b.code}`, null, ctx.ip);
    return { ok: true };
  });

  /* ---------- metrics and audit ---------- */
  route('GET', '/api/metrics/funnel', ['analyst', 'coordinator', 'admin'], ctx => metrics.funnel(store.events(), { center: ctx.query.center, costs: store.reports({}).map(r => store.report(r.id).cost).filter(Boolean) }));
  route('GET', '/api/metrics/funnel.csv', ['analyst', 'admin'], ctx => { store.audit(ctx.staff, 'metrics.export', null, null, ctx.ip); return { $raw: Buffer.from(metrics.csv(store.events())), type: 'text/csv; charset=utf-8' }; });
  route('GET', '/api/admin/audit', ['admin'], () => ({ verify: store.verifyAudit(), recent: store.auditLog(100), staff: store.listStaff() }));

  /* ---------- dispatch ---------- */
  const HDR = {
    'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'X-Frame-Options': 'DENY',
    'Content-Security-Policy': "default-src 'self'; img-src 'self' blob: data:; script-src 'self'; style-src 'self' 'unsafe-inline'; worker-src 'self' blob:; connect-src 'self'; frame-src 'self' blob:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
    'Permissions-Policy': 'camera=(self), microphone=(), geolocation=()'
  };
  function send(res, status, body, type, extra) {
    const h = Object.assign({}, HDR, extra || {});
    if (/^https:/.test(cfg.publicUrl)) h['Strict-Transport-Security'] = 'max-age=31536000; includeSubDomains';
    res.writeHead(status, Object.assign(h, { 'Content-Type': type, 'Content-Length': body.length }));
    res.end(body);
  }
  function readBody(req, limit) {
    return new Promise((resolve, reject) => {
      const chunks = []; let n = 0;
      req.on('data', c => { n += c.length; if (n > limit) { reject(new HttpError(413, 'too_large')); req.destroy(); } else chunks.push(c); });
      req.on('end', () => resolve(Buffer.concat(chunks)));
      req.on('error', reject);
    });
  }

  return async function handle(req, res) {
    const ip = (cfg.trustProxy && String(req.headers['x-forwarded-for'] || '').split(',')[0].trim()) || req.socket.remoteAddress || '';
    let p = '';
    try {
      // a malformed request line must never escape the handler (it would end the process)
      let url;
      try { url = new URL(req.url, 'http://x'); } catch (e) { throw new HttpError(400, 'bad_url'); }
      p = url.pathname;
      if (req.method === 'GET' && (STATIC[p] || p === '/upload/reader_core.js')) {
        const body = p === '/upload/reader_core.js' ? Buffer.from(READER_JS()) : fs.readFileSync(STATIC[p]);
        return send(res, 200, body, MIME[path.extname(STATIC[p] || p)] || 'application/octet-stream', { 'Cache-Control': 'no-cache' });
      }
      if (p === '/' || p === '/upload' || p === '/review' || p === '/privacy') return send(res, 302, Buffer.alloc(0), 'text/plain', { Location: p === '/review' ? '/review/' : p === '/privacy' ? '/privacy/' : '/upload/' });
      const rt = routes.find(r => r.method === req.method && r.re.test(p));
      if (!rt) throw new HttpError(404, 'not_found');
      const ctx = { req, res, ip, params: rt.re.exec(p).groups || {}, query: Object.fromEntries(url.searchParams) };
      if (p.startsWith('/api/m/') && limited(ip, 'member', 240)) throw new HttpError(429, 'rate_limited');
      // member routes: the signed token is checked before the body is read (the center QR is public)
      if (rt.who === 'qr') { const t = K.verifyToken(store.ring, req.headers['x-ansim-token']); if (!['qr', 'cq'].includes(t.typ)) throw new HttpError(401, 'token_type'); }
      if (rt.who === 'ms') K.verifyToken(store.ring, (req.headers.authorization || '').replace(/^Bearer\s+/i, ''), 'ms');
      if (Array.isArray(rt.who)) {
        if (limited(ip, 'staffauth', 600)) throw new HttpError(429, 'rate_limited');
        ctx.bearer = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
        ctx.staff = store.staffBySession(ctx.bearer, cfg.staff.idleMin);
        if (!ctx.staff) throw new HttpError(limited(ip, 'stafffail', 20) ? 429 : 401, 'staff_session');
        if (!rt.who.includes(ctx.staff.role)) throw new HttpError(403, 'role');
      }
      const rawLimit = rt.opts.raw || null;
      if (['POST', 'PUT'].includes(req.method)) {
        const buf = await readBody(req, rawLimit || rt.opts.json || LIMIT.json);
        if (rawLimit) ctx.raw = buf;
        else if (buf.length) { try { ctx.json = JSON.parse(buf.toString()); } catch (e) { throw new HttpError(400, 'bad_json'); } }
      }
      const out = await rt.fn(ctx);
      if (out && out.$raw) return send(res, 200, out.$raw, out.type, { 'Cache-Control': out.cache || 'no-store' });
      return send(res, 200, Buffer.from(JSON.stringify(out == null ? { ok: true } : out)), 'application/json; charset=utf-8', { 'Cache-Control': 'no-store' });
    } catch (e) {
      const status = e.status || STATUS_OF[e.code] || 500;
      // codes only: an error message can carry text from a document
      const body = { error: status === 500 ? 'internal' : (e.code || 'error') };
      if (e.missing) body.missing = e.missing;
      if (e.extra) Object.assign(body, e.extra);
      if (status === 500 && cfg.log) cfg.log('error', p, e.code || e.name);
      return send(res, status, Buffer.from(JSON.stringify(body)), 'application/json; charset=utf-8', { 'Cache-Control': 'no-store' });
    }
  };
}

module.exports = { createApp, HttpError, LIMIT, SURVEY };
