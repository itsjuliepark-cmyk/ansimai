/* Population check: 400 random members. For each, the plan with every answer known is compared with the plan the short
   intake reaches. A miss = a must-do item (urgent, now, next) that the short intake drops or makes less urgent and that the
   plan screen cannot recover with a one-tap check. Run: node fuzz2.js [n] [seed] */
'use strict';
const A = require('./engine.js');

const BLANK = +((process.argv.find(a => a.startsWith('--blank=')) || '--blank=0').split('=')[1]);
let blankSeed = 99; const brand = () => { blankSeed = (blankSeed * 16807) % 2147483647; return blankSeed / 2147483647; };
function blankRows(v) { if (!BLANK) return v; const o = {}; for (const [k, e] of Object.entries(v)) if (brand() >= BLANK) o[k] = e; return o; }
const N = +process.argv[2] || 400; let seed = +process.argv[3] || 7;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const pick = arr => arr[Math.floor(rnd() * arr.length)];
const wpick = list => { const t = list.reduce((s, x) => s + x[1], 0); let r = rnd() * t; for (const [v, w] of list) { if ((r -= w) <= 0) return v; } return list[0][0]; };
const ASOF = '2026-11-23', ACT = new Set(['urgent', 'now', 'next']), R = A.TIER_RANK;
function person() {
  const country = wpick([['KR', 5], ['CN', 2], ['VN', 2], ['TW', 1], ['JP', 1], ['PH', 1], ['IN', 1], ['MX', 1], ['US_ASIAN', 1]]);
  const birthYear = 1940 + Math.floor(rnd() * 60), sex = rnd() < .5 ? 'F' : 'M';
  const usBorn = country === 'US_ASIAN';
  const arrivalYear = usBorn ? undefined : Math.min(2025, birthYear + 5 + Math.floor(rnd() * 40));
  const a = { symptoms: rnd() < .04 ? [pick(['dysphagia', 'weightloss', 'gibleed', 'cough', 'jaundice'])] : ['none'] };
  a.fh = rnd() < .3 ? [pick(['gastric', 'liver', 'hbv', 'crc', 'breast', 'lung', 'dm', 'cvd'])] : ['none'];
  if (a.fh.includes('gastric')) a.fhGastricDetail = wpick([['1old', 8], ['1young', 1], ['2plus', 1]]);
  if (a.fh.includes('crc')) a.fhCrcDetail = wpick([['ge60', 6], ['50to59', 2], ['lt50', 1], ['2plus', 1]]);
  if (a.fh.includes('hbv')) a.fhHbvWho = wpick([['mother', 3], ['sibling', 4], ['other', 3]]);
  a.hbv = wpick([['carrier', .04], ['immune', .25], ['negative', .1], ['unknown', .61]]);
  if (a.hbv === 'carrier') { a.hbvCare = wpick([['lt6', 2], ['6to12', 2], ['1to3', 2], ['gt3', 3]]); if (['lt6', '6to12'].includes(a.hbvCare)) a.hbvInterval = wpick([['6m', 1], ['12m', 1]]); }
  a.hp = wpick([['never', 5], ['neg', 1], ['pos_untreated', 1], ['pos_treated_unconfirmed', 1], ['pos_treated_confirmed', 1], ['unknown', 1]]);
  a.egd = wpick([['lt2', 3], ['2to5', 2], ['gt5', 2], ['never', 3]]);
  if (a.egd !== 'never') a.egdFinding = wpick([['gim', 1], ['atrophic', 2], ['normal', 6], ['unknown', 2]]);
  a.colo = wpick([['lt5', 3], ['5to10', 2], ['gt10', 4]]);
  if (a.colo !== 'gt10') a.coloPolyp = wpick([['none', 6], ['small', 3], ['many', 1]]);
  a.smoke = sex === 'M' ? wpick([['never', 4], ['former', 4], ['current', 2]]) : wpick([['never', 9], ['former', .6], ['current', .4]]);
  if (a.smoke !== 'never') a.packYears = pick([5, 15, 25, 40]);
  if (a.smoke === 'former' && a.packYears >= 20) a.quitYear = 2026 - pick([3, 10, 20, 30]);
  a.rawFish = wpick([['often', 1], ['sometimes', 2], ['never', 7]]);
  a.tb = wpick([['neg', 3], ['pos_treated', .5], ['pos_untreated', .3], ['unknown', 6]]);
  a.dm = wpick([['dm', 2], ['pre', 2], ['no', 5], ['unknown', 1]]);
  a.height = sex === 'M' ? 165 + Math.floor(rnd() * 15) : 152 + Math.floor(rnd() * 13); a.weight = Math.round((a.height / 100) ** 2 * (19 + rnd() * 11));
  if (sex === 'F') { a.mammo = wpick([['lt2', 5], ['gt2', 3], ['never', 2]]); a.cervix = 2026 - birthYear > 65 ? wpick([['adequate', 5], ['inadequate', 3], ['hyst', 1]]) : wpick([['lt3', 5], ['3to5', 2], ['gt5', 2], ['hyst', 1]]); }
  if (country === 'CN') a.cnRegion = wpick([['south', 4], ['southother', 2], ['north', 3]]);
  return { country, birthYear, sex, arrivalYear, answers: a };
}
const BASICS = new Set(['country', 'birthYear', 'sex', 'arrivalYear', 'bmi', 'record']);
// The app caps question screens (Care 3, Bridge 2; symptoms and history share one screen) and never asks past tests
// or the year of moving up front. This checks what that costs against the full intake. Fails above LIMIT.
const BUDGET = +(process.env.BUDGET || 3), SKIP = (process.env.SKIP || 'arrivalYear,scr').split(',').filter(Boolean), LIMIT = 0.05;   // question screens the app asks (symptoms and history share one)
let miss = 0, rec = 0, confirm = 0, act = 0, screens = 0, worst = 0; const missBy = {};
for (let i = 0; i < N; i++) {
  const t = person();
  const full = A.evaluate(t, { asOf: ASOF });
  // the app: birth country, year and sex known from the plan; year of moving and height and weight not asked up front
  const p = { answers: {}, claims: {}, plan: 'MA', country: t.country, birthYear: t.birthYear, sex: t.sex, planDone: Object.fromEntries(SKIP.map(k => [k, true])) }; let r, g = 0; const asked = [];
  let used = 0;
  while ((r = A.nextQuestionVOI(p, ASOF)) && r.q && g++ < 40) {
    const q = r.q;
    if (!BASICS.has(q.id)) { if (q.id !== 'hx') used++; if (used > BUDGET) break; }
    asked.push(q.id);
    const v = q.id === 'record' ? 'none' : q.id === 'bmi' ? { height: t.answers.height, weight: t.answers.weight } : BASICS.has(q.id) ? t[q.id] : q.id === 'hx' ? A.hxFromAnswers(t.answers) : q.id === 'scr' ? blankRows(A.scrFromAnswers(A.scrRows(p), t.answers)) : q.id === 'bmi' ? { height: t.answers.height, weight: t.answers.weight } : (t.answers[q.id] !== undefined ? t.answers[q.id] : (q.type === 'multi' ? ['none'] : 'unknown'));
    q.apply(p, v);
  }
  const res = A.evaluate(p, { asOf: ASOF });
  // what the plan becomes after the member taps the one-tap checks it offers ("이미 받으셨어요?"), answering from the truth
  const p2 = JSON.parse(JSON.stringify(p)); let res2 = res;
  const KEY = Object.fromEntries(Object.entries(A.SCR).map(([k, d]) => [d.q, k]));
  for (let round = 0; round < 3; round++) {
    const asks = [...new Set(res2.items.filter(x => x.ask).map(x => x.ask))]; if (!asks.length) break;
    for (const qid of asks) { const k = KEY[qid]; if (k) { const e = A.SCR[k].from(t.answers); if (e) A.scrApplyOne(p2, k, e.w, e.r); else p2.answers[qid] = 'unknown'; } else p2.answers[qid] = t.answers[qid] !== undefined ? t.answers[qid] : 'unknown'; }
    res2 = A.evaluate(p2, { asOf: ASOF });
  }
  const G2 = Object.fromEntries(res2.items.map(x => [x.id, x]));
  const T = Object.fromEntries(full.items.map(x => [x.id, x.tier])), G = Object.fromEntries(res.items.map(x => [x.id, x]));
  for (const [id, tier] of Object.entries(T)) {
    if (!ACT.has(tier)) continue; act++;
    const g2 = G[id];
    if (!g2 || R[g2.tier] > R[tier]) {
      // recoverable: the plan screen asks the one past-test question that turns the default into this item
      const h2 = G2[id];
      if (h2 && R[h2.tier] <= R[tier]) { rec++; continue; }
      miss++; missBy[id] = (missBy[id] || 0) + 1;
    }
  }
  confirm += res.items.filter(x => x.ask && ACT.has(x.tier) && (!T[x.id] || !ACT.has(T[x.id]))).length;
  const sc = asked.filter(id => !BASICS.has(id) && id !== 'hx').length; screens += sc; worst = Math.max(worst, sc);
}
console.log(`app budget ${BUDGET}: ${N} random members: ${miss} of ${act} must-do items missed or downgraded by the short intake (${(100 * miss / act).toFixed(2)}%), ${rec} more recovered by a one-tap check on the plan, average ${(screens / N).toFixed(1)} screens (max ${worst}), ${(confirm / N).toFixed(2)} one-tap checks per plan`);
if (miss) console.log('  missed:', Object.entries(missBy).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(', '));
process.exit(miss / act > LIMIT ? 1 : 0);
