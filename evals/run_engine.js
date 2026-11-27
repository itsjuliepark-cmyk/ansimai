/* Layer B (plan from a perfectly read record) and layer C (intake: what the member is asked, then the plan) */
'use strict';
const A = require('../engine.js');
const { CASES, ASOF, truthRaw } = require('./cases.js');
const R = A.TIER_RANK;
const get = (o, path) => path.split('.').reduce((v, k) => v == null ? v : v[k], o);
const tierOf = (got, alt) => { let best = null; for (const id of alt.split('|')) if (got[id] && (best == null || R[got[id]] < R[best])) best = got[id]; return best; };
function checkPlan(got, ex, asks) {
  const errs = [];
  for (const [alt, t] of Object.entries(ex.must || {})) {
    const g = tierOf(got, alt);
    if (!g) errs.push(`missing ${alt} (want ${t})`); else if (R[g] > R[t]) errs.push(`${alt} is ${g}, want ${t}`);
  }
  for (const id of ex.not || []) if (got[id] && !['done', 'info'].includes(got[id]) && !(asks && asks[id])) errs.push(`should not have ${id} (${got[id]})`);
  return errs;
}
function checkRead(rec, read) {
  const errs = [];
  for (const [path, want] of Object.entries(read || {})) {
    const v = get(rec, path);
    if (want === 'present') { if (!v) errs.push(`${path} missing`); continue; }
    const ok = Array.isArray(want) ? Array.isArray(v) && want.every(w => v.includes(w)) : (typeof want === 'number' ? v != null && Math.abs(v - want) < 1e-6 : v === want);
    if (!ok) errs.push(`${path}=${JSON.stringify(v)} want ${JSON.stringify(want)}`);
  }
  return errs;
}
const ROW = { egd: 'egd', colo: 'colo', mammo: 'mammo', cervix: 'cervix', hbv: 'hbv', hcvAns: 'hcv', dxaAns: 'dxa', ldctAns: 'ldct', dm: 'dm', hp: 'hp' };
const BASICS = new Set(['country', 'birthYear', 'sex', 'arrivalYear', 'bmi']);
function intake(c, rec) {
  const truth = c.truth, prof = c.profile, p = { answers: {}, claims: {}, plan: 'MA' };
  const ans = q => {
    if (q.id === 'bmi') return { height: c.report.meas.height, weight: c.report.meas.weight };
    if (BASICS.has(q.id)) return prof[q.id];
    if (q.id === 'record') return 'upload';
    if (q.id === 'hx') return A.hxFromAnswers(truth);
    if (q.id === 'scr') return A.scrFromAnswers(A.scrRows(p), truth);
    const x = truth[q.id]; return x !== undefined ? x : (q.type === 'multi' ? ['none'] : 'unknown');
  };
  const asked = [], rows = []; let r, g = 0;
  while ((r = A.nextQuestionVOI(p, ASOF)) && r.q && g++ < 40) {
    if (r.q.id === 'record') { asked.push('record'); r.q.apply(p, 'upload'); p.record = rec; continue; }
    if (r.q.id === 'scr') rows.push(...A.scrRows(p).map(x => x.k));
    asked.push(r.q.id); r.q.apply(p, ans(r.q));
  }
  const screens = asked.filter(id => !BASICS.has(id)).length + (asked.some(id => BASICS.has(id)) ? 1 : 0);
  return { asked, rows, screens, res: A.evaluate(p, { asOf: ASOF }), p };
}
const items = res => Object.fromEntries(res.items.map(i => [i.id, i.tier]));
const EC = require('./evalcore.js');
function runCase(c, rec) {
  rec = rec || A.parseRecord(truthRaw(c));
  const r = EC.runCase(A, Object.assign({}, c, { meas: c.report.meas }), rec, ASOF);
  return Object.assign({ id: c.id, title: c.title }, r);
}
if (require.main === module) {
  const v = process.argv.includes('-v'); let n = { read: 0, plan: 0, intake: 0, ask: 0 }, scr = 0;
  const out = CASES.map(c => runCase(c));
  for (const o of out) {
    const ok = k => !o[k].length;
    n.read += ok('readErr'); n.plan += ok('planErr'); n.intake += ok('intErr'); n.ask += ok('askErr'); scr += o.screens;
    const bad = [...o.readErr.map(e => 'parse: ' + e), ...o.planErr.map(e => 'plan: ' + e), ...o.intErr.filter(e => !o.planErr.includes(e)).map(e => 'intake plan: ' + e), ...o.askErr.map(e => 'ask: ' + e)];
    console.log(`${bad.length ? 'FAIL' : 'ok  '} ${o.id} ${String(o.screens).padStart(2)}scr  ${o.asked.join(' ')}${o.rows.length ? '  [rows ' + o.rows.join(',') + ']' : ''}`);
    if (bad.length) bad.forEach(b => console.log('       ' + b));
    if (v) console.log('       plan:', Object.entries(o.plan).filter(([, t]) => t !== 'info').map(([k, t]) => k + ':' + t).join(' '));
  }
  console.log(`\n${out.length} cases: parse ${n.read}, plan ${n.plan}, intake plan ${n.intake}, questions ${n.ask}; avg ${(scr / out.length).toFixed(1)} screens`);
  const all = out.length; process.exit(n.read === all && n.plan === all && n.intake === all && n.ask === all ? 0 : 1);
}
module.exports = { runCase, checkPlan, checkRead, intake, items };
