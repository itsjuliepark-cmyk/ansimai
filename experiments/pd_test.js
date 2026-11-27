const A = require('../engine.js'), PD = require('../plandata.js'), { PERSONAS } = require('../personas.js');
const STEPS = [['none', {}], ['elig', { elig: 1 }], ['+claims', { elig: 1, medical: 1 }], ['+rx', { elig: 1, medical: 1, pharmacy: 1 }], ['+labs', { elig: 1, medical: 1, pharmacy: 1, labs: 1 }], ['+report', { elig: 1, medical: 1, pharmacy: 1, labs: 1, report: 1 }], ['report only', { report: 1 }]];
const act = r => r.items.filter(i => ['urgent', 'now', 'next'].includes(i.tier)).map(i => i.id + ':' + i.tier).sort();
for (const id of ['kim', 'lee', 'nguyen']) {
  const per = PERSONAS.find(p => p.id === id), file = PD.FILES[id];
  console.log('\n=====', id);
  let prev = null;
  for (const [nm, on] of STEPS) {
    const t = PD.trace(A, per, file, on);
    const c = s => t.rows.filter(r => r.st === s).map(r => r.id + (r.src ? '<' + r.src : ''));
    const a = act(t.res);
    console.log(`${nm.padEnd(12)} asked ${t.asked.length}: ${t.asked.map(z => z.id + (z.partial ? '?' : '')).join(' ')}`);
    console.log(`             data: ${c('data').join(' ')} | skip: ${c('skip').join(' ')}`);
    console.log(`             plan(${a.length}): ${a.join(' ')}${t.res.risk.hcc ? ' HCC ' + t.res.risk.hcc.min10 + '-' + t.res.risk.hcc.max10 : ''}`);
    if (prev) { const add = a.filter(z => !prev.includes(z)), rem = prev.filter(z => !a.includes(z)); if (add.length || rem.length) console.log(`             change: +${add.join(' +')} -${rem.join(' -')}`); }
    prev = a;
  }
}
