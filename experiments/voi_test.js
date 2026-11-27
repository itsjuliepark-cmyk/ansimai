const A = require('../engine.js'); const { PERSONAS } = require('../personas.js');
function walk(per) {
  const p = { answers: {}, claims: per.claims, plan: per.plan };
  const path = []; let guard = 0, t0 = Date.now(), r;
  while ((r = A.nextQuestionVOI(p, '2026-11-23')) && r.q && guard++ < 40) {
    const q = r.q; let v;
    if (['country', 'birthYear', 'sex', 'arrivalYear'].includes(q.id)) v = per[q.id];
    else if (q.id === 'record') { v = per.rawRecord ? 'upload' : 'none'; if (per.rawRecord) p.record = A.parseRecord(per.rawRecord); }
    else if (q.id === 'bmi') v = { height: per.answers.height || 160, weight: per.answers.weight || 60 };
    else v = per.answers[q.id] !== undefined ? per.answers[q.id] : (q.type === 'multi' ? ['none'] : 'unknown');
    path.push(q.id + (r.voi != null ? '(' + Math.round(r.voi * 100) + ')' : ''));
    q.apply(p, v);
  }
  const full = A.evaluate(per), short = A.evaluate(p);
  const sig = x => x.items.filter(i => ['urgent', 'now', 'next'].includes(i.tier)).map(i => i.id + ':' + i.tier).sort().join(' ');
  console.log(`${per.id}: ${path.length} questions in ${Date.now() - t0}ms\n  ${path.join(' > ')}\n  skipped: ${r.skipped ? r.skipped.join(', ') : ''}\n  same action plan as full questionnaire: ${sig(full) === sig(short)}`);
  if (sig(full) !== sig(short)) console.log('   full :', sig(full), '\n   short:', sig(short));
}
let tf = 0, tv = 0;
const fullCount = per => { const p = { answers: {}, claims: per.claims }; let n = 0, q, g = 0; while ((q = A.nextQuestion(p, '2026-11-23')) && g++ < 40) { n++; let v; if (['country', 'birthYear', 'sex', 'arrivalYear'].includes(q.id)) v = per[q.id]; else if (q.id === 'record') { v = per.rawRecord ? 'upload' : 'none'; if (per.rawRecord) p.record = A.parseRecord(per.rawRecord); } else if (q.id === 'bmi') v = { height: per.answers.height || 160, weight: per.answers.weight || 60 }; else v = per.answers[q.id] !== undefined ? per.answers[q.id] : (q.type === 'multi' ? ['none'] : 'unknown'); q.apply(p, v); } return n; };
PERSONAS.forEach(per => { const n = fullCount(per); tf += n; console.log('fixed-order questionnaire for', per.id, ':', n); walk(per); });
