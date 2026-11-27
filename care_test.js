// node care_test.js : the care loop end to end in the engine (no UI)
const A = require('./engine.js'); const { PERSONAS } = require('./personas.js'); const CD = require('./care_data.js');
let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL', m); } };
const P = id => JSON.parse(JSON.stringify(PERSONAS.find(p => p.id === id)));
const at = (p, vs, d) => A.evaluate(A.careApply(p, vs, d), { asOf: d });
const show = (r, d) => { console.log(`  -- ${d}`); r.items.filter(i => i.tier !== 'done' || i.closed).forEach(i => console.log(`   ${i.tier.padEnd(7)} ${i.id.padEnd(16)} ${(i.due || '').padEnd(10)} ${i.title.ko}${i.care ? ' [' + i.care.kind + (i.care.status ? ':' + i.care.status : '') + ']' : ''}`)); };
const V = id => CD.SCEN[id].filter(v => !v.alt).map(v => CD.visitAbs(v));
const verbose = process.argv[2];
// Kim
{
  const p = P('kim'), vs = V('kim'), it = (r, id) => r.items.find(i => i.id === id);
  const r0 = at(p, vs, '2026-11-23');
  ok(it(r0, 'gim_egd').tier === 'now' && it(r0, 'hp_treat'), 'kim: before visits the plan is unchanged');
  const r1 = at(p, vs, '2026-12-03'); if (verbose) show(r1, '2026-12-03');
  ok(!it(r1, 'hp_treat') || it(r1, 'hp_treat').tier === 'done', 'kim: hp_treat settled after the stool test');
  const hc = it(r1, 'hp_confirm'); ok(hc && hc.due === '2027-01-14' && hc.tier === 'routine' && hc.care.status === 'tx', 'kim: test of cure due Jan 14, treatment in progress');
  ok(it(r1, 'igra') && it(r1, 'igra').tier === 'done', 'kim: IGRA closed');
  ok(it(r1, 'fluke') && it(r1, 'fluke').tier === 'done', 'kim: fluke closed');
  ok(it(r1, 'lipid_recheck') && it(r1, 'lipid_recheck').due === '2027-01-26', 'kim: lipid recheck 8 weeks after statin');
  ok(it(r1, 'statin_discuss').tier === 'done', 'kim: statin discussion closed');
  ok(it(r1, 'hbv_vaccine') && it(r1, 'hbv_vaccine').due === '2026-12-29', 'kim: vaccine dose 2 due 4 weeks after dose 1');
  const r2 = at(p, vs, '2026-12-18'); if (verbose) show(r2, '2026-12-18');
  const g = it(r2, 'gim_egd'); ok(g && g.tier === 'routine' && g.due === '2029-12-15', 'kim: staged GIM, surveillance EGD Dec 2029');
  ok(r2.record.egd.olgim === 2 && r2.record.egd.biopsy, 'kim: OLGIM II parsed from biopsy');
  ok(it(r2, 'predm') && it(r2, 'predm').care, 'kim: in the prevention program');
  ok(it(r2, 'dxa_repeat') && it(r2, 'dxa_repeat').due === '2028-06-09', 'kim: DXA repeat in 18 months');
  const r3 = at(p, vs, '2027-02-03'); if (verbose) show(r3, '2027-02-03');
  ok(!it(r3, 'hp_confirm') || it(r3, 'hp_confirm').tier === 'done', 'kim: test of cure negative closes H. pylori');
  ok(it(r3, 'lipid_recheck').tier === 'done', 'kim: lipid recheck closed');
  ok(it(r3, 'hbv_vaccine').tier === 'done', 'kim: vaccine series complete');
  const ldl = r3.record.hist.filter(h => h.rec.labs.ldl != null).map(h => h.rec.labs.ldl);
  ok(r3.record.labs.ldl === 96 && ldl.includes(152) && ldl.includes(148), 'kim: LDL trend 152 → 148 → 96');
}
// Baek: kidney trend needs the report history; build it from the sample
{
  const p = P('baek'), j = require('./sample/' + p.sample.pre.split('/').pop());
  const hist = []; j.items.forEach(i => (i.past || []).forEach(x => hist.push({ label: { egfr: '신사구체여과율', a1c: '당화혈색소', cr: '크레아티닌', ldl: 'LDL 콜레스테롤' }[i.key] || i.label, value: x.value, date: x.date })));
  p.rawRecord = Object.assign({}, p.rawRecord, { hist: hist.filter(h => /신사구체|당화|크레아티닌|LDL/.test(h.label)) });
  const vs = V('baek'), it = (r, id) => r.items.find(i => i.id === id);
  const r0 = at(p, vs, '2026-11-23'); ok(it(r0, 'ckd').tier === 'now', 'baek: CKD now before the loop');
  const r1 = at(p, vs, '2026-12-03'); if (verbose) show(r1, '2026-12-03');
  const ck = it(r1, 'ckd'); ok(ck && /G3aA2|G3a A2/.test(ck.title.ko + ck.title.en) && ck.tier === 'routine', 'baek: CKD G3a A2 confirmed, routine care');
  ok(it(r1, 'ref_nephro') && it(r1, 'ref_nephro').tier === 'now', 'baek: nephrology referral now');
  ok(it(r1, 'bmp_recheck') && it(r1, 'bmp_recheck').due === '2026-12-17', 'baek: BMP 2 weeks after losartan');
  ok(it(r1, 'statin').tier === 'done', 'baek: statin item closed by starting it');
  const r2 = at(p, vs, '2026-12-19'); if (verbose) show(r2, '2026-12-19');
  ok(it(r2, 'ref_nephro').tier === 'done' && it(r2, 'nephro_fu') && it(r2, 'bmp_recheck').tier === 'done', 'baek: nephrology seen, follow-up set, BMP closed');
  const eg = r2.record.hist.filter(h => h.rec.labs.egfr != null).map(h => h.rec.labs.egfr).concat([r2.record.labs.egfr]);
  ok(r2.record.labs.egfr === 47 && eg.includes(72) && eg.includes(51) && eg.includes(49), 'baek: eGFR history 72, 51, 49, 47');
  const r3 = at(p, vs, '2027-01-16'); if (verbose) show(r3, '2027-01-16');
  ok(r3.record.colo && r3.record.colo.adenomas === 1, 'baek: colonoscopy parsed');
}
// Yoon: anemia worked up
{
  const p = P('yoon'), vs = V('yoon'), it = (r, id) => r.items.find(i => i.id === id);
  const r1 = at(p, vs, '2026-12-02'); if (verbose) show(r1, '2026-12-02');
  ok(it(r1, 'iron_recheck') && it(r1, 'iron_recheck').due === '2026-12-30', 'yoon: iron recheck in 4 weeks');
  ok(it(r1, 'anemia') && it(r1, 'anemia').tier === 'now', 'yoon: anemia still needs the scopes');
  const r2 = at(p, vs, '2026-12-14'); if (verbose) show(r2, '2026-12-14');
  ok(it(r2, 'anemia').tier === 'routine' && /원인/.test(it(r2, 'anemia').title.ko), 'yoon: anemia cause checked by both scopes');
  ok(it(r2, 'hp_confirm') && it(r2, 'hp_confirm').due === '2027-01-25', 'yoon: test of cure after treatment');
  ok(r2.record.colo.adenomas === 2 && r2.record.colo.sizeMm === 7, 'yoon: 2 adenomas, largest 7 mm');
}
// Namgoong: lesion is a hemangioma
{
  const p = P('namgoong'), vs = V('namgoong'), it = (r, id) => r.items.find(i => i.id === id);
  const r0 = at(p, vs, '2026-11-23'); ok(it(r0, 'liver_lesion') && it(r0, 'liver_lesion').tier === 'now', 'namgoong: lesion now before');
  const r1 = at(p, vs, '2026-12-09'); if (verbose) show(r1, '2026-12-09');
  ok(it(r1, 'liver_lesion').tier === 'done', 'namgoong: lesion closed as hemangioma');
  ok(it(r1, 'hbv_monitor') && it(r1, 'hbv_monitor').due === '2027-03-04', 'namgoong: HBV recheck in 3 months');
  const hs = it(r1, 'hcc_surv'); ok(hs && hs.due === '2027-06-07' && hs.tier === 'routine', 'namgoong: surveillance clock restarted by MRI');
  ok(r1.record.labs.hbvDna === 2400, 'namgoong: HBV DNA parsed');
}
// Ha: biopsy result fetched
{
  const p = P('ha'), vs = V('ha'), it = (r, id) => r.items.find(i => i.id === id);
  const r1 = at(p, vs, '2026-11-25'); if (verbose) show(r1, '2026-11-25');
  ok(it(r1, 'breast_us_bx').tier === 'done' && it(r1, 'breast_fu') && it(r1, 'breast_fu').due === '2027-05-25', 'ha: biopsy closed, 6-month ultrasound');
  ok(r1.record.breastBx && r1.record.breastBx.benign && r1.record.breastBx.concordant, 'ha: benign concordant parsed');
}
// generic outcomes parse
{
  for (const [id, g] of Object.entries(CD.GEN)) for (const l of g.lines || []) { ok(A.lineKey(l), `generic ${id}: ${l.label} parsed`); }
}
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
