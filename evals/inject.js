/* Reading-error benchmark. A perfect reader answer is rebuilt for each of the 40 eval reports from the data the images
   were drawn from. Then one realistic reading mistake at a time is put into it (a misread digit, a dropped decimal point,
   a past column taken as this exam, a neighbouring row, a missing SI unit, a flipped 음성/양성, a misread grade, a wrong
   exam year, a flag on the wrong row). Each variant goes through the real normalizer and rules engine.
   Outcome per mistake: caught (the row is held or marked for the member's check, or corrected), silent but harmless,
   silent and the plan changes, silent and the plan breaks the frozen expectations.
   Run: node inject.js [--quiet] [--json out.json] */
'use strict';
const fs = require('fs'), path = require('path');
global.window = {};
const RSRC = fs.readFileSync(path.join(__dirname, '../src/reader.js'), 'utf8').split('/* ---------- screens')[0];
const R = new Function(RSRC + '; return { rdNormalize, rdRaw, RD_BY, RD_CONV, rdNum, rdCross: typeof rdCross === "function" ? rdCross : null };')();
const A = require('../engine.js'), E = require('./evalcore.js');
const D = JSON.parse(fs.readFileSync(path.join(__dirname, 'page/cases.json'), 'utf8'));
const RD = JSON.parse(fs.readFileSync(path.join(__dirname, 'render_data.json'), 'utf8'));
const QUIET = process.argv.includes('--quiet');

const F = { H: 'H', L: 'L', P: '양성' };
const fmt = v => typeof v === 'number' ? String(v) : String(v);
function perfect(rd) {
  const items = [], it = (key, label, value, o) => items.push(Object.assign({ key, label, value: fmt(value), value_ko: fmt(value), unit: '', ref: '', flag: '', date: '', past: [], page: 1, source: 'detail', confidence: 0.95 }, o || {}));
  const m = rd.meas;
  it('height', '신장', m.height, { unit: 'cm' }); it('weight', '체중', m.weight, { unit: 'kg' });
  const bmi = Math.round(m.weight / (m.height / 100) ** 2 * 10) / 10;
  it('other', '체질량지수 (BMI)', bmi, { unit: 'kg/m²', ref: '18.5~22.9', flag: bmi > 22.9 ? 'H' : bmi < 18.5 ? 'L' : '' });
  if (m.waist) it('waist', '허리둘레', m.waist, { unit: 'cm', ref: '남 <90, 여 <85' });
  if (m.bp) it('bp', '혈압 (수축기/이완기)', m.bp, { unit: 'mmHg', ref: '<120/80' });
  for (const grp of ['lab', 'tm', 'sero']) for (const r of rd[grp] || []) {
    const key = R.RD_BY[r.k] ? r.k : 'other', cur = r.vals[0], past = [];
    (rd.prior || []).forEach((d, i) => { const v = r.vals[i + 1]; if (v !== undefined && v !== '' && v !== '-' && v !== null) past.push({ date: d, value: fmt(v) }); });
    if (cur === '' || cur === '-' || cur == null) { past.forEach(p => it(key, r.label, p.value, { unit: r.unit, ref: r.ref, date: p.date })); continue; }
    it(key, r.label, cur, { unit: r.unit, ref: r.ref, flag: F[r.flags[0]] || '', past, page: grp === 'lab' ? 1 : 2 });
  }
  for (const t of rd.text || []) it(R.RD_BY[t.k] ? t.k : 'other', t.label, t.text, { page: 2 });
  for (const t of rd.past || []) it(R.RD_BY[t.k] ? t.k : 'other', t.label, t.text, { page: 2, date: t.date });
  return { center: '가온의료재단 강북검진센터', exam_type: rd.kind, exam_date: rd.date, result_date: rd.date, marks_abnormal: true, origin: 'kr', summary: (rd.summary || []).join(' '), items, unreadable: [] };
}

const ORDER = ['urgent', 'now', 'next'];
function run(c, json) {
  const ctx = { birthYear: c.profile.birthYear, sex: c.profile.sex, asOf: D.asOf };
  const meta = R.rdNormalize(json, ctx), raw = R.rdRaw(meta, c.date), rec = A.parseRecord(raw);
  const r = E.runCase(A, c, rec, D.asOf);
  const flagged = new Set(meta.items.concat(meta.other).filter(x => x.check.length).map(x => x.key + '|' + x.label));
  const must = Object.entries(r.plan).filter(([, t]) => ORDER.includes(t)).map(([id, t]) => id + ':' + t).sort().join(',');
  return { meta, rec, r, bad: r.readErr.length + r.planErr.length + r.intErr.length, flagged, must, xflags: meta.items.concat(meta.other).filter(x => x.check.some(k => !['conf'].includes(k))) };
}

// ---- mistakes ----
const CONF = { 0: '8', 1: '7', 2: '7', 3: '8', 4: '9', 5: '6', 6: '5', 7: '1', 8: '3', 9: '4' };
const swapDigit = (s, pos) => { const ds = [...s].map((ch, i) => [ch, i]).filter(([ch]) => /\d/.test(ch)); if (!ds.length) return null; const [ch, i] = pos === 'first' ? ds[0] : ds[ds.length - 1]; const t = s.slice(0, i) + CONF[ch] + s.slice(i + 1); return t === s ? null : t; };
const SI = { fpg: [v => v / 18.016, 1], tc: [v => v / 38.67, 2], hdl: [v => v / 38.67, 2], ldl: [v => v / 38.67, 2], tg: [v => v / 88.57, 2], cr: [v => v * 88.4, 0], hb: [v => v * 10, 0] };
const GRADE = [/BI-RADS\s*(\d)([ABC]?)/, /\bC(\d)\b/, /Lung-RADS\s*(\d)([ABX]?)/, /K-TIRADS\s*(\d)/];
const NUMKEYS = new Set(['height', 'weight', 'waist', 'fpg', 'a1c', 'tc', 'hdl', 'ldl', 'tg', 'ast', 'alt', 'ggt', 'plt', 'hb', 'cr', 'egfr', 'afp', 'cea', 'psa', 'ca199', 'tsh', 'uric', 'wbc', 'ferritin', 'mcv']);
const QUAL = new Set(['hbsag', 'antihbs', 'antihbc', 'hcv', 'hbeag', 'hp_igg', 'uprot', 'fit']);
function variants(json) {
  const out = [], cl = () => JSON.parse(JSON.stringify(json)), cur = json.items.map((x, i) => [x, i]).filter(([x]) => !x.date);
  const add = (type, i, fn) => { const j = cl(), x = j.items[i]; if (fn(x, j) === false) return; out.push({ type, key: json.items[i].key, label: json.items[i].label, json: j }); };
  for (const [x, i] of cur) {
    if (NUMKEYS.has(x.key)) {
      add('digit_first', i, y => { const t = swapDigit(y.value, 'first'); if (!t) return false; y.value = y.value_ko = t; });
      add('digit_last', i, y => { const t = swapDigit(y.value, 'last'); if (!t) return false; y.value = y.value_ko = t; });
      add('decimal', i, y => { if (y.value.includes('.')) y.value = y.value.replace('.', ''); else if (/^\d{2,}$/.test(y.value)) y.value = y.value.slice(0, -1) + '.' + y.value.slice(-1); else return false; y.value_ko = y.value; });
      if (x.past.length) add('past_column', i, y => { y.value = y.value_ko = y.past[0].value; });
      if (SI[x.key]) add('si_no_unit', i, y => { const n = +y.value; const [f, d] = SI[y.key]; y.value = y.value_ko = String(Math.round(f(n) * 10 ** d) / 10 ** d); y.unit = ''; });
      const nb = cur.find(([z, k]) => k === i + 1 && NUMKEYS.has(z.key));
      if (nb) add('row_shift', i, y => { y.value = y.value_ko = nb[0].value; });
    }
    if (x.key === 'bp') add('digit_first', i, y => { const t = swapDigit(y.value, 'first'); if (!t) return false; y.value = y.value_ko = t; });
    if (QUAL.has(x.key) && /음성|양성/.test(x.value)) add('flip', i, y => { y.value = y.value_ko = y.value.includes('음성') ? y.value.replace('음성', '양성') : y.value.replace('양성', '음성'); });
    for (const g of GRADE) {
      const m = x.value.match(g); if (!m) continue;
      add('grade_down', i, y => { if (+m[1] <= 1) return false; y.value = y.value_ko = y.value.replace(m[0], m[0].replace(m[1] + (m[2] || ''), String(+m[1] - 1))); });
      add('grade_up', i, y => { if (+m[1] >= 5) return false; y.value = y.value_ko = y.value.replace(m[0], m[0].replace(m[1] + (m[2] || ''), String(+m[1] + 1))); });
    }
  }
  out.push({ type: 'exam_year', key: 'date', label: 'exam_date', json: (() => { const j = cl(); j.exam_date = String(+j.exam_date.slice(0, 4) - 1) + j.exam_date.slice(4); return j; })() });
  // a flag drawn on the next row (a tilted photo): no value is wrong, so a good checker stays quiet on the values
  const fl = cur.filter(([z]) => z.flag && NUMKEYS.has(z.key));
  if (fl.length) out.push({ type: 'flag_shift', key: fl[0][0].key, label: fl[0][0].label, benign: true, json: (() => { const j = cl(), [, i] = fl[0], nx = j.items[i + 1]; if (nx && NUMKEYS.has(nx.key) && !nx.flag) { nx.flag = j.items[i].flag; j.items[i].flag = ''; } return j; })() });
  return out;
}

// perfect() and variants() are also used by server/eval40.js (the server pipeline over the same 40 reports)
module.exports = { perfect, variants };
if (require.main === module) main();
function main() {
const tally = {}, byType = {}, worst = [];
let falseAlarmCases = 0, base = 0;
for (const c of D.cases) {
  const rd = RD.find(x => x.id === c.id), pj = perfect(rd), P = run(c, pj);
  if (P.bad) { console.log('BASELINE FAIL', c.id, P.r.readErr, P.r.planErr, P.r.intErr, P.r.askErr); continue; }
  base++;
  if (P.xflags.length) { falseAlarmCases++; if (!QUIET) console.log('false alarm on perfect read', c.id, P.xflags.map(x => x.key + '(' + x.check.join(',') + ')').join(' ')); }
  for (const v of variants(pj)) {
    const V = run(c, v.json);
    const hit = v.key === 'date' ? V.meta.dateCheck : [...V.flagged].some(k => k.startsWith(v.key + '|')) || (V.meta.xpanel || []).includes(v.key);
    const same = JSON.stringify(E.compareRec(P.rec, V.rec).wrong) === '[]';
    let out;
    if (v.benign) out = V.xflags.length > P.xflags.length ? 'noise' : 'quiet';
    else if (hit) out = 'caught';
    else if (same && V.must === P.must) out = 'no_effect';
    else if (V.bad) out = 'harmful';
    else if (V.must !== P.must) out = 'plan_changed';
    else out = 'harmless';
    tally[out] = (tally[out] || 0) + 1;
    (byType[v.type] = byType[v.type] || {})[out] = (byType[v.type][out] || 0) + 1;
    if (out === 'harmful' || out === 'plan_changed') worst.push(`${c.id} ${v.type} ${v.key}: ${(V.r.planErr.concat(V.r.intErr).slice(0, 2).join('; ') || V.must)}`);
  }
}
const real = Object.entries(tally).filter(([k]) => !['noise', 'quiet'].includes(k)).reduce((a, [, n]) => a + n, 0);
const pct = n => (100 * n / real).toFixed(1) + '%';
console.log(`${base}/40 perfect reads pass; perfect reads with a false alarm: ${falseAlarmCases}`);
console.log(`${real} single mistakes: caught ${tally.caught || 0} (${pct(tally.caught || 0)}), no effect ${tally.no_effect || 0}, silent harmless ${tally.harmless || 0}, silent plan change ${tally.plan_changed || 0} (${pct(tally.plan_changed || 0)}), silent harmful ${tally.harmful || 0} (${pct(tally.harmful || 0)})`);
console.log(`flag on the wrong row: ${tally.quiet || 0} quiet, ${tally.noise || 0} raised a check`);
for (const [t, o] of Object.entries(byType)) console.log('  ', t.padEnd(12), JSON.stringify(o));
if (!QUIET) worst.slice(0, 400).forEach(w => console.log('   !', w));
const jo = process.argv.indexOf('--json'); if (jo > 0) fs.writeFileSync(process.argv[jo + 1], JSON.stringify({ tally, byType, worst, falseAlarmCases }, null, 1));
}
