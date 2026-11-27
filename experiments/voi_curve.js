const A = require('../engine.js'), Co = require('../cohort.js');
const ms = Co.generate(A, 250, 21);
const act = x => new Set(x.items.filter(i => ['urgent', 'now', 'next'].includes(i.tier)).map(i => i.id + ':' + i.tier));
const ansOf = (m, q) => { if (['country', 'birthYear', 'sex', 'arrivalYear'].includes(q.id)) return m[q.id]; if (q.id === 'record') return m.rawRecord ? 'upload' : 'none'; if (q.id === 'bmi') return { height: m.answers.height || 160, weight: m.answers.weight || 60 }; const v = m.answers[q.id]; return v !== undefined ? v : (q.type === 'multi' ? ['none'] : 'unknown'); };
const K = 18, acc = { voi: new Array(K + 1).fill(0), fix: new Array(K + 1).fill(0) }, prec = { voi: new Array(K + 1).fill(0), fix: new Array(K + 1).fill(0) };
for (const m of ms) {
  const final = act(A.evaluate(m));
  for (const mode of ['voi', 'fix']) {
    const p = { answers: {}, claims: m.claims, plan: m.plan }; let n = 0;
    for (let k = 0; k <= K; k++) {
      const cur = act(A.evaluate(p)); let hit = 0; cur.forEach(z => { if (final.has(z)) hit++; });
      acc[mode][k] += final.size ? hit / final.size : 1; prec[mode][k] += cur.size ? hit / cur.size : 1;
      const r = mode === 'voi' ? A.nextQuestionVOI(p, '2026-11-23') : { q: A.nextQuestion(p, '2026-11-23') };
      if (r.q) { const v = ansOf(m, r.q); if (r.q.id === 'record' && v === 'upload') p.record = A.parseRecord(m.rawRecord); r.q.apply(p, v); }
    }
  }
}
for (let k = 4; k <= K; k += 1) console.log(k, 'voi', (acc.voi[k] / ms.length * 100).toFixed(0), (prec.voi[k] / ms.length * 100).toFixed(0), ' fix', (acc.fix[k] / ms.length * 100).toFixed(0), (prec.fix[k] / ms.length * 100).toFixed(0));
