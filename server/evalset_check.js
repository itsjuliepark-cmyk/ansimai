/* Checks the eval set scorer before it scores real checkup reports:
   1. a perfect reading of each synthetic report scores 0 errors
   2. each injected mistake (evals/inject.js) is scored as the critical type it is
   3. the stored model readings of the demo samples are scored against their source data (a small real-model check)
   Run after evals/build_page.sh (npm run eval does): node server/evalset_check.js */
'use strict';
const fs = require('fs');
const path = require('path');
const R = require('./reader_core.js');
const I = require('../evals/inject.js');
const E = require('./evalset.js');
const D = require('../evals/page/cases.json');
const RD = require('../evals/render_data.json');

const goldOf = pj => ({ exam_date: pj.exam_date, items: pj.items.filter(x => x.key !== 'other').map(x => ({ key: x.key, value: x.value, unit: x.unit || '', flag: x.flag || '', date: x.date || '', past: x.past || [] })), readings: [] });
const metaOf = (json, c) => R.rdNormalize(JSON.parse(JSON.stringify(json)), { birthYear: c.profile.birthYear, sex: c.profile.sex, asOf: D.asOf });
// what each injected mistake must be scored as (several are acceptable where the mistake can look like either)
const EXPECT = { digit_first: ['numeric'], digit_last: ['numeric'], decimal: ['numeric'], row_shift: ['numeric', 'polarity', 'grade'], past_column: ['column', 'numeric'], si_no_unit: ['unit', null], flip: ['polarity'], grade_up: ['grade'], grade_down: ['grade'], exam_year: ['date'] };

let perfectErr = 0, agree = 0, total = 0;
const confusion = {};
for (const c of D.cases) {
  const pj = I.perfect(RD.find(x => x.id === c.id)), gold = goldOf(pj);
  const p = E.compare(metaOf(pj, c), gold);
  if (p.errors.length) { perfectErr++; console.log('perfect read scored with errors', c.id, JSON.stringify(p.errors)); }
  for (const v of I.variants(pj)) {
    if (v.benign || !EXPECT[v.type]) continue;
    const errs = E.compare(metaOf(v.json, c), gold).errors.filter(e => v.type === 'exam_year' ? e.type === 'date' : e.key === v.key);
    const got = errs.length ? errs[0].type : null, okType = EXPECT[v.type].includes(got);
    total++; if (okType) agree++;
    const k = `${v.type} -> ${got}`; confusion[k] = (confusion[k] || 0) + 1;
  }
}
console.log(`eval set scorer: perfect reads with errors ${perfectErr}/40; injected mistakes scored as their type ${agree}/${total} (${(100 * agree / total).toFixed(1)}%)`);
console.log('  ' + Object.entries(confusion).sort().map(([k, n]) => `${k} ${n}`).join(', '));

// the demo samples: stored model readings (sample/c*.json) against the data their images were drawn from
const real = [];
for (const id of ['c10', 'c28', 'c37', 'c38']) {
  const c = D.cases.find(x => x.id === id), gold = goldOf(I.perfect(RD.find(x => x.id === id)));
  const out = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'sample', `${id}.json`), 'utf8'));
  const r = E.compare(metaOf(out, c), gold);
  real.push({ id, fields: r.gold, errors: r.errors.filter(e => !['extra'].includes(e.type)).map(e => `${e.type}:${e.key}${e.caught ? '(caught)' : ''}`), silentCritical: r.silentCritical });
}
console.log('stored model readings of the demo samples: ' + real.map(r => `${r.id} ${r.fields} fields, ${r.errors.length ? r.errors.join(' ') : 'no errors'}`).join('; '));
process.exitCode = perfectErr || agree / total < 0.95 ? 1 : 0;
