const A = require('../engine.js'), Co = require('../cohort.js');
const ms = Co.generate(A, 400, 11);
const sig = x => x.items.filter(i => ['urgent', 'now', 'next'].includes(i.tier)).map(i => i.id + ':' + i.tier).sort().join(' ');
const ansOf = (m, q) => {
  if (['country', 'birthYear', 'sex', 'arrivalYear'].includes(q.id)) return m[q.id];
  if (q.id === 'record') return m.rawRecord ? 'upload' : 'none';
  if (q.id === 'bmi') return { height: m.answers.height || 160, weight: m.answers.weight || 60 };
  const v = m.answers[q.id]; return v !== undefined ? v : (q.type === 'multi' ? ['none'] : 'unknown');
};
let same = 0, nV = 0, nF = 0, err = 0, t0 = Date.now(), diffs = {};
for (const m of ms) {
  try {
    const run = voi => { const p = { answers: {}, claims: m.claims, plan: m.plan }; let g = 0, n = 0, r;
      while (g++ < 45) { r = voi ? A.nextQuestionVOI(p, '2026-11-23') : { q: A.nextQuestion(p, '2026-11-23') }; if (!r.q) break; const v = ansOf(m, r.q); if (r.q.id === 'record' && v === 'upload') p.record = A.parseRecord(m.rawRecord); r.q.apply(p, v); n++; }
      return { n, res: A.evaluate(p) }; };
    const v = run(true), f = run(false);
    nV += v.n; nF += f.n;
    if (sig(v.res) === sig(f.res)) same++;
    else { const a = new Set(sig(v.res).split(' ')), b = new Set(sig(f.res).split(' ')); [...b].filter(z => !a.has(z)).forEach(z => diffs['missed ' + z] = (diffs['missed ' + z] || 0) + 1); [...a].filter(z => !b.has(z)).forEach(z => diffs['extra ' + z] = (diffs['extra ' + z] || 0) + 1); }
  } catch (e) { err++; if (err < 3) console.log(e.stack); }
}
console.log(`members ${ms.length}, errors ${err}, ${Date.now() - t0} ms`);
console.log(`same now/next plan: ${same} (${(same / ms.length * 100).toFixed(1)}%)`);
console.log(`questions: VOI ${(nV / ms.length).toFixed(1)} vs fixed ${(nF / ms.length).toFixed(1)}`);
console.log(Object.entries(diffs).sort((a, b) => b[1] - a[1]).slice(0, 12));
