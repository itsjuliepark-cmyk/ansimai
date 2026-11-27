/* One report, end to end, on the server:
   pages -> extract (LLM, reader prompt) -> normalize, scrub, cross-check -> second look (LLM) -> raw record
   -> engine (parseRecord, evaluate; internal only) -> codes (LOINC, ICD-10-CM) -> triage -> translation (LLM)
   -> note for the US physician and the member's Korean summary
   The LLM reads and translates. Codes, checks, triage, note and summary are deterministic and reuse the demo's code
   paths. finish() is the deterministic half on its own: it runs again after a reviewer edits values, assigns codes or
   confirms translations. */
'use strict';
const A = require('../engine.js');
const R = require('./reader_core.js');
const K = require('./crypto.js');
const T = require('./terminology.js');
const TR = require('./translate.js');
const G = require('./guidance.js');
const { codeReport } = require('./coding.js');
const { triageReport } = require('./triage.js');
const { buildNote, memberSummary, needs, translationState } = require('./note.js');

// whole pages into calls, as the demo's rdIntake does: at most maxCount images and RD_PAGES_PER_CALL pages per call,
// and text-layer pages never share a call with photographed ones
function batches(pages, maxCount) {
  const out = []; let cur = [];
  pages.forEach(pg => {
    const n = cur.reduce((x, q) => x + q.blobs.length, 0);
    if (cur.length && (n + pg.blobs.length > maxCount || cur.length >= R.RD_PAGES_PER_CALL || !!cur[0].textOK !== !!pg.textOK)) { out.push(cur); cur = []; }
    cur.push(pg);
  });
  if (cur.length) out.push(cur);
  return out;
}

// what produced a report, so any note can be traced to the exact prompts, rules, code tables and guidance list
const VERSIONS = (() => {
  const fs = require('fs'), path = require('path');
  return {
    engine: A.VERSION,
    prompt: K.sha256(R.rdPrompt.toString() + R.rdVerifyPrompt.toString() + TR.prompt.toString()).slice(0, 12),
    reader: K.sha256(fs.readFileSync(path.join(__dirname, '..', 'src', 'reader.js'), 'utf8').split('/* ---------- screens')[0]).slice(0, 12),
    lexicon: T.LEX.version + ':' + K.sha256(JSON.stringify(T.LEX)).slice(0, 8),
    codes: K.sha256(fs.readFileSync(T.LIST, 'utf8')).slice(0, 12),
    guidance: G.LIB.version + ':' + K.sha256(JSON.stringify(G.LIB)).slice(0, 8),
    note: K.sha256(fs.readFileSync(path.join(__dirname, 'note.js'), 'utf8')).slice(0, 12)
  };
})();

// report-level checks that need the member's answers: is this the member's own report, did every page get read
function memberChecks(meta, m) {
  const out = [];
  if ((meta.failed || []).length) out.push('pages');
  const sexOff = meta.sex && m.sex && meta.sex !== m.sex, yearOff = meta.birthYear && m.birthYear && Math.abs(meta.birthYear - m.birthYear) > 0;
  if (sexOff || yearOff) out.push('identity');
  return out;
}

/* the deterministic half: reading (meta) + member -> record, plan, codes, triage, translations, note, summary */
function finish(meta, member, opts) {
  opts = opts || {};
  const m = member || {}, asOf = opts.asOf;
  const raw = R.rdRaw(meta, asOf);
  const rec = A.parseRecord(raw);
  if (meta.origin === 'us') rec.origin = 'us_doc'; else if (meta.origin === 'other') rec.origin = 'home';
  const profile = { country: m.country, birthYear: m.birthYear, birthMonth: m.birthMonth, sex: m.sex, arrivalYear: m.arrivalYear, plan: m.plan, answers: m.answers || {}, claims: {}, record: rec };
  const result = A.evaluate(profile, { asOf });
  const coded = codeReport(meta, raw, rec, result, opts.list);
  const triage = triageReport(meta, coded, result, opts.policy);
  const rep = { member: { ref: m.ref || null }, meta, raw, record: rec, result, coded, triage };
  // every Korean string the note uses must have a translation a check passed (gated) or a reviewer confirmed (shadow)
  rep.translation = translationState(rep);
  const trOpen = rep.translation.filter(t => !t.en || (t.problems.length && !t.confirmed));
  // (server/eval40.js measures the reading gate alone and turns the translation check off with translationGate: false)
  const extra = memberChecks(meta, m).filter(c => !(meta.ack || []).includes(c)).concat(trOpen.length && opts.translationGate !== false ? ['translation'] : []);
  if (extra.length) {
    triage.report.push(...extra.filter(c => !triage.report.includes(c)));
    triage.wouldAuto = false;
    if (triage.mode === 'gated') triage.decision = 'md_review';
  }
  rep.note = buildNote(rep, opts.note);
  rep.summary = memberSummary(rep);
  return rep;
}

/* input  { id, dataClass: 'synthetic' | 'phi', pages: [{ n, images: [Buffer], text }],
            member: { ref, country, birthYear, birthMonth, sex, arrivalYear, plan, answers } }
   opts   { llm, asOf, verify (default true), translate (default true), policy, list, signal, note } */
async function readReport(input, opts) {
  const t0 = Date.now(), C = opts.llm, asOf = opts.asOf, m = input.member || {};
  if (!C) throw Object.assign(new Error('llm adapter required'), { code: 'unavailable' });
  if (!asOf) throw Object.assign(new Error('asOf required'), { code: 'as_of' });
  const pages = (input.pages || []).map(pg => ({ n: pg.n, blobs: pg.images || [], text: pg.text || '', textOK: R.rdTextOK(pg.text || '') })).filter(pg => pg.blobs.length);
  if (!pages.length) throw Object.assign(new Error('no pages'), { code: 'empty' });
  const intake = { pages, batches: batches(pages, C.maxCount || 6), textOnly: pages.every(pg => pg.textOK) };

  const ext = await R.rdExtract(C, intake, opts.signal);
  const meta = R.rdNormalize(ext.json, { birthYear: m.birthYear, sex: m.sex, asOf });
  meta.failed = ext.failed || [];
  if (!meta.items.length && !meta.other.length) throw Object.assign(new Error('nothing read'), { code: 'nothing_read' });
  if (opts.verify !== false) R.rdVerifyApply(meta, await R.rdVerify(C, intake, meta, opts.signal));

  let rep = finish(meta, m, opts);
  // translation: one call for every Korean string the note needs. A failed call leaves them pending for the reviewer
  // (the report still goes to review); it never fails the reading.
  const want = needs(rep);
  if (want.length && opts.translate !== false) {
    try {
      const got = await TR.translate(C, want, opts.signal);
      TR.store(meta, got, 'llm', new Date().toISOString());
      delete meta.trError;
    } catch (e) {
      if (opts.signal && opts.signal.aborted) throw e;
      meta.trError = String((e && (e.code || e.name)) || 'error').slice(0, 40);
    }
    rep = finish(meta, m, opts);
  }
  rep.id = input.id;
  // what happened, without content: no prompt, no answer text, no images
  rep.audit = { at: new Date().toISOString(), dataClass: input.dataClass, llm: C.name, model: C.model || null, versions: VERSIONS, calls: (C.log || []).slice(), parts: ext.parts, failedPages: meta.failed, ms: Date.now() - t0 };
  return rep;
}

module.exports = { readReport, finish, batches, memberChecks, VERSIONS };
