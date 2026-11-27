/* Ansim engine test bench: clinical vignettes with the items a careful clinician would expect.
   Each case is checked twice:
   1. with every answer known (is the plan right?), and
   2. through the real intake, where the member only answers what the engine asks (does the short intake lose anything?).
   must: item id -> the lowest acceptable urgency (urgent < now < next < routine < info < done).
   not: items that must not appear. maxScreens: intake screens allowed (the four basics count as one screen).
   Expectations are written by the Ansim team from the cited guidelines and are waiting for physician review.
   Run: node vignettes.js            (summary)
        node vignettes.js -v         (every case) */
'use strict';
const A = require('./engine.js');
const ASOF = '2026-11-23';
const NONE = { symptoms: ['none'] };
const rec = (lines, date) => ({ source: '서울 검진센터', type: '종합건강검진', date: date || '2026-10-15', lines: lines.map(([label, value, d]) => Object.assign({ label, value }, d ? { date: d } : {})) });
const KR60M = { country: 'KR', birthYear: 1966, sex: 'M', arrivalYear: 2004 };
const KR55F = { country: 'KR', birthYear: 1971, sex: 'F', arrivalYear: 1998 };
const base = (o, a) => Object.assign({}, o, { answers: Object.assign({ symptoms: ['none'], fh: ['none'], smoke: 'never', rawFish: 'never', dm: 'no' }, a || {}) });

const V = [
  // ---------- hepatitis B
  { id: 'hbv_carrier_lapsed', note: 'Korea-born man 60, knows he carries hepatitis B, last liver test 4 years ago',
    p: base(KR60M, { hbv: 'carrier', hbvCare: 'gt3' }), must: { hbv_relink: 'now', hcc_surv: 'now' }, not: ['hbv_screen', 'hbv_vaccine'], maxScreens: 8 },
  { id: 'hbv_carrier_yearly_us', note: 'Taiwan-born woman 56, carrier, liver ultrasound once a year (should be every 6 months)',
    p: base({ country: 'TW', birthYear: 1970, sex: 'F', arrivalYear: 2000 }, { hbv: 'carrier', hbvCare: 'lt6', hbvInterval: '12m' }), must: { hcc_surv: 'next' }, not: ['hbv_screen'], maxScreens: 9 },
  { id: 'hbv_unknown_vietnam', note: 'Vietnam-born man 61, never told his hepatitis B status',
    p: base({ country: 'VN', birthYear: 1965, sex: 'M', arrivalYear: 1990 }, { hbv: 'unknown' }), must: { hbv_screen: 'now' }, not: ['hbv_vaccine'], maxScreens: 8 },
  { id: 'hbv_mother_carrier', note: 'Vietnam-born woman 36 whose mother carries hepatitis B',
    p: base({ country: 'VN', birthYear: 1990, sex: 'F', arrivalYear: 2008 }, { fh: ['hbv'], fhHbvWho: 'mother', hbv: 'unknown' }), must: { hbv_screen: 'now' }, maxScreens: 9 },
  { id: 'hbv_report_carrier', note: 'Report shows HBsAg positive (Korea-born man 59), care unknown',
    p: base({ country: 'KR', birthYear: 1967, sex: 'M', arrivalYear: 2001 }), record: rec([['B형간염 표면항원', '양성'], ['ALT (SGPT)', '42 U/L']]), must: { hcc_surv: 'now' }, not: ['hbv_screen', 'hbv_vaccine'], maxScreens: 8 },
  { id: 'hbv_report_susceptible', note: 'Report shows HBsAg and anti-HBs both negative',
    p: base(KR55F), record: rec([['B형간염 표면항원', '음성'], ['B형간염 표면항체', '음성 (2.0)']]), must: { hbv_vaccine: 'next' }, not: ['hbv_screen'], maxScreens: 8 },
  { id: 'hbv_report_core', note: 'Report shows isolated anti-HBc positive: past infection, no vaccine',
    p: base(KR60M), record: rec([['B형간염 표면항원', '음성'], ['B형간염 표면항체', '음성 (3.0)'], ['B형간염 코어항체 (anti-HBc)', '양성']]), must: { hbv_past: 'info' }, not: ['hbv_vaccine', 'hbv_screen'], maxScreens: 8 },
  // ---------- stomach
  { id: 'gim_no_biopsy', note: 'Report: intestinal metaplasia in the antrum, no biopsy; H. pylori antibody positive (Korea-born woman 68)',
    p: base({ country: 'KR', birthYear: 1958, sex: 'F', arrivalYear: 1994 }, { hp: 'pos_untreated' }), record: rec([['위내시경', '만성 위축성 위염, 장상피화생 (전정부). 조직검사 미시행.'], ['헬리코박터 IgG 항체', '양성']], '2025-09-18'), must: { gim_egd: 'now', hp_treat: 'now' }, not: ['egd_screen', 'hp_test'], maxScreens: 8 },
  { id: 'hp_treated_unconfirmed', note: 'Took H. pylori pills, never had a test of cure',
    p: base(KR55F, { hp: 'pos_treated_unconfirmed', egd: 'lt2', egdFinding: 'normal' }), must: { hp_confirm: 'next' }, not: ['hp_test'], maxScreens: 9 },
  { id: 'hp_cured', note: 'H. pylori treated and cure confirmed',
    p: base(KR55F, { hp: 'pos_treated_confirmed', egd: 'lt2', egdFinding: 'normal' }), must: { hp_cured: 'done' }, not: ['hp_test', 'hp_treat', 'hp_confirm'], maxScreens: 9 },
  { id: 'fh_gastric_two', note: 'Two relatives with stomach cancer (Korea-born woman 51)',
    p: base({ country: 'KR', birthYear: 1975, sex: 'F', arrivalYear: 2003 }, { fh: ['gastric'], fhGastricDetail: '2plus' }), must: { gc_genetics: 'next', hp_test: 'now' }, maxScreens: 9 },
  { id: 'ugi_only', note: 'Report has only a barium upper GI series, no endoscopy (Korea-born man 61)',
    p: base({ country: 'KR', birthYear: 1965, sex: 'M', arrivalYear: 1995 }), record: rec([['위장조영촬영', '만성 위염 의심']]), must: { egd_screen: 'next' }, maxScreens: 9 },
  { id: 'japan_older_woman', note: 'Japan-born woman 71, never tested for H. pylori, last endoscopy over 5 years ago',
    p: base({ country: 'JP', birthYear: 1955, sex: 'F', arrivalYear: 1980 }, { hp: 'never', egd: 'gt5', egdFinding: 'normal' }), must: { hp_test: 'next' }, maxScreens: 9 },
  { id: 'alarm_dysphagia', note: 'Trouble swallowing now',
    p: base(KR60M, { symptoms: ['dysphagia'] }), must: { gi_alarm: 'urgent' }, maxScreens: 9 },
  // ---------- liver, other infections
  { id: 'south_china_fish_npc', note: 'Guangdong-born man 56, often ate raw freshwater fish, brother had nasopharyngeal cancer',
    p: base({ country: 'CN', birthYear: 1970, sex: 'M', arrivalYear: 1999 }, { cnRegion: 'south', rawFish: 'often', fh: ['npc'] }), must: { fluke: 'next', npc: 'info' }, maxScreens: 10 },
  { id: 'philippines_tb', note: 'Philippines-born man 64, arrived 2015, never had a TB blood test',
    p: base({ country: 'PH', birthYear: 1962, sex: 'M', arrivalYear: 2015 }, { tb: 'unknown' }), must: { igra: 'next' }, maxScreens: 9 },
  { id: 'cough_tb', note: 'Cough for more than three weeks (Philippines-born)',
    p: base({ country: 'PH', birthYear: 1962, sex: 'M', arrivalYear: 2015 }, { symptoms: ['cough'] }), must: { tb_symptoms: 'urgent' }, maxScreens: 9 },
  { id: 'mexico_chagas', note: 'Mexico-born woman 43',
    p: base({ country: 'MX', birthYear: 1983, sex: 'F', arrivalYear: 2001 }, { height: 160, weight: 74, dm: 'unknown' }), must: { chagas: 'routine', dm_screen: 'next' }, not: ['egd_screen', 'fluke'], maxScreens: 9 },
  // ---------- metabolic, heart
  { id: 'south_asian_bmi24', note: 'India-born man 48, BMI 24 (diabetes screening starts at 23 for Asian Americans)',
    p: base({ country: 'IN', birthYear: 1978, sex: 'M', arrivalYear: 2006 }, { height: 175, weight: 74, dm: 'unknown' }), must: { dm_screen: 'next', lpa: 'next' }, maxScreens: 9 },
  { id: 'dm_known', note: 'Already has diabetes',
    p: base(KR60M, { dm: 'dm' }), not: ['dm_screen'], maxScreens: 9 },
  { id: 'report_bp_high', note: 'Report blood pressure 168/102',
    p: base(KR60M), record: rec([['혈압', '168/102 mmHg']]), must: { bp_high: 'now' }, maxScreens: 9 },
  { id: 'report_ldl190', note: 'Report LDL 196',
    p: base(KR55F), record: rec([['총콜레스테롤', '285 mg/dL'], ['HDL 콜레스테롤', '50 mg/dL'], ['LDL 콜레스테롤', '196 mg/dL'], ['혈압', '124/78 mmHg']]), must: { ldl190: 'now' }, maxScreens: 9 },
  { id: 'report_anemia', note: 'Report hemoglobin 10.4 in a woman',
    p: base(KR55F), record: rec([['혈색소', '10.4 g/dL']]), must: { anemia: 'next' }, maxScreens: 9 },
  { id: 'report_ckd', note: 'Report eGFR 52',
    p: base(KR60M), record: rec([['신사구체여과율', '52 mL/min/1.73m²']]), must: { ckd: 'next' }, maxScreens: 9 },
  // ---------- report-only markers
  { id: 'report_afp_high', note: 'Report AFP 25',
    p: base(KR60M), record: rec([['AFP', '25 ng/mL']]), must: { afp_high: 'now' }, not: ['tm_normal'], maxScreens: 9 },
  { id: 'report_tm_normal', note: 'Report tumor markers all normal: say so and do not repeat',
    p: base(KR55F), record: rec([['AFP', '2.1 ng/mL'], ['CEA', '1.4 ng/mL']]), must: { tm_normal: 'info' }, not: ['afp_high', 'afp_recheck', 'cea_high'], maxScreens: 9 },
  { id: 'report_tsh_high', note: 'Report TSH 12',
    p: base(KR55F), record: rec([['TSH', '12.0 uIU/mL']]), must: { tsh_high: 'next' }, maxScreens: 9 },
  { id: 'report_thyroid_tirads4', note: 'Report thyroid nodule 2.1 cm, K-TIRADS 4',
    p: base(KR55F), record: rec([['갑상선 초음파', '좌엽 결절 2.1 cm, K-TIRADS 4']]), must: { thyroid_review: 'next' }, maxScreens: 9 },
  { id: 'report_fit_positive', note: 'Report fecal blood test positive, no colonoscopy since',
    p: base(KR60M), record: rec([['분변잠혈', '양성']]), must: { colo_followon: 'now' }, not: ['crc_due'], maxScreens: 9 },
  { id: 'report_dense_breast', note: 'Report mammogram dense (D), BI-RADS 1',
    p: base({ country: 'KR', birthYear: 1974, sex: 'F', arrivalYear: 2005 }), record: rec([['유방촬영술', '치밀유방 (D), BI-RADS 1']]), must: { dense: 'info' }, not: ['mammo_due'], maxScreens: 9 },
  // ---------- cancer screening by age and history
  { id: 'smoker_ldct', note: 'Korea-born man 66, smokes, 35 pack-years',
    p: base({ country: 'KR', birthYear: 1960, sex: 'M', arrivalYear: 1990 }, { smoke: 'current', packYears: 35 }), must: { ldct: 'next', quit: 'next' }, maxScreens: 10 },
  { id: 'former_smoker_long_ago', note: 'Quit 26 years ago: no lung CT',
    p: base({ country: 'KR', birthYear: 1960, sex: 'M', arrivalYear: 1990 }, { smoke: 'former', packYears: 25, quitYear: 2000 }), not: ['ldct', 'ldct_tw'], maxScreens: 10 },
  { id: 'fh_crc_young', note: 'Parent had colon cancer before 50 (Korea-born man 42)',
    p: base({ country: 'KR', birthYear: 1984, sex: 'M', arrivalYear: 2010 }, { fh: ['crc'], fhCrcDetail: 'lt50', colo: 'gt10' }), must: { crc_due: 'next' }, maxScreens: 9 },
  { id: 'colonoscopy_recent_clean', note: 'Clean colonoscopy 3 years ago',
    p: base(KR60M, { colo: 'lt5', coloPolyp: 'none' }), not: ['crc_due'], maxScreens: 9 },
  { id: 'over_75_no_routine_egd', note: 'Korea-born man 80: no screening endoscopy, no routine colonoscopy',
    p: base({ country: 'KR', birthYear: 1946, sex: 'M', arrivalYear: 1980 }, { colo: 'lt5', coloPolyp: 'none' }), not: ['egd_screen', 'crc_due'], maxScreens: 9 },
  { id: 'woman_65_bone', note: 'Korea-born woman 66, no bone density test',
    p: base({ country: 'KR', birthYear: 1960, sex: 'F', arrivalYear: 1992 }), must: { dxa: 'next' }, maxScreens: 9 },
  { id: 'man_aaa', note: 'Korea-born man 69 who used to smoke: one aortic ultrasound',
    p: base({ country: 'KR', birthYear: 1957, sex: 'M', arrivalYear: 1985 }, { smoke: 'former', packYears: 10, quitYear: 2000 }), must: { aaa: 'routine' }, maxScreens: 10 },
  { id: 'us_born_korean', note: 'US-born Korean American woman 35: no immigrant-specific tests',
    p: base({ country: 'US_ASIAN', birthYear: 1991, sex: 'F' }), not: ['egd_screen', 'igra', 'fluke', 'chagas'], maxScreens: 8 },
  { id: 'young_korean_vaccine_era', note: 'Korea-born woman 30 who came at 14: hepatitis B only routine',
    p: base({ country: 'KR', birthYear: 1996, sex: 'F', arrivalYear: 2010 }, { cervix: 'gt5' }), must: { cervix_due: 'next' }, not: ['hcc_surv', 'egd_screen'], maxScreens: 9 },
  // ---------- past tests told on the tests screen (intake v3): the answer changes the plan and the next question
  { id: 'fit_positive_no_colo', note: 'Korea-born man 58: stool test positive in Korea, never had the colonoscopy',
    p: base({ country: 'KR', birthYear: 1968, sex: 'M', arrivalYear: 2012 }, { colo: 'gt10', fit: 'pos' }), must: { colo_followon: 'now' }, maxScreens: 9 },
  { id: 'fit_normal_this_year', note: 'Mexico-born woman 52, normal stool test this year: colorectal screening is up to date',
    p: base({ country: 'MX', birthYear: 1974, sex: 'F', arrivalYear: 2001 }, { colo: 'gt10', fit: 'neg1', mammo: 'lt2', cervix: 'lt3' }), must: { crc_done: 'done' }, not: ['crc_due'], maxScreens: 9 },
  { id: 'barium_only_japan', note: 'Japan-born woman 60 who only had barium X-rays: they do not count as endoscopy',
    p: base({ country: 'JP', birthYear: 1966, sex: 'F', arrivalYear: 1995 }, { egd: 'never', ugi: true }), must: { egd_screen: 'routine' }, maxScreens: 9 },
  { id: 'breast_ultrasound_only', note: 'Korea-born woman 50 with breast ultrasound only: mammogram still needed',
    p: base({ country: 'KR', birthYear: 1976, sex: 'F', arrivalYear: 2008 }, { mammo: 'never', breastUs: true }), must: { mammo_us_only: 'next' }, maxScreens: 9 },
  { id: 'mammo_abnormal_followup', note: 'China-born woman 52 told to get more tests after a mammogram',
    p: base({ country: 'CN', birthYear: 1974, sex: 'F', arrivalYear: 2003 }, { mammo: 'lt2', mammoAbn: true }), must: { mammo_abn_ans: 'now' }, maxScreens: 10 },
  { id: 'recent_normal_a1c', note: 'Korea-born man 48, BMI 25, normal A1c last year: no repeat test yet',
    p: base({ country: 'KR', birthYear: 1978, sex: 'M', arrivalYear: 2006 }, { dm: 'no', dmTest: 'lt1', height: 172, weight: 74 }), must: { dm_done: 'done' }, not: ['dm_screen'], maxScreens: 9 },
  { id: 'hcv_positive_untreated', note: 'Vietnam-born man 60, hepatitis C antibody positive years ago, never treated',
    p: base({ country: 'VN', birthYear: 1966, sex: 'M', arrivalYear: 1992 }, { hcvAns: 'pos' }), must: { hcv_rna: 'now' }, maxScreens: 11 },
  { id: 'osteoporosis_told', note: 'Japan-born woman 70 told she has osteoporosis',
    p: base({ country: 'JP', birthYear: 1956, sex: 'F', arrivalYear: 1980 }, { dxaAns: 'gt2', dxaRes: 'osteoporosis' }), must: { osteo_tx: 'next' }, maxScreens: 10 },
  { id: 'lung_nodule_followup', note: 'Korea-born man 62, 30 pack-years, CT last year flagged a nodule',
    p: base({ country: 'KR', birthYear: 1964, sex: 'M', arrivalYear: 1999 }, { smoke: 'current', packYears: 35, ldctAns: 'lt1', ldctRes: 'nodule' }), must: { ldct: 'now', quit: 'next' }, maxScreens: 12 },
  { id: 'breast_fh_young', note: 'Korea-born woman 35 whose mother had breast cancer at 44',
    p: base({ country: 'KR', birthYear: 1991, sex: 'F', arrivalYear: 2015 }, { fh: ['breast'], fhBreastDetail: '1young' }), must: { brca: 'next', mammo_early: 'next' }, maxScreens: 10 },
  { id: 'prostate_fh', note: 'China-born man 46 whose father had prostate cancer: PSA talk from 40 to 45',
    p: base({ country: 'CN', birthYear: 1980, sex: 'M', arrivalYear: 2008, }, { fh: ['prostate'], cnRegion: 'north' }), must: { psa_discuss: 'info' }, maxScreens: 10 },
  { id: 'hbv_carrier_from_tests', note: 'Vietnam-born man 45 who says on the tests screen he carries hepatitis B: liver care and ultrasound follow',
    p: base({ country: 'VN', birthYear: 1981, sex: 'M', arrivalYear: 2010 }, { hbv: 'carrier', hbvCare: 'gt3' }), must: { hbv_relink: 'now', hcc_surv: 'now' }, maxScreens: 11 }
];

/* ---------------- runner ---------------- */
const R = A.TIER_RANK;
const items = res => Object.fromEntries(res.items.map(i => [i.id, i.tier]));
// asks: items the plan screen will confirm with one tap (\"이미 받으셨어요?\"), allowed in the short intake
function check(got, v, asks) {
  const errs = [];
  for (const [id, t] of Object.entries(v.must || {})) {
    if (!got[id]) errs.push(`missing ${id} (want ${t} or more urgent)`);
    else if (R[got[id]] > R[t]) errs.push(`${id} is ${got[id]}, want ${t}`);
  }
  for (const id of v.not || []) if (got[id] && got[id] !== 'done' && got[id] !== 'info' && !(asks && asks[id])) errs.push(`should not have ${id} (${got[id]})`);
  return errs;
}
const BASICS = new Set(['country', 'birthYear', 'sex', 'arrivalYear', 'bmi']);
function intake(v) {
  const truth = v.p, p = { answers: {}, claims: {}, plan: truth.plan || 'MA' };
  if (v.record) p.record = A.parseRecord(v.record);
  const ans = q => {
    if (q.id === 'bmi') return { height: truth.answers.height || 160, weight: truth.answers.weight || 58 };
    if (BASICS.has(q.id)) return truth[q.id];
    if (q.id === 'record') return v.record ? 'upload' : 'none';
    if (q.id === 'hx') return A.hxFromAnswers(truth.answers);
    if (q.id === 'scr') return A.scrFromAnswers(A.scrRows(p), truth.answers);
    if (q.id === 'bmi') return { height: truth.answers.height || 160, weight: truth.answers.weight || 58 };
    const x = truth.answers[q.id]; return x !== undefined ? x : (q.type === 'multi' ? ['none'] : 'unknown');
  };
  const asked = []; let r, g = 0;
  while ((r = A.nextQuestionVOI(p, ASOF)) && r.q && g++ < 40) { asked.push(r.q.id); r.q.apply(p, ans(r.q)); }
  const screens = asked.filter(id => !BASICS.has(id)).length + (asked.some(id => BASICS.has(id)) ? 1 : 0);
  return { asked, screens, res: A.evaluate(p, { asOf: ASOF }) };
}
function run(verbose) {
  const out = { cases: V.length, planOk: 0, intakeOk: 0, screens: 0, extra: 0, fails: [] };
  for (const v of V) {
    const full = A.evaluate(Object.assign({}, v.p, v.record ? { record: A.parseRecord(v.record) } : {}), { asOf: ASOF });
    const e1 = check(items(full), v);
    const I = intake(v), asks = Object.fromEntries(I.res.items.filter(i => i.ask).map(i => [i.id, i.ask])), e2 = check(items(I.res), v, asks);
    const T = items(full), G = items(I.res);
    const extra = Object.keys(G).filter(k => ['urgent', 'now', 'next'].includes(G[k]) && !T[k]);
    const confirm = Object.keys(G).filter(k => asks[k] && ['now', 'next'].includes(G[k]) && (!T[k] || T[k] === 'done'));
    if (I.screens > (v.maxScreens || 99)) e2.push(`${I.screens} screens, max ${v.maxScreens}`);
    if (!e1.length) out.planOk++; else out.fails.push(`[plan] ${v.id}: ${e1.join('; ')}`);
    if (!e2.length) out.intakeOk++; else out.fails.push(`[intake] ${v.id}: ${e2.join('; ')}`);
    out.screens += I.screens; out.extra += extra.length; out.confirm = (out.confirm || 0) + confirm.length;
    if (verbose) console.log(`${(e1.length || e2.length) ? 'FAIL' : 'ok  '} ${v.id.padEnd(26)} ${String(I.screens).padStart(2)} screens  ${I.asked.filter(id => !BASICS.has(id)).join(' ')}${extra.length ? '  | also suggests ' + extra.join(',') : ''}`);
  }
  out.avgScreens = +(out.screens / V.length).toFixed(1);
  return out;
}
if (require.main === module) {
  const o = run(process.argv.includes('-v'));
  console.log(`\n${o.cases} vignettes: plan correct ${o.planOk}/${o.cases}, short intake keeps it ${o.intakeOk}/${o.cases}, average ${o.avgScreens} screens, ${o.confirm || 0} items left for a one-tap check on the plan screen`);
  o.fails.forEach(f => console.log('  ' + f));
  process.exit(o.fails.length ? 1 : 0);
}
module.exports = { V, run };
