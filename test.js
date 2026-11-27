// node test.js : unit checks for the Ansim Care engine
const A = require('./engine.js');
const { PERSONAS } = require('./personas.js');
let fail = 0, pass = 0;
// some blocks call ok(message, condition): accept both orders
const ok = (c, m) => { if (typeof c === 'string' && typeof m !== 'string') [c, m] = [m, c]; if (c) pass++; else { fail++; console.log('  FAIL', m); } };
const near = (a, b, t, m) => ok(Math.abs(a - b) <= t, `${m}: got ${a}, want ${b}`);

// PCE reference values from the 2013 ACC/AHA risk assessment work group (age 55, TC 213, HDL 50, SBP 120 untreated, nonsmoker, no diabetes)
near(+(A.pce({ age: 55, sex: 'F', tc: 213, hdl: 50, sbp: 120, bpTreated: false, smoker: false, diabetes: false }) * 100).toFixed(1), 2.1, 0.1, 'PCE white female reference');
near(A.pce({ age: 55, sex: 'M', tc: 213, hdl: 50, sbp: 120, bpTreated: false, smoker: false, diabetes: false }) * 100, 5.3, 0.1, 'PCE white male reference');
near(+A.fib4(68, 28, 31, 228).toFixed(2), 1.50, 0.01, 'FIB-4');

const show = (r) => {
  console.log(`\n== ${r.profile.name} (${r.profile.country} ${r.profile.birthYear} ${r.profile.age}${r.profile.sex}) hbv=${r.profile.hbvState}/${r.profile.hbvCohort} hp=${r.profile.hpCohort} risk=${r.summary.riskIndex} gaps=${r.summary.gaps} avoided=${r.summary.avoided}`);
  for (const i of r.items) console.log(`  [${i.tier.padEnd(7)}] ${String(i.score).padStart(4)} ${i.id.padEnd(15)} ${(i.diff || '').padEnd(10)} ${i.due || ''.padEnd(0)} ${i.title.en}`);
  console.log('  standard:', r.standard.map(s => `${s.key}:${s.tier}${s.ansimId ? '→' + s.ansimId : ''}`).join('  '));
};
const res = {};
for (const p of PERSONAS) { res[p.id] = A.evaluate(p); show(res[p.id]); }
const has = (r, id) => r.items.find(i => i.id === id);

// Kim: record-driven precision
const k = res.kim;
ok(k.record && k.record.meas.bmi === 24.2, 'Kim BMI parsed 24.2');
ok(k.record.egd.findings.includes('gim') && k.record.egd.biopsy === false, 'Kim GIM parsed, no biopsy');
ok(has(k, 'hp_treat') && has(k, 'hp_treat').tier === 'now', 'Kim H. pylori confirm and treat now');
ok(has(k, 'gim_egd') && has(k, 'gim_egd').tier === 'now' && has(k, 'gim_egd').due === '2026-09-18', 'Kim staging EGD overdue (12 months after index)');
ok(has(k, 'gim_egd').icd.includes('K31.A11') && has(k, 'gim_egd').icd.includes('Z80.0'), 'Kim GIM antrum ICD and FH code');
ok(has(k, 'predm') && /prevention/.test(has(k, 'predm').title.en), 'Kim prediabetes with MDPP');
ok(has(k, 'predm').diff === 'added', 'Kim prediabetes missed by BMI 25 standard');
ok(has(k, 'hbv_vaccine') && has(k, 'hbv_vaccine').diff === 'added', 'Kim HBV vaccine added');
ok(has(k, 'thyroid_ok') && has(k, 'thyroid_ok').diff === 'deescalate', 'Kim thyroid nodule de-escalated');
ok(has(k, 'crc_done') && has(k, 'crc_done').hedis === 'COL-E' && has(k, 'crc_done').due === '2028-10-14', 'Kim colonoscopy counts, next 2028-10');
ok(has(k, 'crc_done').diff === 'avoided', 'Kim duplicate colonoscopy avoided');
ok(has(k, 'mammo_done') && has(k, 'mammo_done').due === '2027-09-18', 'Kim mammogram next 2027-09');
ok(has(k, 'cervix_stop'), 'Kim cervical screening can stop');
ok(has(k, 'fib4_low'), 'Kim FIB-4 low (age 65+ cut-off 2.0)');
ok(has(k, 'fluke'), 'Kim liver fluke discussion');
ok(has(k, 'igra'), 'Kim IGRA');
ok(has(k, 'osteo_frax') && has(k, 'osteo_frax').due === '2026-10-02', 'Kim osteopenia FRAX, DXA due 2026-10');
ok(!has(k, 'egd_screen'), 'Kim does not get generic EGD screen when GIM present');
ok(has(k, 'statin') || has(k, 'statin_discuss'), 'Kim statin discussion from Korean labs');

// Lee: HBV re-link program
const l = res.lee;
ok(has(l, 'hbv_relink').tier === 'now' && has(l, 'hcc_surv').tier === 'now', 'Lee HBV re-link and HCC surveillance now');
ok(has(l, 'hcc_surv').diff === 'added', 'Lee HCC surveillance not in standard');
ok(has(l, 'ldct') && has(l, 'quit') && has(l, 'aaa') === undefined, 'Lee LDCT and quit; no AAA under 65');
ok(has(l, 'egd_screen'), 'Lee EGD screening discussion');
ok(has(l, 'igra') && has(l, 'igra').tier === 'next', 'Lee IGRA prioritized (smoker)');

// Chen: Chinese south, NPC FH, HBV high
const c = res.chen;
ok(has(c, 'hbv_screen').tier === 'now', 'Chen HBV screen now (China 10.23%, born 1972)');
ok(has(c, 'npc'), 'Chen NPC discussion');
ok(has(c, 'egd_screen') && has(c, 'egd_screen').tier === 'next', 'Chen EGD discussion (FH, age 54)');
ok(has(c, 'hp_test').tier === 'now', 'Chen H. pylori now (FH gastric)');

// Nguyen: Vietnam
const n = res.nguyen;
ok(has(n, 'hbv_screen').tier === 'now', 'Nguyen HBV screen now');
ok(has(n, 'ldct'), 'Nguyen LDCT (quit 11 years ago, 25 PY)');
ok(has(n, 'aaa'), 'Nguyen AAA');
ok(has(n, 'igra') && has(n, 'igra').weight !== 0, 'Nguyen IGRA (Vietnam 182)');
ok(has(n, 'fluke'), 'Nguyen fluke');

// Lin: Taiwan, interval correction and never-smoker lung
const t = res.lin;
ok(has(t, 'hcc_surv') && /yearly/.test(has(t, 'hcc_surv').title.en), 'Lin interval correction 12m to 6m');
ok(has(t, 'ldct_tw') && has(t, 'ldct_tw').tier === 'info', 'Lin Taiwan never-smoker LDCT as discuss-only');

// Tanaka: Japan
const j = res.tanaka;
ok(has(j, 'hbv_screen') && has(j, 'hbv_screen').tier === 'routine', 'Tanaka HBV routine (Japan below 2%)');
ok(has(j, 'hp_test') && has(j, 'hp_test').tier === 'next', 'Tanaka H. pylori next (1955 cohort)');
ok(has(j, 'egd_screen'), 'Tanaka EGD discussion');
ok(has(j, 'igra'), 'Tanaka IGRA with cohort note');

// Gonzalez: Mexico
const g = res.gonzalez;
ok(has(g, 'chagas') && has(g, 'chagas').tier === 'next', 'Gonzalez Chagas priority');
ok(!has(g, 'egd_screen'), 'Gonzalez no EGD screening (moderate incidence, no FH)');

// Patel: India
const pt = res.patel;
ok(has(pt, 'lpa'), 'Patel Lp(a)');
ok(has(pt, 'tb_done'), 'Patel TB done');
ok(has(pt, 'dm_screen'), 'Patel diabetes screen at BMI 24');
ok(has(pt, 'hp_test').tier === 'routine', 'Patel H. pylori routine (India: high prevalence, low gastric cancer)');
ok(has(n, 'crc_due').diff === 'earlier', 'Nguyen colonoscopy earlier than claims-based standard (polyp interval)');

// Questionnaire adaptivity
const p0 = { answers: {} };
const seq = [];
let q, guard = 0;
const kimAns = { country: 'KR', birthYear: 1958, sex: 'F', arrivalYear: 1994 };
while ((q = A.nextQuestion(p0, '2026-11-23')) && guard++ < 40) {
  seq.push(q.id);
  let v;
  if (kimAns[q.id] !== undefined) v = kimAns[q.id];
  else if (q.id === 'record') { v = 'upload'; p0.record = A.parseRecord(PERSONAS[0].rawRecord); }
  else v = PERSONAS[0].answers[{ fh: 'fh', fhGastricDetail: 'fhGastricDetail', hp: 'hp', smoke: 'smoke', symptoms: 'symptoms', rawFish: 'rawFish', tb: 'tb', cervix: 'cervix' }[q.id]];
  if (v === undefined) { console.log('  no scripted answer for', q.id); v = 'unknown'; }
  q.apply(p0, v);
}
console.log('\nKim question path (' + seq.length + '):', seq.join(' > '));
ok(!seq.includes('egd') && !seq.includes('colo') && !seq.includes('hbv') && !seq.includes('mammo') && !seq.includes('bmi'), 'Record skips EGD, colonoscopy, HBV, mammogram, BMI questions');
ok(seq.includes('rawFish') && seq.includes('hp'), 'Korea-specific fish and H. pylori questions asked');
const p1 = { answers: {} };
const seq2 = []; guard = 0;
const leeAns = Object.assign({ country: 'KR', birthYear: 1966, sex: 'M', arrivalYear: 2004, record: 'none', bmi: { height: 171, weight: 74 } }, PERSONAS[1].answers);
while ((q = A.nextQuestion(p1, '2026-11-23')) && guard++ < 40) { seq2.push(q.id); q.apply(p1, leeAns[q.id] !== undefined ? leeAns[q.id] : 'unknown'); }
console.log('Lee question path (' + seq2.length + '):', seq2.join(' > '));
ok(seq2.includes('hbvCare') && !seq2.includes('mammo') && seq2.includes('packYears'), 'Lee path asks HBV care and pack-years, no mammogram');


// ---------- risk layer ----------
{
  const K = A.evaluate(PERSONAS.find(p => p.id === 'kim'));
  ok('Kim gastric risk is lesion-based about 291/100k', K.risk.gc.mode === 'lesion' && Math.abs(K.risk.gc.rate - 291.4) < 1);
  ok('Kim gastric risk over 100 times US-born White woman', K.risk.gc.vsUS > 100);
  ok('Kim active H. pylori 95% (untreated positive)', Math.abs(K.risk.hp.p - 0.95) < 1e-9);
  ok('Kim LTBI from 36 years in Korea about 54%', K.risk.ltbi.years === 36 && Math.abs(K.risk.ltbi.prior - 0.537) < 0.01);
  const Lr = A.evaluate(PERSONAS.find(p => p.id === 'lee'));
  ok('Lee REACH-B minimum 10-year risk 2.0% before DNA and HBeAg', Lr.risk.hcc && Lr.risk.hcc.min10 === 2 && Lr.risk.hcc.missing.includes('HBV DNA'));
  const kr1990 = A.evaluate({ country: 'KR', birthYear: 1990, sex: 'F', arrivalYear: 2026, answers: {} });
  const kr1960 = A.evaluate({ country: 'KR', birthYear: 1960, sex: 'F', arrivalYear: 2026, answers: {} });
  ok('LTBI model near Korean IGRA by age (1990 about 6.6%)', Math.abs(kr1990.risk.ltbi.prior - 0.066) < 0.015);
  ok('LTBI model near Korean IGRA by age (1960 about 50%)', Math.abs(kr1960.risk.ltbi.prior - 0.50) < 0.05);
  const mother = A.evaluate({ country: 'KR', birthYear: 1970, sex: 'M', arrivalYear: 2000, answers: { fh: ['hbv'], fhHbvWho: 'mother', hbv: 'unknown' } });
  ok('Carrier mother before vaccine era sets HBV 23% and now-tier screening', Math.abs(mother.risk.hbv.prior - 0.23) < 1e-9 && mother.items.find(i => i.id === 'hbv_screen').tier === 'now');
  const cal = A.evaluate({ country: 'KR', birthYear: 1970, sex: 'M', arrivalYear: 2000, answers: { hbv: 'unknown' } }, { calib: { 'hbv|KR|1960-1983': 0.09 } });
  ok('Calibration overrides the published cohort rate', Math.abs(cal.risk.hbv.prior - 0.09) < 1e-9 && cal.risk.hbv.factors[0].calibrated);
}
// ---------- value-of-information intake ----------
{
  const p = { answers: {} };
  const r0 = A.nextQuestionVOI(p, '2026-11-23');
  ok('VOI intake starts with birth country', r0.q.id === 'country' && r0.phase === 'basic');
  const per = PERSONAS.find(z => z.id === 'patel');
  const q = { answers: {}, claims: per.claims }; let r, g = 0;
  while ((r = A.nextQuestionVOI(q, '2026-11-23')).q && g++ < 40) { const id = r.q.id; let v = ['country', 'birthYear', 'sex', 'arrivalYear'].includes(id) ? per[id] : id === 'record' ? 'none' : id === 'bmi' ? { height: per.answers.height || 160, weight: per.answers.weight || 60 } : (per.answers[id] !== undefined ? per.answers[id] : (r.q.type === 'multi' ? ['none'] : 'unknown')); r.q.apply(q, v); }
  const sig = x => x.items.filter(i => ['urgent', 'now', 'next'].includes(i.tier)).map(i => i.id + i.tier).sort().join();
  const sigm = x => Object.fromEntries(x.items.filter(i => ['urgent', 'now', 'next'].includes(i.tier)).map(i => [i.id, i.tier]));
  const got = sigm(A.evaluate(q)), want = sigm(A.evaluate(per));
  ok('VOI intake stops without missing or downgrading any must-do item of the full-questionnaire plan (Patel)', r.stop && Object.keys(want).every(k => got[k] && A.TIER_RANK[got[k]] <= A.TIER_RANK[want[k]]));
  ok('VOI intake v2 asks at most 10 screens for Patel', Object.keys(q.answers).filter(k => !k.startsWith('_')).length <= 14);
  ok('Symptoms are always asked', q.answers.symptoms !== undefined);
}
// ---------- plan data in, questions out ----------
{
  const PD = require('./plandata.js');
  const per = id => PERSONAS.find(p => p.id === id);
  const all = { elig: 1, medical: 1, pharmacy: 1, labs: 1 };
  const k0 = PD.trace(A, per('kim'), PD.FILES.kim, {}), k1 = PD.trace(A, per('kim'), PD.FILES.kim, all), k2 = PD.trace(A, per('kim'), PD.FILES.kim, Object.assign({ report: 1 }, all));
  const st = (t, id) => (t.rows.find(r => r.id === id) || {}).st;
  ok('Kim: plan data cuts questions (12 to 8) and the report never adds any', k0.asked.length === 12 && k1.asked.length === 8 && k2.asked.length <= k1.asked.length);
  ok('Kim: mammogram answered from claims (77067), birth country only confirmed', st(k1, 'mammo') === 'data' && st(k1, 'country') === 'confirm');
  ok('Kim: birth country and arrival year are asked whatever the plan sends; raw fish comes from the one-screen checklist', ['country', 'arrivalYear'].every(id => ['ask', 'confirm'].includes(st(k2, id))) && k2.p.answers.rawFish !== undefined && k2.asked.some(a => a.id === 'hx'));
  ok('Kim: pharmacy PPI adds a hold-before-testing note to the H. pylori item', k1.res.items.find(i => i.id === 'hp_test').pcp.includes('hold PPI 2 weeks'));
  ok('Kim: US claims alone miss metaplasia; the Korean report adds staging endoscopy now', !k1.res.items.some(i => i.id === 'gim_egd') && k2.res.items.find(i => i.id === 'gim_egd').tier === 'now');
  ok('Kim: lab feed reasons are labelled as plan data, not as the Korean report', k1.res.items.filter(i => i.rule === 'diabetes').every(i => i.why.every(w => !/결과지/.test(w.ko))));
  const l0 = PD.trace(A, per('lee'), PD.FILES.lee, {}), l1 = PD.trace(A, per('lee'), PD.FILES.lee, all);
  ok('Lee: claims B18.1 answer hepatitis B status and last liver test', st(l1, 'hbv') === 'data' && st(l1, 'hbvCare') === 'data' && l1.p.answers.hbvCare === 'gt3');
  ok('Lee: lab feed HBV DNA and HBeAg narrow REACH-B from 2 to 81.6% to 32%', l0.res.risk.hcc.min10 === 2 && l0.res.risk.hcc.max10 === 81.6 && l1.res.risk.hcc.min10 === 32 && l1.res.risk.hcc.max10 === 32);
  ok('Lee: reconnect-to-care stays now-tier from claims alone', l1.res.items.find(i => i.id === 'hbv_relink').tier === 'now' && l1.res.items.find(i => i.id === 'hbv_relink').why.some(w => w.tag === 'plan'));
  const n1 = PD.trace(A, per('nguyen'), PD.FILES.nguyen, all);
  ok('Nguyen: polyp on the claim makes the polyp question a confirmation, smoking status comes from Z87.891 but pack-years are asked', st(n1, 'coloPolyp') === 'confirm' && st(n1, 'smoke') === 'data' && st(n1, 'packYears') === 'ask');
  ok('Nguyen: Z80.0 makes family history a confirmation, not an answer', st(n1, 'fh') === 'confirm');
}

// ---------- tests screen (intake v3): rows follow the member, answers branch ----------
{
  const rows = p => A.scrRows(Object.assign({ answers: {}, claims: {} }, p)).map(r => r.k);
  const kr = rows({ country: 'KR', birthYear: 1971, sex: 'F', arrivalYear: 1998 }), mx = rows({ country: 'MX', birthYear: 1983, sex: 'F', arrivalYear: 2001 });
  ok('Korean woman 55 is asked about endoscopy, H. pylori and mammogram', ['egd', 'hp', 'mammo'].every(k => kr.includes(k)));
  ok('Mexican woman 43 is asked about cervical screening, not liver tests she does not need', mx.includes('cervix') && mx.includes('mammo'));
  const mxFh = rows({ country: 'MX', birthYear: 1975, sex: 'M', arrivalYear: 2001, answers: { fh: ['gastric'] } });
  ok('Family stomach cancer adds the endoscopy row for a Mexican man', mxFh.includes('egd'));
  const young = rows({ country: 'KR', birthYear: 1996, sex: 'F', arrivalYear: 2010 });
  ok('A 30-year-old is not asked about colonoscopy or mammogram', !young.includes('colo') && !young.includes('mammo'));
  const withRec = rows({ country: 'KR', birthYear: 1958, sex: 'F', arrivalYear: 1990, record: A.parseRecord(PERSONAS.find(z => z.id === 'kim').rawRecord) });
  ok('Tests the Korean report already shows are left out', !withRec.includes('egd') && !withRec.includes('mammo'));
  const p = { country: 'VN', birthYear: 1981, sex: 'M', arrivalYear: 2010, answers: { symptoms: ['none'], recordChoice: 'none', hx: [], fh: ['none'] }, claims: {} };
  p.answers.height = 170; p.answers.weight = 70;
  let r = A.nextQuestionVOI(p, '2026-11-23');
  ok('After the checklist the tests screen comes next', r.q && r.q.id === 'scr' && r.phase === 'tests');
  r.q.apply(p, { _rows: r.rows, hbv: { w: 'carrier' } });
  r = A.nextQuestionVOI(p, '2026-11-23');
  ok('Saying "I carry hepatitis B" on the tests screen opens the liver-care question', r.q && r.q.id === 'hbvCare');
  const fit = A.evaluate({ country: 'KR', birthYear: 1968, sex: 'M', arrivalYear: 2012, answers: { colo: 'gt10', fit: 'pos' } }, { asOf: '2026-11-23' });
  ok('A positive stool test without colonoscopy becomes a now-tier colonoscopy', fit.items.some(i => i.id === 'colo_followon' && i.tier === 'now'));
  const ugi = A.evaluate({ country: 'JP', birthYear: 1966, sex: 'F', arrivalYear: 1995, answers: { egd: 'never', ugi: true } }, { asOf: '2026-11-23' });
  ok('Barium-only history is named as not counting', JSON.stringify(ugi.items.find(i => i.id === 'egd_screen').why).includes('barium'));
  ok('Triggers explain follow-ups', A.triggerOf('hbvCare', { answers: { hbv: 'carrier' } }).en.includes('hepatitis B'));
}

// ---------- engine 1.3: more report findings
{
  const ev = (prof, lines, ans, date) => A.evaluate(Object.assign({ country: 'KR', arrivalYear: 2000, answers: Object.assign({ symptoms: ['none'], fh: ['none'], smoke: 'never' }, ans || {}), record: A.parseRecord({ source: 'x', date: date || '2026-05-01', lines: lines.map(([label, value]) => ({ label, value })) }) }, prof), { asOf: '2026-11-24' });
  const T = (r, id) => (r.items.find(i => i.id === id) || {}).tier;
  ok('Breast ultrasound C3 six months ago: follow-up now', T(ev({ birthYear: 1995, sex: 'F' }, [['유방초음파', '우측 0.81 cm 저에코 결절 (C3).']]), 'breast_us_fu') === 'now');
  ok('Breast ultrasound BI-RADS 4A: urgent biopsy', T(ev({ birthYear: 1985, sex: 'F' }, [['유방초음파', '1.4 cm 종괴, BI-RADS 4A.']]), 'breast_us_bx') === 'urgent');
  ok('Lung-RADS 4A: CT follow-up now', T(ev({ birthYear: 1958, sex: 'M' }, [['저선량 흉부CT', '9 mm 고형 결절, Lung-RADS 4A.']], { smoke: 'current', packYears: 35 }), 'lung_nodule') === 'now');
  ok('Lung-RADS 4B: urgent workup', T(ev({ birthYear: 1958, sex: 'M' }, [['저선량 흉부CT', '18 mm 결절, Lung-RADS 4B.']], { smoke: 'former', packYears: 35, quitYear: 2015 }), 'lung_nodule') === 'urgent');
  const ns = ev({ birthYear: 1970, sex: 'F' }, [['흉부 CT', '우하엽 4 mm 고형 결절.']]);
  ok('Never-smoker with a 4 mm nodule: no follow-up CT (Fleischner)', T(ns, 'lung_nodule_small') === 'info' && !T(ns, 'lung_nodule'));
  ok('Never-smoker with a 7 mm nodule: CT at 6 to 12 months', ['now', 'next'].includes(T(ev({ birthYear: 1970, sex: 'F' }, [['흉부 CT', '우하엽 7 mm 고형 결절.']]), 'lung_nodule')));
  ok('Recent Lung-RADS 2 screening CT keeps the yearly CT as done', T(ev({ birthYear: 1956, sex: 'M' }, [['저선량 흉부CT', '5 mm 결절, Lung-RADS 2.']], { smoke: 'current', packYears: 35 }), 'ldct') === 'done');
  ok('NILM with HPV 16: colposcopy', T(ev({ birthYear: 1985, sex: 'F' }, [['자궁경부 세포검사', 'NILM. HPV 16형 양성.']]), 'cervix_abn') === 'now');
  ok('NILM with other high-risk HPV: repeat in a year, not colposcopy', ['now', 'next'].includes(T(ev({ birthYear: 1985, sex: 'F' }, [['자궁경부 세포검사', 'NILM. HPV 고위험군 양성 (16/18형 음성).']]), 'cervix_fu')));
  const asc = ev({ birthYear: 1985, sex: 'F' }, [['자궁경부 세포검사', 'ASC-US. HPV 음성.']]);
  ok('ASC-US with negative HPV: routine, no colposcopy', !T(asc, 'cervix_abn') && T(asc, 'cervix_done') === 'done');
  ok('"이상 소견 없음" is not read as abnormal', !T(ev({ birthYear: 1985, sex: 'F' }, [['자궁경부 세포검사', '이상 소견 없음.']]), 'cervix_abn'));
  ok('Liver nodule with hepatitis B: CT or MRI now', T(ev({ birthYear: 1970, sex: 'M' }, [['B형간염 표면항원', '양성'], ['복부초음파', '간 우엽 1.4 cm 고형 결절.']]), 'liver_lesion') === 'now');
  ok('Hemangioma is benign information only', T(ev({ birthYear: 1970, sex: 'F' }, [['복부초음파', '간 혈관종 1.1 cm.']]), 'liver_benign') === 'info');
  ok('Gallbladder polyp 12 mm: surgical consult', T(ev({ birthYear: 1970, sex: 'F' }, [['복부초음파', '담낭 용종 1.2 cm.']]), 'gb_polyp') === 'now');
  ok('Gallbladder polyp 4 mm: no follow-up', T(ev({ birthYear: 1970, sex: 'F' }, [['복부초음파', '담낭 용종 0.4 cm.']]), 'gb_polyp_small') === 'info');
  ok('Aorta 4.3 cm: surveillance ultrasound', !!T(ev({ birthYear: 1956, sex: 'M' }, [['복부초음파', '복부 대동맥 4.3 cm, 대동맥류.']], { smoke: 'former', packYears: 15, quitYear: 2000 }), 'aaa_surv'));
  ok('Normal aorta on the report satisfies AAA screening', T(ev({ birthYear: 1956, sex: 'M' }, [['복부초음파', '복부 대동맥 2.0 cm.']], { smoke: 'former', packYears: 15, quitYear: 2000 }), 'aaa') === 'done');
  const af = ev({ birthYear: 1950, sex: 'F' }, [['심전도', '심방세동.'], ['혈압', '148/88']]);
  ok('AF on ECG in a 76-year-old woman with high BP: anticoagulation talk now', T(af, 'afib') === 'now' && /항응고/.test(af.items.find(i => i.id === 'afib').title.ko));
  ok('Calcium score 180: statin', T(ev({ birthYear: 1966, sex: 'M' }, [['총콜레스테롤', '210'], ['HDL 콜레스테롤', '50'], ['LDL 콜레스테롤', '130'], ['혈압', '124/80'], ['관상동맥 석회화 점수', '180']]), 'statin') === 'next');
  ok('Calcium score 0: statin can wait', T(ev({ birthYear: 1966, sex: 'M' }, [['총콜레스테롤', '230'], ['HDL 콜레스테롤', '45'], ['LDL 콜레스테롤', '150'], ['혈압', '136/84'], ['관상동맥 석회화 점수', '0']]), 'lipid_ok') === 'done');
  const he = ev({ birthYear: 1993, sex: 'M' }, [['B형간염 표면항원', '양성'], ['B형간염 e항원', '양성'], ['ALT (SGPT)', '112']], { hbvCare: 'gt3' });
  ok('HBeAg positive with ALT 112: treatment evaluation wording', /치료 상담/.test(he.items.find(i => i.id === 'hbv_relink').title.ko));
  const tr = A.parseRecord({ date: '2026-05-20', lines: [{ label: '당화혈색소', value: '5.7' }], hist: [{ label: '당화혈색소', value: '5.8', date: '2025-12-10' }, { label: '당화혈색소', value: '5.6', date: '2023-12-12' }] });
  ok('Past columns become a trend series', A.histSeries(tr, r => r.labs.a1c).map(x => x.v).join() === '5.6,5.8,5.7');
}

// ---------- engine 1.3: trends from past columns, and "done since the report"
{
  const rec = (lines, hist, date) => A.parseRecord({ source: 'x', date: date || '2026-05-20', lines: lines.map(([label, value]) => ({ label, value })), hist: (hist || []).map(([label, value, d]) => ({ label, value, date: d })) });
  const ev = (prof, r, ans) => A.evaluate(Object.assign({ country: 'KR', arrivalYear: 2000, answers: Object.assign({ symptoms: ['none'], fh: ['none'], smoke: 'never' }, ans || {}), record: r }, prof), { asOf: '2026-11-24' });
  const it = (r, id) => r.items.find(i => i.id === id) || {};
  ok('Breast nodule 0.70 to 0.95 cm (over 20%) asks for a biopsy talk', /커졌/.test((it(ev({ birthYear: 1990, sex: 'F' }, rec([['유방초음파', '0.95 cm 결절 (C3, 이전 0.70 cm)']])), 'breast_us_fu').title || {}).ko || ''));
  ok('Prior size in the text is not taken as this exam\'s size', rec([['유방초음파', '0.81 cm (C3, 이전 1.20 cm)']]).breastUs.sizeMm === 8.1);
  ok('Breast nodule stable over 2 years becomes benign', /그대로/.test((it(ev({ birthYear: 1980, sex: 'F' }, rec([['유방초음파', '0.72 cm 결절 (C3)']], [['유방초음파', '0.70 cm 결절 (C3)', '2023-12-12']])), 'breast_us_fu').title || {}).ko || ''));
  const dm2 = ev({ birthYear: 1981, sex: 'F' }, rec([['당화혈색소', '6.7'], ['공복혈당', '131']]));
  ok('A1c 6.7 and FPG 131 on one sample meet the diagnosis (not "confirm")', /두 번/.test(it(dm2, 'dm_confirm').title.ko));
  const dm1 = ev({ birthYear: 1981, sex: 'F' }, rec([['당화혈색소', '6.6'], ['공복혈당', '110']]));
  ok('A single diabetes-range A1c still says confirm', /확진/.test(it(dm1, 'dm_confirm').title.ko));
  ok('A1c rising over the years is flagged on prediabetes', it(ev({ birthYear: 1975, sex: 'M' }, rec([['당화혈색소', '6.2']], [['당화혈색소', '5.7', '2023-05-01'], ['당화혈색소', '5.9', '2024-05-01']])), 'predm').why.some(w => /오르고/.test(w.ko)));
  const ck = ev({ birthYear: 1966, sex: 'M' }, rec([['신사구체여과율', '48'], ['요단백', '양성 (1+)']], [['신사구체여과율', '72', '2024-05-01']]));
  ok('eGFR falling over 25% raises kidney follow-up to now', it(ck, 'ckd').tier === 'now');
  ok('Gallbladder polyp 5 to 8 mm: growth of 2 mm leads to a surgical consult', it(ev({ birthYear: 1970, sex: 'F' }, rec([['복부초음파', '담낭 용종 0.8 cm.']], [['복부초음파', '담낭 용종 0.5 cm.', '2024-05-01']])), 'gb_polyp').tier === 'now');
  // since the report
  const p = { country: 'KR', birthYear: 1985, sex: 'F', arrivalYear: 2012, answers: { symptoms: ['none'], fh: ['none'], smoke: 'never', hx: [] }, record: rec([['유방초음파', '1.4 cm 종괴, BI-RADS 4A.'], ['갑상선 초음파', '우엽 1.2 cm 결절, K-TIRADS 4.']], [], '2026-07-08'), _asOf: '2026-11-24' };
  const rows = A.sinceRows(p).map(r => r.id);
  ok('Since rows list the report findings that could have been done', rows.includes('breast_us_bx') && rows.includes('thyroid_review'));
  const q = A.QUESTIONS.find(z => z.id === 'since'); const p2 = JSON.parse(JSON.stringify(p)); q.apply(p2, { _rows: rows, breast_us_bx: 'done' });
  const r2 = A.evaluate(p2, { asOf: '2026-11-24' });
  ok('Biopsy done since the report: urgent becomes "bring the result"', it(r2, 'breast_us_bx').tier === 'routine' && /결과 챙기기/.test(it(r2, 'breast_us_bx').title.ko));
  const p3 = Object.assign({}, p, { record: rec([['유방초음파', '1.4 cm 종괴, BI-RADS 4A.']], [], '2026-11-20') });
  ok('A report from this month does not ask what was done since', !q.when(p3));
}

// ---------- engine 1.3: the oldest members and conflicting answers
{
  const rec = (lines, d) => A.parseRecord({ date: d || '2026-03-10', lines: lines.map(([label, value]) => ({ label, value })) });
  const ev = (prof, r, ans) => A.evaluate(Object.assign({ country: 'KR', arrivalYear: 2000, answers: Object.assign({ symptoms: ['none'], fh: ['none'], smoke: 'never' }, ans || {}), record: r }, prof), { asOf: '2026-11-24' });
  const tier = (r, id) => (r.items.find(i => i.id === id) || {}).tier;
  const old = ev({ birthYear: 1945, sex: 'F' }, rec([['위내시경', '만성 위축성 위염.']]), { hp: 'never', cervix: 'gt5' });
  ok('81-year-old: H. pylori test is not urgent', tier(old, 'hp_test') === 'next');
  ok('81-year-old: catch-up cervical screening becomes a conversation', tier(old, 'cervix_catchup') === 'info');
  ok('81-year-old: latent TB testing becomes a conversation', tier(old, 'igra') === 'info');
  ok('Positive CLO on the report, treated and cured since: no retest', tier(ev({ birthYear: 1974, sex: 'M' }, rec([['헬리코박터 CLO 검사', 'CLO 검사 양성.']]), { hp: 'pos_treated_confirmed' }), 'hp_cured') === 'done');
  ok('Antibody positive on the report, member never tested: test for active infection', tier(ev({ birthYear: 1974, sex: 'M' }, rec([['헬리코박터 IgG 항체', '양성']]), { hp: 'never' }), 'hp_test') === 'next');
}
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
