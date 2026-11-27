const A = require('../engine.js'), Co = require('../cohort.js');
const t0 = Date.now();
const ms = Co.generate(A, 4000, 7);
const t1 = Date.now();
let errs = 0, items = 0; const ids = {}, diffs = {}, tiers = {};
const res = ms.map(m => { const r = A.evaluate(m); for (const t of r.trace) if (/error/.test(t.note)) { errs++; if (errs < 6) console.log('ERR', m.id, t.rule, t.note); } for (const i of r.items) { items++; ids[i.id] = (ids[i.id] || 0) + 1; diffs[i.diff] = (diffs[i.diff] || 0) + 1; tiers[i.tier] = (tiers[i.tier] || 0) + 1; } return r; });
const t2 = Date.now();
console.log(`gen ${t1 - t0}ms, eval ${t2 - t1}ms for ${ms.length} (${((t2 - t1) / ms.length).toFixed(2)} ms each), errors ${errs}, items ${items}`);
console.log('tiers', tiers); console.log('diffs', diffs);
console.log(Object.entries(ids).sort((a, b) => b[1] - a[1]).map(([k, v]) => k + ':' + v).join('  '));
const withGap = res.filter(r => r.summary.gaps > 0).length;
console.log('members with >=1 gap', withGap, (withGap / ms.length * 100).toFixed(1) + '%');
console.log('countries', Co.MIX.map(([c]) => c + ':' + ms.filter(m => m.country === c).length).join(' '));
// partial profiles mid-questionnaire must not throw
const partial = [{ country: 'KR' }, { country: 'KR', birthYear: 1958 }, { country: 'VN', birthYear: 1960, sex: 'M' }, { country: 'OTHER', birthYear: 1990, sex: 'F', answers: {} }];
for (const p of partial) { const r = A.evaluate(p); const e = r.trace.filter(t => /error/.test(t.note)); console.log('partial', JSON.stringify(p), 'items', r.items.length, 'errors', e.map(x => x.rule + ':' + x.note).join(';')); }
