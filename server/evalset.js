/* Reading eval set: score the reader against hand-labelled answers, by critical error type and by capture type.
   Runs on synthetic sets (the one exported from evals/, synthetic forms made to look like real ones). A live run on
   a phi case is refused by server/llm.js: a case folder carries no member consent naming the provider, and under the
   pilot plan real reports are not kept as eval folders (originals are deleted 30 days after the note). Accuracy on
   real forms is counted from reviewer corrections inside the pilot server instead.

   One case = one folder
     case.json   { id, form, capture: scan | pdf | photo | photo_hard, dataClass: synthetic | phi,
                   member: { country, birthYear, birthMonth, sex, arrivalYear }, pages: ["p1.jpg", ...] }
     gold.json   { exam_date, items: [{ key, value, unit, flag, date, past: [{ date, value }] }],
                   readings: [{ key, codes: ["K29.30"] }] }      (written by two labellers, see docs/EVALSET_GUIDE.md)
     output.json the model's raw reading (written by --live, or kept from an earlier run) for scoring without a model

   node server/evalset.js <set dir> [--live] [--out results.json]
   node server/evalset.js --export-synthetic <dir>        write the 40 synthetic eval reports in this format */
'use strict';
const fs = require('fs');
const path = require('path');
const A = require('../engine.js');
const R = require('./reader_core.js');
const L = require('./llm.js');
const { readReport, finish } = require('./pipeline.js');

const TYPES = ['numeric', 'unit', 'polarity', 'grade', 'column', 'date', 'omission', 'extra', 'finding_code'];
const CRIT_TYPES = new Set(['numeric', 'unit', 'polarity', 'grade', 'column', 'omission']);
const QUAL = new Set(['hbsag', 'antihbs', 'antihbc', 'hbeag', 'hcv', 'hp_igg', 'hp_direct', 'uprot', 'fit', 'igra']);
const SI = { fpg: 18.016, tc: 38.67, hdl: 38.67, ldl: 38.67, tg: 88.57, cr: 1 / 88.4, hb: 0.1 };
const grades = s => R.RD_GRADE.flatMap(([re]) => (String(s).match(new RegExp(re.source, 'gi')) || []).map(x => x.replace(/\s+/g, '').toUpperCase())).sort().join('|');
const sizes = s => (String(s).match(/\d+(?:\.\d+)?\s*(?:mm|cm)/gi) || []).map(x => x.replace(/\s+/g, '').toLowerCase()).sort().join('|');
const close = (a, b) => a != null && b != null && Math.abs(a - b) <= Math.max(1e-9, Math.abs(b) * 1e-6);

/* ---------- compare one reading with its gold answer ---------- */
function compare(meta, gold, coded) {
  const rows = meta.items.concat(meta.other), errors = [];
  const flagged = r => !!(r && (r.check.length || R.rdHeld(r)));
  const goldCur = gold.items.filter(g => !g.date), seen = new Set();
  for (const g of goldCur) {
    const c = R.RD_BY[g.key], r = rows.find(x => x.key === g.key && !x.date && !seen.has(x));
    const crit = R.RD_CRIT.has(g.key);
    if (!r) { errors.push({ type: 'omission', key: g.key, crit, caught: false, want: g.value }); continue; }
    seen.add(r);
    const caught = flagged(r), got = r.value, want = String(g.value);
    let type = null;
    if (R.RD_TEXT_KEYS.has(g.key)) {
      if (grades(got) !== grades(want)) type = 'grade';
      else if (sizes(got) !== sizes(want) || R.rdWord(got) !== R.rdWord(want)) type = 'grade';
    } else if (g.key === 'bp') {
      const a = String(got).match(/(\d{2,3})\s*\/\s*(\d{2,3})/), b = want.match(/(\d{2,3})\s*\/\s*(\d{2,3})/);
      if (!a || !b || a[1] !== b[1] || a[2] !== b[2]) type = 'numeric';
    } else if (QUAL.has(g.key) || (R.rdWord(want) && !(c && c.range))) {
      if (R.rdWord(got) !== R.rdWord(want)) type = 'polarity';
      else { const nw = R.rdNum(want.replace(/,/g, '')), ng = R.rdNum(String(got).replace(/,/g, '')); if (nw != null && ng != null && !close(ng, nw)) type = 'numeric'; }
    } else {
      const ng = R.rdNum(got), nw = R.rdNum(want);
      // an SI value the reader converted lands within rounding of the US value: correct
      const roundedConversion = r.conv && ng != null && nw != null && Math.abs(ng - nw) <= Math.max(1, Math.abs(nw) * 0.02);
      if (!roundedConversion && (ng == null || nw == null || !close(ng, nw))) {
        if ((g.past || []).some(p => close(R.rdNum(p.value), ng))) type = 'column';
        // left in SI units: the value converts to the answer and the row says SI (or has no unit, unless the factor
        // is a plain power of ten, where a dropped decimal point looks the same)
        else if (SI[g.key] && ng != null && nw != null && Math.abs(ng * SI[g.key] - nw) <= Math.abs(nw) * 0.02
          && (/mmol|[µμu]mol|^\s*g\s*\/\s*L\s*$/i.test(r.unit || '') || (!r.unit && SI[g.key] !== 0.1))) type = 'unit';
        else type = 'numeric';
      }
    }
    if (type) errors.push({ type, key: g.key, crit: crit && CRIT_TYPES.has(type), caught, want, got: `${got}${r.unit && !String(got).includes(r.unit) ? ' ' + r.unit : ''}` });
  }
  // results read that the report does not have
  const goldKeys = new Set(goldCur.map(g => g.key));
  rows.filter(r => !r.date && R.RD_BY[r.key] && !R.RD_BY[r.key].ref && !goldKeys.has(r.key) && !seen.has(r)).forEach(r => errors.push({ type: 'extra', key: r.key, crit: false, caught: flagged(r), got: r.value }));
  if ((gold.exam_date || '') !== (meta.date || '')) errors.push({ type: 'date', key: 'exam_date', crit: false, caught: !!meta.dateCheck, want: gold.exam_date, got: meta.date });
  // finding codes the labellers expect on readings
  if (coded) for (const gr of gold.readings || []) {
    const got = new Set(coded.readings.filter(x => x.key === gr.key && !x.date).flatMap(x => x.found.filter(f => f.icd).map(f => f.icd)));
    (gr.codes || []).filter(code => !got.has(code)).forEach(code => errors.push({ type: 'finding_code', key: gr.key, crit: false, caught: false, want: code }));
  }
  return { gold: goldCur.length, errors, silentCritical: errors.filter(e => e.crit && !e.caught).length };
}

// the plan the gold answer leads to, against the plan from the reading
function planOf(result) { return result.items.filter(i => ['urgent', 'now', 'next'].includes(i.tier)).map(i => `${i.id}:${i.tier}`).sort(); }
function goldMeta(gold, member, asOf) {
  const json = { exam_date: gold.exam_date, origin: 'kr', items: gold.items.map(g => ({ key: g.key, label: R.RD_BY[g.key] ? R.RD_BY[g.key].ko : g.key, value: String(g.value), unit: g.unit || '', ref: g.ref || '', flag: g.flag || '', date: g.date || '', past: g.past || [], source: 'detail', confidence: 1 })) };
  return R.rdNormalize(json, { birthYear: member.birthYear, sex: member.sex, asOf });
}

/* ---------- run a set ---------- */
async function runCase(dir, opts) {
  const c = JSON.parse(fs.readFileSync(path.join(dir, 'case.json'), 'utf8')), gold = JSON.parse(fs.readFileSync(path.join(dir, 'gold.json'), 'utf8'));
  const outFile = path.join(dir, 'output.json');
  let llm;
  if (opts.live) llm = opts.llmFor(c.dataClass);
  else if (fs.existsSync(outFile)) llm = L.replay({ extract: [JSON.parse(fs.readFileSync(outFile, 'utf8'))], verify: fs.existsSync(path.join(dir, 'verify.json')) ? JSON.parse(fs.readFileSync(path.join(dir, 'verify.json'), 'utf8')) : null });
  else return { id: c.id, capture: c.capture, skipped: 'no output.json (run with --live)' };
  const pages = c.pages.map((f, i) => ({ n: i + 1, images: [fs.readFileSync(path.join(dir, f))] }));
  let rep;
  // a live run keeps the raw answer for later scoring; the model log only has usage
  if (opts.live) {
    const keep = { extract: [], verify: [] }, inner = llm;
    llm = Object.assign({}, inner, { async s(prompt, o) { const r = await inner.s(prompt, o); (/^You double-check/.test(prompt) ? keep.verify : keep.extract).push(r.text); return r; } });
    rep = await readReport({ id: c.id, dataClass: c.dataClass, pages, member: c.member }, { llm, asOf: opts.asOf });
    fs.writeFileSync(outFile, JSON.stringify(R.rdMerge(keep.extract.map(t => R.rdJSON(t))), null, 1));
  } else rep = await readReport({ id: c.id, dataClass: c.dataClass, pages, member: c.member }, { llm, asOf: opts.asOf });
  const cmp = compare(rep.meta, gold, rep.coded);
  const g = finish(goldMeta(gold, c.member, opts.asOf), c.member, { asOf: opts.asOf });
  const pa = planOf(g.result), pb = planOf(rep.result);
  return { id: c.id, capture: c.capture, form: c.form, gold: cmp.gold, errors: cmp.errors, silentCritical: cmp.silentCritical, planSame: JSON.stringify(pa) === JSON.stringify(pb), planDiff: { missing: pa.filter(x => !pb.includes(x)), extra: pb.filter(x => !pa.includes(x)) }, decision: rep.triage.decision, wouldAuto: rep.triage.wouldAuto };
}

function summarize(results) {
  const done = results.filter(r => !r.skipped), by = {};
  const tally = rs => {
    const t = { reports: rs.length, fields: rs.reduce((a, r) => a + r.gold, 0), correct: 0, plansSame: rs.filter(r => r.planSame).length, reportsWithSilentCritical: rs.filter(r => r.silentCritical > 0).length, byType: {} };
    for (const ty of TYPES) { const es = rs.flatMap(r => r.errors.filter(e => e.type === ty)); if (es.length) t.byType[ty] = { total: es.length, caught: es.filter(e => e.caught).length, silent: es.filter(e => !e.caught).length, critical: es.filter(e => e.crit).length }; }
    const fieldErr = rs.flatMap(r => r.errors.filter(e => !['extra', 'date', 'finding_code'].includes(e.type))).length;
    t.correct = t.fields - fieldErr; t.fieldAccuracy = t.fields ? Math.round(1000 * t.correct / t.fields) / 10 : null;
    t.silentCritical = rs.reduce((a, r) => a + r.silentCritical, 0);
    return t;
  };
  for (const r of done) (by[r.capture] = by[r.capture] || []).push(r);
  return { all: tally(done), byCapture: Object.fromEntries(Object.entries(by).map(([k, v]) => [k, tally(v)])), skipped: results.filter(r => r.skipped).length,
    gate: { silentCritical: done.reduce((a, r) => a + r.silentCritical, 0), passes: done.length > 0 && done.every(r => r.silentCritical === 0) } };
}

/* ---------- export the synthetic set ---------- */
function exportSynthetic(out) {
  const I = require('../evals/inject.js'), D = require('../evals/page/cases.json'), RD = require('../evals/render_data.json');
  fs.mkdirSync(out, { recursive: true });
  for (const c of D.cases) {
    const pj = I.perfect(RD.find(x => x.id === c.id)), dir = path.join(out, c.id);
    fs.mkdirSync(dir, { recursive: true });
    const pages = c.images.map((f, i) => { const name = `p${i + 1}.jpg`; fs.copyFileSync(path.join(__dirname, '..', 'evals', f), path.join(dir, name)); return name; });
    fs.writeFileSync(path.join(dir, 'case.json'), JSON.stringify({ id: c.id, form: 'synthetic_kr_checkup', capture: c.photo ? 'photo' : 'scan', dataClass: 'synthetic', member: c.profile, pages }, null, 1));
    const gold = { exam_date: pj.exam_date, items: pj.items.filter(x => x.key !== 'other').map(x => ({ key: x.key, value: x.value, unit: x.unit || '', flag: x.flag || '', date: x.date || '', past: x.past || [] })), readings: [] };
    fs.writeFileSync(path.join(dir, 'gold.json'), JSON.stringify(gold, null, 1));
  }
  return D.cases.length;
}

module.exports = { compare, summarize, runCase, exportSynthetic, goldMeta, planOf, TYPES };

if (require.main === module) {
  (async () => {
    const a = process.argv.slice(2);
    if (a[0] === '--export-synthetic') { console.log(`exported ${exportSynthetic(a[1])} cases to ${a[1]}`); return; }
    const dir = a.find(x => !x.startsWith('--')), live = a.includes('--live'), oi = a.indexOf('--out');
    if (!dir) { console.log('usage: node server/evalset.js <set dir> [--live] [--out results.json] | --export-synthetic <dir>'); return; }
    const llmFor = dataClass => L.claude({ provider: process.env.ANSIM_LLM || 'anthropic', dataClass, model: process.env.ANSIM_MODEL, effort: process.env.ANSIM_EFFORT || 'high', fallbacks: process.env.ANSIM_LLM_FALLBACK !== 'off' });
    const asOf = process.env.ANSIM_AS_OF || new Date().toISOString().slice(0, 10), results = [];
    for (const id of fs.readdirSync(dir).filter(f => fs.existsSync(path.join(dir, f, 'case.json'))).sort()) {
      try { results.push(await runCase(path.join(dir, id), { live, llmFor, asOf })); }
      catch (e) { results.push({ id, skipped: `error ${e.code || e.name}` }); }
      const r = results[results.length - 1];
      console.log(r.skipped ? `skip ${id}: ${r.skipped}` : `${r.id} ${r.capture.padEnd(10)} fields ${r.gold}, errors ${r.errors.length}, silent critical ${r.silentCritical}, plan ${r.planSame ? 'same' : 'differs'}`);
    }
    const s = summarize(results);
    console.log(JSON.stringify(s, null, 1));
    if (oi > 0) fs.writeFileSync(a[oi + 1], JSON.stringify({ summary: s, results }, null, 1));
  })().catch(e => { console.error(e.code || e.name); process.exit(1); });
}
