/* Scoring shared by the node runner and the in-browser eval page.
   runCase(A, c, rec): plan with every answer known, then the real intake where the member answers only what is asked.
   compareRec(truth, read): field-by-field check of the record the reader produced against the record a perfect read would give. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.EvalCore = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const get = (o, path) => path.split('.').reduce((v, k) => v == null ? v : v[k], o);
  const ROW = { egd: 'egd', colo: 'colo', mammo: 'mammo', cervix: 'cervix', hbv: 'hbv', hcvAns: 'hcv', dxaAns: 'dxa', ldctAns: 'ldct', dm: 'dm', hp: 'hp' };
  const BASICS = new Set(['country', 'birthYear', 'sex', 'arrivalYear', 'bmi']);
  const items = res => Object.fromEntries(res.items.map(i => [i.id, i.tier]));

  function checkPlan(A, got, ex, asks) {
    const R = A.TIER_RANK, errs = [];
    const tierOf = alt => { let best = null; for (const id of alt.split('|')) if (got[id] && (best == null || R[got[id]] < R[best])) best = got[id]; return best; };
    for (const [alt, t] of Object.entries(ex.must || {})) {
      const g = tierOf(alt);
      if (!g) errs.push(`missing ${alt} (want ${t})`); else if (R[g] > R[t]) errs.push(`${alt} is ${g}, want ${t}`);
    }
    for (const id of ex.not || []) if (got[id] && !['done', 'info'].includes(got[id]) && !(asks && asks[id])) errs.push(`should not have ${id} (${got[id]})`);
    for (const [id, t] of Object.entries(ex.atMost || {})) if (got[id] && R[got[id]] < R[t]) errs.push(`${id} is ${got[id]}, should be no more urgent than ${t}`);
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
  function intake(A, c, rec, asOf) {
    const truth = c.truth, prof = c.profile, p = { answers: {}, claims: {}, plan: 'MA' };
    const ans = q => {
      if (q.id === 'bmi') return { height: c.meas.height, weight: c.meas.weight };
      if (BASICS.has(q.id)) return prof[q.id];
      if (q.id === 'hx') return A.hxFromAnswers(truth);
      if (q.id === 'scr') return A.scrFromAnswers(A.scrRows(p), truth);
      if (q.id === 'since') { const rows = A.sinceRows(p); return Object.assign({ _rows: rows.map(r => r.id) }, A.sinceFromAnswers(rows, truth)); }
      const x = truth[q.id]; return x !== undefined ? x : (q.type === 'multi' ? ['none'] : 'unknown');
    };
    const asked = [], rows = []; let r, g = 0;
    while ((r = A.nextQuestionVOI(p, asOf)) && r.q && g++ < 40) {
      if (r.q.id === 'record') { asked.push('record'); r.q.apply(p, 'upload'); p.record = rec; continue; }
      if (r.q.id === 'scr') { rows.push(...A.scrRows(p).map(x => x.k)); if (r.since && r.since.length) { const sr = A.sinceRows(p); rows.push(...sr.map(x => 'since:' + x.id)); asked.push('scr'); r.q.apply(p, Object.assign(ans(r.q), { since: A.sinceFromAnswers(sr, truth) })); continue; } }
      if (r.q.id === 'since') rows.push(...A.sinceRows(p).map(x => 'since:' + x.id));
      asked.push(r.q.id); r.q.apply(p, ans(r.q));
    }
    const screens = asked.filter(id => !BASICS.has(id)).length + (asked.some(id => BASICS.has(id)) ? 1 : 0);
    return { asked, rows, screens, res: A.evaluate(p, { asOf }) };
  }
  function runCase(A, c, rec, asOf) {
    const full = A.evaluate(Object.assign({}, c.profile, { answers: c.truth, record: rec, plan: 'MA' }), { asOf });
    const I = intake(A, c, rec, asOf);
    const asks = Object.fromEntries(I.res.items.filter(i => i.ask).map(i => [i.id, i.ask]));
    const ex = c.expect, askErr = [];
    for (const q of ex.notAsk || []) {
      if (I.asked.includes(q)) askErr.push(`asked ${q}`);
      if (ROW[q] && I.rows.includes(ROW[q])) askErr.push(`tests row ${ROW[q]}`);
    }
    if (I.screens > ex.maxScreens) askErr.push(`${I.screens} screens > ${ex.maxScreens}`);
    const titleErr = res => Object.entries(ex.titleHas || {}).filter(([id, w]) => { const it = res.items.find(i => i.id === id); return !(it && it.title && it.title.ko.includes(w)); }).map(([id, w]) => `${id} title lacks "${w}"`);
    return { readErr: checkRead(rec, ex.read), planErr: checkPlan(A, items(full), ex).concat(c.truth && c.truth.since ? [] : titleErr(full)), intErr: checkPlan(A, items(I.res), ex, asks).concat(titleErr(I.res)), askErr,
      screens: I.screens, asked: I.asked.filter(x => !BASICS.has(x)), rows: I.rows, plan: items(full), planI: items(I.res),
      titles: Object.fromEntries(I.res.items.concat(full.items).map(i => [i.id, (i.title && i.title.ko) || i.id])) };
  }
  // field-by-field: what a perfect read gives vs what this read gives
  function compareRec(t, r) {
    const out = [];
    const eqNum = (a, b) => a != null && b != null && Math.abs(a - b) <= Math.max(0.051, Math.abs(a) * 0.005);
    const chk = (name, a, b, eq) => out.push({ f: name, want: a, got: b, ok: eq ? eq(a, b) : JSON.stringify(a) === JSON.stringify(b) });
    for (const k of Object.keys(t.labs || {})) if (t.labs[k] != null && k !== 'uprot') chk('labs.' + k, t.labs[k], r.labs && r.labs[k], eqNum);
    if (t.labs && t.labs.uprot) chk('labs.uprot', t.labs.uprot === 'neg' ? 'neg' : 'pos', r.labs && r.labs.uprot ? (r.labs.uprot === 'neg' ? 'neg' : 'pos') : undefined);
    for (const k of ['height', 'weight', 'sbp', 'dbp']) if (t.meas && t.meas[k] != null) chk('meas.' + k, t.meas[k], r.meas && r.meas[k], eqNum);
    for (const k of ['hbsag', 'antiHbs', 'antiHbc', 'hcv']) if (t[k]) chk(k, t[k], r[k]);
    if (t.hp) { chk('hp.result', t.hp.result, r.hp && r.hp.result); chk('hp.method', t.hp.method, r.hp && r.hp.method); }
    if (t.egd) { chk('egd.findings', [...t.egd.findings].sort(), r.egd ? [...r.egd.findings].sort() : null); chk('egd.biopsy', t.egd.biopsy, r.egd && r.egd.biopsy); if (t.egd.resected) chk('egd.resected', true, r.egd && r.egd.resected); }
    if (t.colo) { chk('colo.adenomas', t.colo.adenomas, r.colo && r.colo.adenomas); chk('colo.sizeMm', t.colo.sizeMm, r.colo && r.colo.sizeMm, (a, b) => a == null ? b == null : eqNum(a, b)); chk('colo.advanced', t.colo.advanced, r.colo && r.colo.advanced); chk('colo.date', t.colo.date, r.colo && r.colo.date); }
    if (t.fit) chk('fit.result', t.fit.result, r.fit && r.fit.result);
    if (t.mammo) { chk('mammo.birads', t.mammo.birads, r.mammo && r.mammo.birads); if (t.mammo.density) chk('mammo.density', t.mammo.density, r.mammo && r.mammo.density); }
    if (t.breastUs) chk('breastUs.birads', t.breastUs.birads, r.breastUs && r.breastUs.birads);
    if (t.dxa) chk('dxa.t', t.dxa.t, r.dxa && r.dxa.t, eqNum);
    if (t.pap) chk('pap.result', t.pap.result, r.pap && r.pap.result);
    if (t.cxr) chk('cxr.oldTb', t.cxr.oldTb, r.cxr && r.cxr.oldTb);
    if (t.thyroid) { chk('thyroid.ktirads', t.thyroid.ktirads, r.thyroid && r.thyroid.ktirads); chk('thyroid.sizeCm', t.thyroid.sizeCm, r.thyroid && r.thyroid.sizeCm, eqNum); }
    if (t.fatty) chk('fatty.grade', t.fatty.grade, r.fatty && r.fatty.grade);
    if (t.ldct) { chk('ldct', true, !!r.ldct); if (t.ldct.lungrads) chk('ldct.lungrads', t.ldct.lungrads, r.ldct && r.ldct.lungrads); if (t.ldct.sizeMm != null) chk('ldct.sizeMm', t.ldct.sizeMm, r.ldct && r.ldct.sizeMm, eqNum); }
    if (t.breastUs && t.breastUs.sizeMm != null) chk('breastUs.sizeMm', t.breastUs.sizeMm, r.breastUs && r.breastUs.sizeMm, eqNum);
    if (t.hpv) { chk('hpv.pos', t.hpv.pos, r.hpv && r.hpv.pos); if (t.hpv.g1618 != null) chk('hpv.g1618', t.hpv.g1618, r.hpv && r.hpv.g1618); }
    if (t.liverLesion) { chk('liverLesion.benign', t.liverLesion.benign, r.liverLesion && r.liverLesion.benign); if (t.liverLesion.sizeCm != null) chk('liverLesion.sizeCm', t.liverLesion.sizeCm, r.liverLesion && r.liverLesion.sizeCm, eqNum); }
    if (t.gbPolyp && t.gbPolyp.sizeMm != null) chk('gbPolyp.sizeMm', t.gbPolyp.sizeMm, r.gbPolyp && r.gbPolyp.sizeMm, eqNum);
    if (t.aorta && t.aorta.cm != null) chk('aorta.cm', t.aorta.cm, r.aorta && r.aorta.cm, eqNum);
    if (t.ecg) chk('ecg.af', t.ecg.af, r.ecg && r.ecg.af);
    if (t.cac && t.cac.score != null) chk('cac.score', t.cac.score, r.cac && r.cac.score, eqNum);
    if (t.hbeag) chk('hbeag', t.hbeag, r.hbeag);
    // past columns that feed trends: each dated lab value a perfect read has
    const hv = rec => (rec.hist || []).flatMap(h => Object.entries((h.rec && h.rec.labs) || {}).filter(([k, v]) => v != null && ['a1c', 'fpg', 'ldl', 'egfr', 'cr', 'hb', 'alt', 'psa'].includes(k)).map(([k, v]) => [h.date + ' ' + k, v]));
    const th = hv(t), rh = new Map(hv(r));
    th.forEach(([k, v]) => chk('hist ' + k, v, rh.get(k), eqNum));
    chk('date', t.date, r.date);
    // findings a perfect read does not have (a past column read as current, an invented nodule)
    const fk = rec => new Set((rec.lines || []).flatMap(l => l.found.map(f => f.k)));
    const tk = fk(t); if (t.hpv) tk.add('hpv');
    const extra = [...fk(r)].filter(k => !tk.has(k) && !['nobx'].includes(k));
    return { checks: out, wrong: out.filter(x => !x.ok), extra };
  }
  return { runCase, compareRec, checkPlan, checkRead, intake, items };
});
