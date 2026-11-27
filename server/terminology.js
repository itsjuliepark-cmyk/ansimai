/* Terminology: which US codes the reader and engine can emit, offline checks on them, and the review list.
   Codes are never chosen by the LLM. The LLM only picks a reader key from the fixed vocabulary; LOINC comes from
   that key (src/reader.js RD_CANON/RD_REF) and ICD-10-CM from the engine's record parser and rules (engine.js).
   terminology/lexicon.v1.json adds what the engine leaves uncoded: reading phrases (gallstone, ASC-US, emphysema)
   and result labels (BMI). Each entry is a draft until the advisor approves it.
   terminology/codes.v1.json is the list a physician advisor approves code by code. The test fails when the code
   can emit a code that is not on that list, so a new code cannot reach a PCP note without entering the review. */
'use strict';
const fs = require('fs');
const path = require('path');
const A = require('../engine.js');
const R = require('./reader_core.js');

const LIST = path.join(__dirname, 'terminology', 'codes.v1.json');
const LEX = JSON.parse(fs.readFileSync(path.join(__dirname, 'terminology', 'lexicon.v1.json'), 'utf8'));
const LEX_F = LEX.findings.map(e => Object.assign({}, e, { re: new RegExp(e.match, 'i'), notRe: e.not ? new RegExp(e.not, 'i') : null }));
const LEX_O = LEX.observations.map(e => Object.assign({}, e, { re: new RegExp(e.match, 'i') }));
// a clause that denies what it names ("종괴나 미세석회화 없음", "16/18형 음성", "no polyp")
const NEG = /없음|없습니다|없고|음성|negative|not\s+(seen|detected|identified)|\bno\s/i;
const clauses = s => String(s || '').split(/[.,;\n。]+/).map(x => x.trim()).filter(Boolean);
// lexicon codes for one reading: clause by clause, skipping clauses that deny the finding
function lexFindings(key, text) {
  const out = [];
  for (const e of LEX_F) {
    if (!e.keys.includes(key)) continue;
    const hit = clauses(text).find(c => e.re.test(c) && !(e.notRe && e.notRe.test(c)) && !NEG.test(c.replace(e.re, '')));
    if (hit && !out.some(x => x.icd === e.icd)) out.push({ k: e.id, en: e.display, icd: e.icd, via: 'lexicon', map: e.status, clause: hit });
  }
  return out;
}
// LOINC for a result outside the reader vocabulary, by its printed label
function lexObservation(label) { const e = LEX_O.find(x => x.re.test(String(label || ''))); return e ? { loinc: e.loinc, en: e.display, map: e.status, id: e.id } : null; }

// LOINC "Mod 10" check digit (LOINC Users' Guide): Luhn over the base number, doubling from the rightmost digit
function loincValid(code) {
  const m = /^(\d{1,7})-(\d)$/.exec(String(code || ''));
  if (!m) return false;
  let sum = 0;
  [...m[1]].reverse().forEach((ch, i) => { let d = +ch; if (i % 2 === 0) { d *= 2; if (d > 9) d -= 9; } sum += d; });
  return (10 - (sum % 10)) % 10 === +m[2];
}
// ICD-10-CM shape: letter (not U), digit, alphanumeric, then up to four characters after the dot
const icdShape = code => /^[A-TV-Z][0-9][0-9A-Z](\.[0-9A-Z]{1,4})?$/.test(String(code || ''));

// optional existence check against the CMS ICD-10-CM code file (icd10cm-codes-YYYY.txt, "A000    Cholera due to...")
let ICD_SET = null;
function icdKnown(code) {
  if (ICD_SET === null) {
    const f = process.env.ICD10CM_FILE;
    ICD_SET = f && fs.existsSync(f) ? new Set(fs.readFileSync(f, 'utf8').split(/\r?\n/).map(l => l.slice(0, 7).trim()).filter(Boolean)) : false;
  }
  return ICD_SET ? ICD_SET.has(String(code).replace('.', '')) : null;   // null = not checked
}

/* ---------- what the system can emit ---------- */
// LOINC: one per reader key that has one
function loincInventory() {
  return R.RD_CANON.concat(R.RD_REF).filter(c => c.loinc).map(c => ({ system: 'LOINC', code: c.loinc, context: c.en, from: [`reader:${c.k}`] }))
    .concat(LEX_O.map(e => ({ system: 'LOINC', code: e.loinc, context: e.display, from: [`lexicon:${e.id}`] })));
}
// ICD-10-CM: collected by running the record parser and the rules over every synthetic record in the repo
// (40 eval cases, 12 demo members). Findings carry the code on the record line; plan items carry it on the item.
function icdInventory() {
  const { CASES, ASOF, truthRaw } = require('../evals/cases.js');
  const P = require('../personas.js');
  const seen = new Map();
  const note = (code, context, from) => {
    if (!code) return;
    const e = seen.get(code) || { system: 'ICD-10-CM', code, context, from: new Set() };
    if (!e.context) e.context = context;
    e.from.add(from); seen.set(code, e);
  };
  const profiles = CASES.map(c => ({ p: Object.assign({}, c.profile, { answers: c.truth, record: A.parseRecord(truthRaw(c)) }), asOf: ASOF }))
    .concat(P.PERSONAS.filter(p => p.rawRecord).map(p => ({ p: Object.assign({}, p, { record: A.parseRecord(p.rawRecord) }), asOf: '2026-11-23' })));
  for (const { p, asOf } of profiles) {
    (p.record ? p.record.lines : []).forEach(l => l.found.forEach(f => note(f.icd, f.en, `finding:${f.k}`)));
    A.evaluate(p, { asOf }).items.forEach(i => (i.icd || []).forEach(c => note(c, i.title.en, `item:${i.id}`)));
  }
  // branches the synthetic records never reach: every ICD-shaped literal on an engine.js line that mentions icd
  fs.readFileSync(path.join(__dirname, '..', 'engine.js'), 'utf8').split('\n').filter(l => /icd/i.test(l)).forEach(l =>
    (l.match(/'([A-TV-Z][0-9][0-9A-Z](?:\.[0-9A-Z]{1,4})?)'/g) || []).map(x => x.slice(1, -1)).filter(icdShape).forEach(c => note(c, '', 'engine.js')));
  LEX_F.forEach(e => note(e.icd, e.display, `lexicon:${e.id}`));
  return [...seen.values()].map(e => ({ system: e.system, code: e.code, context: e.context, from: [...e.from].sort() })).sort((a, b) => a.code.localeCompare(b.code));
}
function inventory() { return loincInventory().concat(icdInventory()); }

/* ---------- the review list ---------- */
function readList() { return fs.existsSync(LIST) ? JSON.parse(fs.readFileSync(LIST, 'utf8')) : { version: 'v1', codes: [] }; }
const keyOf = c => `${c.system}|${c.code}`;
// approval status of one code: approved, rejected or pending (pending also for a code missing from the list)
function statusOf(system, code, list) {
  const e = (list || readList()).codes.find(c => c.system === system && c.code === code);
  return e ? e.status : 'missing';
}
// add new codes as pending, keep every existing decision; never removes a reviewed entry. A pending code the system no
// longer emits becomes 'retired', so the advisor does not spend time approving it.
function merge(list, inv) {
  const have = new Map(list.codes.map(c => [keyOf(c), c])), emitted = new Set(inv.map(keyOf));
  for (const c of inv) {
    const k = keyOf(c), cur = have.get(k);
    if (cur) { cur.context = c.context || cur.context; cur.from = c.from; if (cur.status === 'retired') cur.status = 'pending'; continue; }
    // display = the official descriptor, filled in by the reviewer from the code set; context = where the code is used
    have.set(k, { system: c.system, code: c.code, display: '', context: c.context, from: c.from, status: 'pending', reviewer: null, reviewed_at: null, note: '' });
  }
  for (const [k, c] of have) if (!emitted.has(k) && c.status === 'pending') { c.status = 'retired'; c.from = []; c.note = (c.note ? c.note + ' ' : '') + 'No longer emitted.'; }
  return Object.assign({}, list, { codes: [...have.values()].sort((a, b) => a.system.localeCompare(b.system) || a.code.localeCompare(b.code)) });
}
function check(list) {
  const inv = inventory(), L = list || readList(), have = new Set(L.codes.map(keyOf));
  return {
    badLoinc: inv.filter(c => c.system === 'LOINC' && !loincValid(c.code)).map(c => c.code),
    badIcd: inv.filter(c => c.system === 'ICD-10-CM' && !icdShape(c.code)).map(c => c.code),
    unknownIcd: inv.filter(c => c.system === 'ICD-10-CM' && icdKnown(c.code) === false).map(c => c.code),
    notListed: inv.filter(c => !have.has(keyOf(c))).map(keyOf),
    counts: { loinc: inv.filter(c => c.system === 'LOINC').length, icd: inv.filter(c => c.system === 'ICD-10-CM').length, approved: L.codes.filter(c => c.status === 'approved').length, pending: L.codes.filter(c => c.status === 'pending').length, retired: L.codes.filter(c => c.status === 'retired').length }
  };
}

module.exports = { loincValid, icdShape, icdKnown, inventory, readList, statusOf, merge, check, lexFindings, lexObservation, LEX, LIST };

// node server/terminology.js          report
// node server/terminology.js --write  add newly emitted codes to the review list as pending
if (require.main === module) {
  if (process.argv.includes('--write')) {
    fs.mkdirSync(path.dirname(LIST), { recursive: true });
    const out = merge(readList(), inventory());
    fs.writeFileSync(LIST, JSON.stringify(out, null, 1) + '\n');
    console.log(`wrote ${path.relative(process.cwd(), LIST)}: ${out.codes.length} codes`);
  }
  const r = check();
  console.log(JSON.stringify(r, null, 1));
  process.exitCode = r.badLoinc.length || r.badIcd.length || r.unknownIcd.length || r.notListed.length ? 1 : 0;
}
