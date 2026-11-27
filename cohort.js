/* Synthetic cohort for the insurer console. Deterministic (seeded). Every member is fictional.
   Rates are illustrative assumptions for a Korean-American medical group, labeled as such in the UI. */
(function (root) {
'use strict';
function rng(seed) { let s = seed % 2147483647; if (s <= 0) s += 2147483646; return () => (s = s * 16807 % 2147483647) / 2147483647; }
function pick(r, arr) { return arr[Math.floor(r() * arr.length)]; }
function wpick(r, pairs) { const t = pairs.reduce((a, p) => a + p[1], 0); let x = r() * t; for (const [v, w] of pairs) { if ((x -= w) <= 0) return v; } return pairs[pairs.length - 1][0]; }
function norm(r, m, sd) { let u = 0, v = 0; while (!u) u = r(); while (!v) v = r(); return m + sd * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }

const MIX = [['KR', 78], ['CN', 6], ['TW', 4], ['VN', 4], ['PH', 3], ['JP', 2], ['MX', 2], ['IN', 1]];
const NAMES = {
  KR: { fam: ['Kim', 'Lee', 'Park', 'Choi', 'Jung', 'Kang', 'Cho', 'Yoon', 'Jang', 'Lim', 'Han', 'Oh', 'Seo', 'Shin', 'Kwon', 'Hwang', 'Ahn', 'Song', 'Yoo', 'Hong'], given: ['Soonja', 'Youngsook', 'Jungja', 'Myungsook', 'Okja', 'Kyungja', 'Jungsook', 'Youngja', 'Sunhee', 'Mija', 'Youngho', 'Jungsoo', 'Sangchul', 'Kwangsoo', 'Youngsoo', 'Byungho', 'Dongsoo', 'Seungho', 'Jaehoon', 'Minsoo'] },
  CN: { fam: ['Chen', 'Wang', 'Li', 'Zhang', 'Liu', 'Huang', 'Wu', 'Zhou', 'Lin', 'Ho'], given: ['Meiling', 'Xiulan', 'Guiying', 'Lihua', 'Yan', 'Wei', 'Jianguo', 'Ming', 'Hong', 'Jun'] },
  TW: { fam: ['Lin', 'Chen', 'Huang', 'Chang', 'Lee', 'Wang', 'Wu', 'Tsai'], given: ['Shu-fen', 'Mei-hua', 'Chun-mei', 'Ya-ting', 'Chih-ming', 'Chien-hung', 'Wen-hsiung'] },
  VN: { fam: ['Nguyen', 'Tran', 'Le', 'Pham', 'Huynh', 'Vo', 'Dang'], given: ['Lan', 'Thu', 'Hoa', 'Mai', 'Minh', 'Hung', 'Dung', 'Tuan'] },
  PH: { fam: ['Santos', 'Reyes', 'Cruz', 'Bautista', 'Garcia', 'Mendoza'], given: ['Maria', 'Rosario', 'Teresita', 'Jose', 'Eduardo', 'Ramon'] },
  JP: { fam: ['Tanaka', 'Suzuki', 'Sato', 'Yamamoto', 'Watanabe', 'Ito'], given: ['Yumiko', 'Keiko', 'Kazuko', 'Michiko', 'Hiroshi', 'Takeshi'] },
  MX: { fam: ['Gonzalez', 'Hernandez', 'Lopez', 'Martinez', 'Rodriguez', 'Perez'], given: ['Maria', 'Guadalupe', 'Rosa', 'Carmen', 'Juan', 'Jose'] },
  IN: { fam: ['Patel', 'Shah', 'Singh', 'Kumar', 'Reddy'], given: ['Priya', 'Sunita', 'Lakshmi', 'Rajesh', 'Anil', 'Vijay'] }
};
const HBV_CHRONIC = { KR: { high: 0.045, mid: 0.02, low: 0.003 }, CN: { high: 0.10, mid: 0.04, low: 0.005 }, TW: { high: 0.12, mid: 0.05, low: 0.005 }, VN: { high: 0.12, mid: 0.06, low: 0.01 }, PH: { high: 0.07, mid: 0.03, low: 0.005 }, IN: { high: 0.03, mid: 0.03, low: 0.005 }, JP: { high: 0.006, mid: 0.006, low: 0.006 }, MX: { high: 0.005, mid: 0.005, low: 0.005 } };
const FH = { gastric: { KR: .12, JP: .10, CN: .08, VN: .06, d: .03 }, liver: { KR: .06, CN: .07, VN: .08, TW: .06, d: .02 }, hbv: { KR: .08, CN: .10, VN: .12, TW: .10, PH: .06, d: .02 }, crc: { d: .07 }, breast: { d: .06 }, lung: { TW: .07, d: .06 }, npc: { CN: .03, d: 0 }, dm: { MX: .40, IN: .35, d: .25 }, cvd: { IN: .18, d: .10 } };

const PLAN_SHIFT = { CN: 0.45, TW: 0.4, VN: 1.5, PH: 1.7 };
function planShift(c, by) { if (c === 'KR') return by < 1960 ? 0.55 : by <= 1983 ? 1.35 : 1; return PLAN_SHIFT[c] || 1; }
function cohortLevel(A, c, by) { const C = A.COUNTRIES[c]; const h = C.hbv.cohorts.find(z => by <= z[0]) || C.hbv.cohorts[C.hbv.cohorts.length - 1]; return h[1]; }

function makeRecord(r, m, chronic, gimP) {
  const lines = [];
  const L = (label, value, date) => lines.push(date ? { label, value, date } : { label, value });
  const h = m.sex === 'F' ? norm(r, 155, 5) : norm(r, 168, 6);
  const bmi = Math.max(17, norm(r, 23.9, 2.8));
  const w = bmi * (h / 100) ** 2;
  L('키', h.toFixed(1) + ' cm'); L('몸무게', w.toFixed(1) + ' kg');
  const sbp = Math.round(norm(r, 132, 14)), dbp = Math.round(sbp * 0.6 + norm(r, 2, 6));
  L('혈압', `${sbp}/${dbp} mmHg`);
  const a1c = Math.max(4.8, norm(r, 5.9, 0.5)); L('당화혈색소', a1c.toFixed(1) + ' %');
  L('공복혈당', Math.round(60 + a1c * 8 + norm(r, 0, 8)) + ' mg/dL');
  const tc = Math.round(norm(r, 205, 35)), hdl = Math.round(norm(r, m.sex === 'F' ? 56 : 47, 11)), ldl = Math.max(50, Math.round(tc - hdl - norm(r, 26, 8)));
  L('총콜레스테롤', tc + ' mg/dL'); L('HDL 콜레스테롤', hdl + ' mg/dL'); L('LDL 콜레스테롤', ldl + ' mg/dL');
  L('AST (SGOT)', Math.round(norm(r, 26, 7)) + ' U/L'); L('ALT (SGPT)', Math.max(8, Math.round(norm(r, 24, 9))) + ' U/L'); L('혈소판', Math.round(norm(r, 230, 50)) + ' ×10³/μL');
  L('혈색소', norm(r, m.sex === 'F' ? 12.9 : 14.4, 1.1).toFixed(1) + ' g/dL');
  L('신사구체여과율', Math.round(norm(r, 78, 14)) + ' mL/min/1.73m²');
  L('요단백', r() < 0.05 ? '1+' : '음성');
  L('B형간염 표면항원', chronic ? '양성' : '음성');
  if (!chronic) { const ab = r() < 0.55 ? norm(r, 120, 80) : r() * 9; L('B형간염 표면항체', ab >= 10 ? `양성 (${Math.round(ab)} mIU/mL)` : `음성 (${ab.toFixed(1)} mIU/mL)`); }
  L('C형간염 항체', r() < 0.008 ? '양성' : '음성');
  if (r() < 0.8) L('헬리코박터 IgG 항체', r() < 0.48 ? '양성' : '음성');
  const yr = 2024 + (r() < 0.5 ? 1 : 0), mo = 1 + Math.floor(r() * 12);
  const date = `${yr}-${String(mo).padStart(2, '0')}-${String(1 + Math.floor(r() * 27)).padStart(2, '0')}`;
  const eg = r();
  if (eg < 0.9) L('위내시경', eg < gimP ? '만성 위축성 위염, 장상피화생 (전정부). 조직검사 미시행.' : eg < gimP + 0.22 ? '만성 위축성 위염.' : eg < gimP + 0.3 ? '미란성 위염.' : '이상 소견 없음.');
  if (r() < 0.3) L('복부초음파', r() < 0.8 ? '경도 지방간' : '중등도 지방간');
  if (r() < 0.25) L('갑상선 초음파', `결절 ${(0.4 + r() * 1.3).toFixed(1)} cm, K-TIRADS ${r() < 0.85 ? 3 : 4}`);
  if (m.sex === 'F' && r() < 0.85) L('유방촬영술', `${r() < 0.6 ? '치밀유방 (C), ' : ''}BI-RADS ${r() < 0.03 ? 3 : r() < 0.5 ? 1 : 2}`);
  if (m.sex === 'F' && r() < 0.7) L('자궁경부 세포검사', '음성');
  L('흉부 X선', r() < 0.03 ? '우상엽 섬유화 (결핵 흔적)' : '정상');
  if (m.sex === 'F' && r() < 0.6) L('골밀도', `요추 T-score ${norm(r, -1.6, 0.9).toFixed(1)}`, `${yr - 1}-${String(mo).padStart(2, '0')}-10`);
  if (r() < 0.55) { const cy = 2016 + Math.floor(r() * 9); const k = r(); L('대장내시경', k < 0.55 ? '이상 소견 없음' : k < 0.88 ? `관상선종 ${1 + Math.floor(r() * 2)}개 (${3 + Math.floor(r() * 6)} mm) 절제` : `관상선종 ${3 + Math.floor(r() * 2)}개 절제`, `${cy}-0${1 + Math.floor(r() * 9)}-15`); }
  else if (r() < 0.6) L('분변잠혈검사', r() < 0.06 ? '양성' : '음성');
  return { source: '서울 검진센터 (합성)', type: '종합건강검진', date, lines };
}

function generate(A, n, seed) {
  const r = rng(seed || 20261123);
  const out = [];
  for (let i = 0; i < n; i++) {
    const c = wpick(r, MIX);
    const sex = r() < 0.56 ? 'F' : 'M';
    const age = r() < 0.18 ? 45 + Math.floor(r() * 20) : Math.min(94, 65 + Math.floor(Math.abs(norm(r, 0, 9))));
    const birthYear = 2026 - age;
    const arrivalYear = Math.min(2024, birthYear + 18 + Math.floor(r() * 35));
    const nm = NAMES[c];
    const half = Math.ceil(nm.given.length / 2), gl = sex === 'F' ? nm.given.slice(0, half) : nm.given.slice(half);
    const m = { id: 'PH-' + (104000 + i * 7 + Math.floor(r() * 7)), name: `${pick(r, nm.fam)}, ${pick(r, gl.length ? gl : nm.given)}`, country: c, birthYear, birthMonth: 1 + Math.floor(r() * 12), sex, arrivalYear, plan: age >= 65 ? 'MA' : 'EMP', answers: {}, claims: {} };
    const lvl = cohortLevel(A, c, birthYear);
    const fh = [];
    for (const k of Object.keys(FH)) { const p = FH[k][c] != null ? FH[k][c] : FH[k].d; if (r() < p) fh.push(k); }
    if (fh.includes('npc') && c !== 'CN') fh.splice(fh.indexOf('npc'), 1);
    const a = m.answers;
    a.fh = fh.length ? fh : ['none'];
    if (fh.includes('gastric')) a.fhGastricDetail = wpick(r, [['1old', 80], ['1young', 10], ['2plus', 10]]);
    if (fh.includes('crc')) a.fhCrcDetail = wpick(r, [['ge60', 60], ['50to59', 20], ['lt50', 10], ['2plus', 10]]);
    if (fh.includes('hbv')) a.fhHbvWho = wpick(r, [['mother', 35], ['sibling', 40], ['other', 25]]);
    let pHbv = HBV_CHRONIC[c][lvl];
    const od = q => q / (1 - q), un = o => o / (1 + o);
    if (a.fhHbvWho === 'mother') pHbv = Math.max(pHbv, lvl === 'high' ? 0.27 : 0.06);
    if (a.fhHbvWho === 'sibling') pHbv = un(od(pHbv) * 4.5);
    if (fh.includes('liver')) pHbv = un(od(pHbv) * 1.8);
    // the plan's true rates differ from the home-country surveys the engine starts from (synthetic, deliberately misspecified)
    pHbv = Math.min(0.6, pHbv * planShift(c, birthYear));
    const chronic = r() < pHbv;
    if (c === 'CN') a.cnRegion = wpick(r, [['south', 45], ['southother', 20], ['north', 30], ['unknown', 5]]);
    const hasRecord = c === 'KR' && r() < 0.32;
    const knowsChronic = chronic && r() < 0.4; // CDC: about two-thirds of people with chronic HBV are unaware
    if (hasRecord) { m.rawRecord = makeRecord(r, m, chronic, ['KR', 'JP'].includes(c) ? 0.14 : 0.08); a.recordChoice = 'upload'; }
    else {
      if (c === 'KR') a.recordChoice = 'none';
      a.hbv = chronic ? (knowsChronic ? 'carrier' : 'unknown') : wpick(r, [['immune', 25], ['negative', 12], ['unknown', 63]]);
      a.egd = wpick(r, c === 'KR' ? [['lt2', 30], ['2to5', 20], ['gt5', 20], ['never', 30]] : [['lt2', 12], ['2to5', 12], ['gt5', 16], ['never', 60]]);
      if (a.egd !== 'never') a.egdFinding = wpick(r, [['gim', 10], ['atrophic', 16], ['normal', 56], ['unknown', 18]]);
      a.colo = wpick(r, [['lt5', 32], ['5to10', 24], ['gt10', 44]]);
      if (a.colo !== 'gt10') a.coloPolyp = wpick(r, [['none', 55], ['small', 30], ['many', 8], ['unknown', 7]]);
      const bmi = Math.max(17, norm(r, c === 'MX' ? 29 : c === 'IN' ? 25.5 : 23.9, c === 'MX' ? 4 : 2.8));
      a.height = sex === 'F' ? 155 : 168; a.weight = Math.round(bmi * (a.height / 100) ** 2);
      a.dm = wpick(r, [['dm', 22], ['pre', 22], ['no', 38], ['unknown', 18]]);
      if (sex === 'F') { a.mammo = wpick(r, [['lt2', 55], ['gt2', 30], ['never', 15]]); a.cervix = age > 65 ? wpick(r, [['adequate', 58], ['inadequate', 32], ['hyst', 10]]) : wpick(r, [['lt3', 50], ['3to5', 20], ['gt5', 25], ['hyst', 5]]); }
    }
    if (chronic && (knowsChronic || (hasRecord))) { a.hbvCare = wpick(r, [['lt6', 22], ['6to12', 18], ['1to3', 25], ['gt3', 35]]); if (['lt6', '6to12'].includes(a.hbvCare)) a.hbvInterval = wpick(r, [['6m', 45], ['12m', 45], ['irregular', 10]]); }
    a.hp = wpick(r, [['never', 52], ['neg', 12], ['pos_untreated', 7], ['pos_treated_unconfirmed', 13], ['pos_treated_confirmed', 9], ['unknown', 7]]);
    a.smoke = sex === 'M' ? wpick(r, [['never', 42], ['former', 38], ['current', 20]]) : wpick(r, [['never', 92], ['former', 5], ['current', 3]]);
    if (a.smoke !== 'never') { a.packYears = wpick(r, [[5, 25], [15, 25], [25, 28], [35, 22]]); if (a.smoke === 'former') a.quitYear = 1990 + Math.floor(r() * 35); }
    a.symptoms = r() < 0.988 ? ['none'] : [wpick(r, [['dysphagia', 3], ['weightloss', 3], ['gibleed', 2], ['cough', 2], ['jaundice', 1]])];
    if (A.COUNTRIES[c].fluke) a.rawFish = wpick(r, [['often', 6], ['sometimes', 19], ['never', 75]]);
    a.tb = arrivalYear >= 2019 ? wpick(r, [['neg', 80], ['pos_treated', 12], ['unknown', 8]]) : wpick(r, [['neg', 12], ['pos_treated', 5], ['pos_untreated', 3], ['unknown', 80]]);
    m.claims = { bmi: a.weight ? Math.round(a.weight / (a.height / 100) ** 2 * 10) / 10 : null, smoke: a.smoke, packYears: a.packYears, hbvDx: chronic && knowsChronic && r() < 0.6, lastLiverTestMonths: chronic ? Math.floor(r() * 60) : null, colonoscopy: r() < 0.25 ? `${2017 + Math.floor(r() * 8)}-06-01` : null, mammogram: sex === 'F' && r() < 0.4 ? `${2023 + Math.floor(r() * 3)}-03-01` : null };
    // outreach status: illustrative pilot targets at day 90
    const s = r();
    m.status = s < 0.18 ? 'not_reached' : s < 0.38 ? 'contacted' : 'intake';
    m.truth = { hbvChronic: chronic };
    out.push(m);
  }
  return out;
}

// Prior probability of a positive result for the three highest-yield tests, from published prevalence by country and birth cohort.
// These are model priors to rank outreach; Bridge outcomes recalibrate them.
function priors(A, m, res) {
  const C = A.COUNTRIES[m.country];
  const lv = res.profile.hbvCohort;
  const fhM = m.answers.fhHbvWho === 'mother';
  const hbvP = C.hbv.prev == null ? 0 : Math.min(0.35, (C.hbv.prev / 100) * ({ high: 1.1, mid: 0.5, low: 0.1 }[lv]) * (fhM ? 6 : 1));
  const hpP = { high: 0.5, mid: 0.33, low: 0.15 }[res.profile.hpCohort] || 0.3;
  const tbP = C.tb.rate >= 100 ? 0.3 : C.tb.rate >= 20 ? 0.18 : 0.1;
  return { hbv: hbvP, hp: hpP, ltbi: tbP };
}

// ---------- targeting: who to call first ----------
// Ground truth exists only in this synthetic cohort. It is generated with different base rates from the engine's literature priors,
// so the engine is deliberately misspecified, as it would be on day one with a real plan.
const LTBI_TRUE = { KR: 0.85, CN: 1.3, TW: 1.0, VN: 1.15, PH: 1.1, JP: 1.35, IN: 1.1, MX: 0.9 };
function assignTruth(A, ms, res, seed) {
  const r = rng(seed || 99);
  // a different world model from the engine's: exposure years times the country's TB rate in the member's childhood decade, with noise
  ms.forEach(m => {
    const C = A.COUNTRIES[m.country]; if (!C || !C.tb || C.usBorn) { m.truth.ltbi = false; return; }
    const yrs = Math.max(0, Math.min(m.arrivalYear || 2026, 2026) - m.birthYear);
    const childRate = C.tb.rate * Math.exp(0.045 * Math.max(0, 2020 - (m.birthYear + 10)));
    const lam = 0.0008 * Math.sqrt(childRate) * (LTBI_TRUE[m.country] || 1) * (0.6 + 0.8 * r());
    m.truth.ltbi = r() < 0.85 * (1 - Math.exp(-lam * yrs));
  });
}
function auc(scores, labels) {
  const idx = scores.map((s, i) => i).sort((a, b) => scores[a] - scores[b]);
  let rank = 0, pos = 0, sumR = 0; const n = scores.length;
  for (let k = 0; k < n; ) { let j = k; while (j + 1 < n && scores[idx[j + 1]] === scores[idx[k]]) j++; const avg = (k + j) / 2 + 1; for (let t = k; t <= j; t++) { if (labels[idx[t]]) { sumR += avg; pos++; } } k = j + 1; }
  const neg = n - pos; return pos && neg ? (sumR - pos * (pos + 1) / 2) / (pos * neg) : 0.5;
}
function gains(scores, labels, steps) {
  const idx = scores.map((s, i) => i).sort((a, b) => scores[b] - scores[a]);
  const total = labels.filter(Boolean).length || 1; const out = []; let found = 0, k = 0;
  for (let s = 0; s <= steps; s++) { const upto = Math.round(idx.length * s / steps); while (k < upto) { if (labels[idx[k]]) found++; k++; } out.push(found / total); }
  return out;
}
function hbvUnknown(m, r) { return r.risk.hbv && !r.risk.hbv.known && !(m.claims && m.claims.hbvDx); }
function targeting(A, ms, res, which, alt) {
  const sel = []; ms.forEach((m, i) => { if (which === 'hbv' ? hbvUnknown(m, res[i]) : (res[i].risk.ltbi && !res[i].risk.ltbi.known)) sel.push(i); });
  const labels = sel.map(i => which === 'hbv' ? ms[i].truth.hbvChronic : ms[i].truth.ltbi);
  const ansim = sel.map(i => which === 'hbv' ? res[i].risk.hbv.prior : res[i].risk.ltbi.prior);
  const tuned = alt ? sel.map(i => which === 'hbv' ? alt[i].risk.hbv.prior : alt[i].risk.ltbi.prior) : null;
  const oldest = sel.map(i => 2026 - ms[i].birthYear + 0.001 * (i % 7));
  const rr = rng(17); const random = sel.map(() => rr());
  const steps = 20;
  const cal = s => { let e = 0, b = 0; s.forEach((p, k) => { e += p; b += (p - (labels[k] ? 1 : 0)) ** 2; }); return { expected: e, brier: b / (s.length || 1) }; };
  const top = (s, f) => { const idx = s.map((v, k) => k).sort((a, b) => s[b] - s[a]).slice(0, Math.round(s.length * f)); let e = 0, o = 0; idx.forEach(k => { e += s[k]; if (labels[k]) o++; }); return { n: idx.length, expected: e, observed: o }; };
  const fit = { ansim: Object.assign(cal(ansim), { top: top(ansim, 0.2) }), tuned: tuned ? Object.assign(cal(tuned), { top: top(tuned, 0.2) }) : null };
  return { fit, n: sel.length, pos: labels.filter(Boolean).length, curves: { ansim: gains(ansim, labels, steps), tuned: tuned ? gains(tuned, labels, steps) : null, oldest: gains(oldest, labels, steps), random: gains(random, labels, steps) }, auc: { ansim: auc(ansim, labels), tuned: tuned ? auc(tuned, labels) : null, oldest: auc(oldest, labels), random: auc(random, labels) }, steps };
}
// ---------- Bayesian recalibration with Bridge outcomes ----------
// Each country and birth-cohort cell keeps a Beta prior centred on the literature value. Prior strength follows data quality.
const N0 = { survey: 120, meta: 80, estimate: 40, assumed: 15 };
function bridgeSample(ms, res, frac, seed) { const r = rng(seed || 7); return ms.map((m, i) => hbvUnknown(m, res[i]) && r() < frac); }
function calibrate(A, ms, res, observed) {
  const cells = {};
  ms.forEach((m, i) => {
    if (!observed[i]) return; const R = res[i].risk.hbv; if (!R) return;
    // only members without family clustering inform the cohort base rate
    if (m.answers.fhHbvWho || (m.answers.fh || []).includes('liver')) return;
    const c = cells[R.key] = cells[R.key] || { key: R.key, p0: R.factors[0] ? parseFloat(R.factors[0].val) / 100 : R.prior, q: R.q, n: 0, x: 0 };
    c.n++; if (m.truth.hbvChronic) c.x++;
  });
  const calib = {};
  const rows = Object.values(cells).map(c => {
    const n0 = N0[c.q] || 60, a0 = c.p0 * n0, b0 = (1 - c.p0) * n0, a1 = a0 + c.x, b1 = b0 + c.n - c.x;
    const mean = a1 / (a1 + b1), sd = Math.sqrt(a1 * b1 / ((a1 + b1) ** 2 * (a1 + b1 + 1)));
    calib[c.key] = mean;
    return Object.assign(c, { n0, post: mean, lo: Math.max(0, mean - 1.96 * sd), hi: Math.min(1, mean + 1.96 * sd), obs: c.n ? c.x / c.n : null });
  }).sort((a, b) => b.n - a.n);
  return { calib, rows };
}

const api = { generate, priors, MIX, PLAN_SHIFT, planShift, assignTruth, targeting, bridgeSample, calibrate, auc };
if (typeof module !== 'undefined' && module.exports) module.exports = api;
else root.AnsimCohort = api;
})(typeof window !== 'undefined' ? window : globalThis);
