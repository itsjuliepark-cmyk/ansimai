/* Ansim AI backend prototype: payer feeds -> birth-country inference -> gap flags -> question plan -> outreach list.
   Reuses the demo's rules engine (engine.js) and plan-data ingest (plandata.js). All members are fictional.
   Run: node pipeline.js   (reads ./input/*.csv, writes ./output/*.csv) */
'use strict';
const fs = require('fs'), path = require('path');
const A = require('./lib/engine.js');
const PDX = require('./lib/plandata.js');
const AS_OF = '2026-11-24';
const IN = path.join(__dirname, 'input'), OUT = path.join(__dirname, 'output');

/* ---------------- csv helpers ---------------- */
function readCSV(f) {
  const [h, ...rows] = fs.readFileSync(path.join(IN, f), 'utf8').trim().split(/\r?\n/);
  const cols = h.split(',');
  return rows.map(l => { const v = l.split(','); return Object.fromEntries(cols.map((c, i) => [c, v[i] || ''])); });
}
function writeCSV(f, rows) {
  const cols = Object.keys(rows[0]);
  const esc = v => { v = v == null ? '' : String(v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
  fs.writeFileSync(path.join(OUT, f), '﻿' + [cols.map(esc).join(',')].concat(rows.map(r => cols.map(c => esc(r[c])).join(','))).join('\n'));
}
const age = dob => { const [y, m, d] = dob.split('-').map(Number); const [Y, M, D] = AS_OF.split('-').map(Number); return Y - y - ((M < m || (M === m && D < d)) ? 1 : 0); };
const months = (a, b) => (new Date(b) - new Date(a)) / (1000 * 3600 * 24 * 30.44);

/* ---------------- step 1: birth-country inference ----------------
   Two stages, like BISG but one level finer.
   (a) ancestry: P(origin | surname) as the prior, times likelihood ratios from language, race fields, ZIP and given name.
   (b) born abroad: P(foreign-born | origin) adjusted on the logit scale by language, given-name style and age.
   All weights are demo assumptions to be calibrated against members' confirmed answers. */
const ORIGINS = ['KR', 'CN', 'TW', 'JP', 'VN', 'PH', 'IN', 'MX', 'US'];
const ONAME = { KR: '한국', CN: '중국', TW: '대만', JP: '일본', VN: '베트남', PH: '필리핀', IN: '인도', MX: '멕시코', US: '미국/기타' };
const SURNAME = {
  KIM: { KR: .9, US: .1 }, LEE: { KR: .45, CN: .15, US: .4 }, PARK: { KR: .9, US: .1 }, CHOI: { KR: .95 }, JUNG: { KR: .9 },
  NGUYEN: { VN: .95 }, TRAN: { VN: .95 }, PHAM: { VN: .95 }, HUYNH: { VN: .95 },
  CHEN: { CN: .6, TW: .3 }, WANG: { CN: .7, TW: .2 }, LIN: { CN: .5, TW: .4 }, LIU: { CN: .75, TW: .15 },
  SANTOS: { PH: .5, MX: .3 }, REYES: { PH: .4, MX: .45 }, CRUZ: { PH: .45, MX: .45 },
  GONZALEZ: { MX: .75 }, HERNANDEZ: { MX: .8 }, GARCIA: { MX: .7 },
  PATEL: { IN: .95 }, SHAH: { IN: .85 }, SINGH: { IN: .9 }, TANAKA: { JP: .9 }, YAMAMOTO: { JP: .9 },
  SMITH: { US: .95 }, JOHNSON: { US: .95 }, BROWN: { US: .95 }
};
const LANG = { KOR: ['한국어', { KR: 30 }], VIE: ['베트남어', { VN: 30 }], CHI: ['중국어', { CN: 10, TW: 6 }], TGL: ['타갈로그어', { PH: 30 }], SPA: ['스페인어', { MX: 10, PH: .2 }], GUJ: ['구자라트어', { IN: 30 }], PAN: ['펀자브어', { IN: 30 }], JPN: ['일본어', { JP: 30 }], ENG: ['영어', { US: 2 }] };
const RACE_DETAIL = { Korean: 'KR', Vietnamese: 'VN', Chinese: 'CN', Taiwanese: 'TW', Filipino: 'PH', Japanese: 'JP', Mexican: 'MX', White: 'US' };
const CMS_RACE = { '1': ['백인', { US: 5, KR: .3, CN: .3, TW: .3, JP: .3, VN: .3, PH: .3, IN: .3, MX: .3 }], '4': ['아시아계', { KR: 3, CN: 3, TW: 3, JP: 3, VN: 3, PH: 3, IN: 3, US: .2, MX: .2 }], '5': ['히스패닉', { MX: 4, PH: .5, US: .5, KR: .2, CN: .2, TW: .2, JP: .2, VN: .2, IN: .2 }] };
const ZIP = { '90010': ['LA 코리아타운', 'KR'], '90020': ['LA 코리아타운', 'KR'], '90006': ['LA 코리아타운', 'KR'], '07024': ['포트리', 'KR'], '07650': ['팰리세이즈파크', 'KR'], '90503': ['토런스', 'KR'],
  '92844': ['가든그로브 리틀사이공', 'VN'], '92683': ['웨스트민스터 리틀사이공', 'VN'], '95111': ['산호세 베트남계 밀집', 'VN'], '77072': ['휴스턴 알리프', 'VN'],
  '11354': ['플러싱', 'CN'], '91776': ['샌게이브리얼', 'CN', 'TW'], '91950': ['내셔널시티', 'PH'], '94015': ['데일리시티', 'PH'], '96797': ['와이파후', 'PH'],
  '90022': ['이스트 LA', 'MX'], '92701': ['샌타애나', 'MX'], '78201': ['샌안토니오', 'MX'], '08820': ['에디슨', 'IN'], '60645': ['시카고 웨스트리지', 'IN'], '95209': ['스톡턴', 'IN'], '90501': ['토런스', 'JP'], '98104': ['시애틀 인터내셔널 디스트릭트', 'JP', 'CN'] };
const KR_SYL = /^(SOON|JA|JUNG|HO|YOUNG|SOOK|SANG|CHUL|OK|MIN|JI|HYUN|SEO|YEON|HEE|KYUNG|MI|SUK|SUNG|JAE|DONG|HYE|EUN|BONG|GIL)+$/;
const GIVEN = { JASON: 'anglo', JENNIFER: 'anglo', ROBERT: 'anglo', LINDA: 'anglo', DAVID: 'anglo', MARIA: 'hisp', JUAN: 'hisp', EDUARDO: 'hisp', ROBERTO: 'hisp', ROSARIO: 'hisp',
  RAJESH: 'in', SUNITA: 'in', ANIL: 'in', YUMIKO: 'jp', HIROSHI: 'jp', WEI: 'cn', MEILING: 'cn', JIANGUO: 'cn', 'SHU-FEN': 'tw' };
function givenStyle(first) {
  const t = first.split(' ');
  if (t.some(x => ['VAN', 'THI', 'MINH', 'LAN', 'HUNG', 'MAI'].includes(x))) return 'vn';
  if (GIVEN[first]) return GIVEN[first];
  if (KR_SYL.test(first) && first.length >= 4) return 'kr';
  return null;
}
const STYLE_LR = { kr: ['한국식 이름', { KR: 3 }], vn: ['베트남식 이름', { VN: 3 }], cn: ['중국식 이름', { CN: 2, TW: 1.5 }], tw: ['대만식 이름', { TW: 3 }], jp: ['일본식 이름', { JP: 3 }], in: ['인도식 이름', { IN: 3 }], hisp: ['스페인어권 이름', { MX: 2, PH: 2 }], anglo: ['영어 이름', { US: 1.5 }] };
const FB_PRIOR = { KR: .65, CN: .65, TW: .65, JP: .35, VN: .7, PH: .6, IN: .65, MX: .4, US: .02 };
const STYLE_ORIGIN = { kr: ['KR'], vn: ['VN'], cn: ['CN', 'TW'], tw: ['TW'], jp: ['JP'], in: ['IN'] };
const logit = p => Math.log(p / (1 - p)), sig = x => 1 / (1 + Math.exp(-x));

function inferOrigin(e) {
  const sig_ = [];
  let post = Object.fromEntries(ORIGINS.map(c => [c, .02]));
  const sn = SURNAME[e.last_name];
  if (sn) { Object.entries(sn).forEach(([c, v]) => { post[c] += v; }); sig_.push(`성씨 ${e.last_name} (${Object.entries(sn).map(([c, v]) => ONAME[c] + ' ' + v).join(', ')})`); }
  const mult = lr => ORIGINS.forEach(c => { post[c] *= (lr[c] || 1); });
  const L = LANG[e.lang_spoken]; if (L) { mult(L[1]); sig_.push(`선호 언어 ${L[0]}`); }
  const rd = (e.race_ethnicity_self.split(': ')[1] || e.race_ethnicity_self).trim();
  if (RACE_DETAIL[rd]) { mult({ [RACE_DETAIL[rd]]: 20 }); sig_.push(`본인 기재 인종 ${e.race_ethnicity_self}`); }
  else if (CMS_RACE[e.cms_race_cd]) { mult(CMS_RACE[e.cms_race_cd][1]); sig_.push(`CMS 인종 코드 ${e.cms_race_cd} (${CMS_RACE[e.cms_race_cd][0]})`); }
  const z = ZIP[e.zip]; if (z) { mult(Object.fromEntries(z.slice(1).map(c => [c, 2]))); sig_.push(`ZIP ${e.zip} ${z[0]}`); }
  const st = givenStyle(e.first_name); if (st) { mult(STYLE_LR[st][1]); sig_.push(`이름 ${e.first_name} (${STYLE_LR[st][0]})`); }
  const tot = ORIGINS.reduce((s, c) => s + post[c], 0); ORIGINS.forEach(c => { post[c] /= tot; });
  // stage b: born abroad
  const a = age(e.dob);
  let pFB = 0;
  const fbBy = {};
  ORIGINS.forEach(c => {
    let x = logit(FB_PRIOR[c]);
    if (c !== 'US') {
      x += e.lang_spoken === 'ENG' ? -0.6 : 2.0;
      if (st === 'anglo') x -= 1.8; else if (STYLE_ORIGIN[st] && STYLE_ORIGIN[st].includes(c)) x += 1.0;
      x += a >= 60 ? 0.6 : a < 40 ? -0.6 : 0;
    }
    fbBy[c] = sig(x); pFB += post[c] * fbBy[c];
  });
  const nonUS = ORIGINS.filter(c => c !== 'US').map(c => [c, post[c] * fbBy[c]]).sort((x, y) => y[1] - x[1]);
  const top = nonUS[0][0], conf = nonUS[0][1] / nonUS.reduce((s, z) => s + z[1], 0);
  const second = nonUS[1][1] / nonUS.reduce((s, z) => s + z[1], 0) > .15 ? nonUS[1][0] : null;
  let tier, engineCountry;
  if (pFB >= .8 && conf >= .75) tier = 'confirm';
  else if (pFB >= .4) tier = 'ask';
  else tier = 'standard';
  const asianAnc = ['KR', 'CN', 'TW', 'JP', 'VN', 'PH', 'IN'].reduce((s, c) => s + post[c], 0);
  engineCountry = tier === 'standard' ? (asianAnc > .5 ? 'US_ASIAN' : 'US') : top;
  return { post, pFB, top, conf, second, tier, engineCountry, signals: sig_, style: st, age: a, ancestryTop: ORIGINS.slice().sort((x, y) => post[y] - post[x])[0] };
}

/* ---------------- load ---------------- */
const elig = readCSV('eligibility.csv');
const med = readCSV('medical_claims.csv');
const rx = readCSV('pharmacy_claims.csv');
const lab = readCSV('lab_results.csv');
const hedis = readCSV('care_gaps.csv');
const by = (rows, id) => rows.filter(r => r.member_id === id);

/* ---------------- step 2: gap flags from claims, pharmacy and labs ---------------- */
function gapFlags(e, inf) {
  const id = e.member_id, a = age(e.dob), M = by(med, id), R = by(rx, id), Lb = by(lab, id);
  const F = [];
  const flag = (code, ko, evidence, w, hedisMeasure, say) => F.push({ code, ko, evidence, w, hedis: hedisMeasure || '', say: say || '' });
  const last = codes => M.filter(r => codes.includes(r.cpt_hcpcs)).sort((x, y) => y.svc_dt.localeCompare(x.svc_dt))[0];
  const dxRows = re => M.filter(r => r.icd10_dx.split('|').some(d => re.test(d)));
  const lastRx = re => R.filter(r => re.test(r.drug)).sort((x, y) => y.fill_dt.localeCompare(x.fill_dt))[0];
  const hbvDx = dxRows(PDX.DX.chronicHbv), av = lastRx(PDX.RX.hbvAntiviral);
  if (hbvDx.length || av) {
    const care = last(PDX.CPT.liverUs.concat(PDX.CPT.hbvDna));
    const m = care ? months(care.svc_dt, AS_OF) : 999;
    const avGap = av ? months(av.fill_dt, AS_OF) : null;
    if (m > 12 || (avGap != null && avGap > 6)) flag('HBV_LAPSE', `만성 B형간염인데 관리가 끊김 (마지막 간 검사 ${care ? care.svc_dt : '없음'}${av ? `, 항바이러스제 마지막 조제 ${av.fill_dt}` : ''})`, `${hbvDx[0] ? hbvDx[0].claim_id + ' B18.1' : ''} ${care ? care.claim_id + ' CPT ' + care.cpt_hcpcs : ''}`.trim(), 120, '', 'B형간염 검사 시기가 지난 것 같아 연락드렸어요');
    else flag('HBV_INCARE', `만성 B형간염 관리 중 (마지막 간 검사 ${care.svc_dt})`, care.claim_id, 10);
  } else {
    const t = last(PDX.CPT.hbvScreen) || Lb.find(l => l.loinc === '5196-1');
    const C = A.COUNTRIES[inf.engineCountry], hi = C && C.hbv && C.hbv.prev >= 2; // prev is in percent
    const fw = hi ? 40 : 10;
    if (!t) flag('HBV_NOTEST', `가입 이후 B형간염 검사 기록 없음 (${hi ? '해외 검사는 청구에 안 보임, 출생국 유병률이 높아 우선' : '성인 1회 권고 대상'})`, `청구 ${M.length}건 중 B형간염 검사 코드 0건`, fw, '', '');
  }
  const ltbi = dxRows(PDX.DX.ltbi);
  if (ltbi.length && !lastRx(PDX.RX.ltbiTx)) flag('LTBI_UNTREATED', `잠복결핵 진단 뒤 치료 기록 없음 (${ltbi[0].svc_dt})`, `${ltbi[0].claim_id} R76.11, 결핵약 조제 0건`, 70, '', '결핵 검사 뒤 안내가 빠진 것 같아 연락드렸어요');
  const eg = last(PDX.CPT.egd);
  if (eg) {
    const dx = M.filter(r => r.svc_dt === eg.svc_dt).flatMap(r => r.icd10_dx.split('|'));
    if (dx.some(d => PDX.DX.gim.test(d)) && months(eg.svc_dt, AS_OF) > 36) flag('GIM_SURV', `위 장상피화생 추적 내시경 기한 지남 (마지막 ${eg.svc_dt})`, `${eg.claim_id} CPT ${eg.cpt_hcpcs}, K31.A19`, 90, '', '위 추적 검사 시기가 된 것 같아 연락드렸어요');
  } else flag('EGD_NONE', '가입 이후 위내시경 기록 없음', '43235/43239 0건', 15);
  if (!last(PDX.CPT.hpTest)) flag('HP_NONE', '헬리코박터 검사 기록 없음', '83013/87338/86677 0건', 10);
  const ppiFills = R.filter(r => PDX.RX.ppi.test(r.drug) && months(r.fill_dt, AS_OF) < 24);
  if (ppiFills.length) flag('PPI_LONG', `위산 억제제 복용 중 (${ppiFills.map(r => r.fill_dt).join(', ')}): 위 증상 신호, 헬리코박터 검사 전 2주 중단 필요`, ppiFills.map(r => r.drug.split(' ')[0]).join(', '), 30, '', '');
  const co = last(PDX.CPT.colo);
  if (co) {
    const polyp = M.filter(r => r.svc_dt === co.svc_dt).some(r => r.icd10_dx.split('|').some(d => PDX.DX.colonPolyp.test(d)));
    if (polyp && months(co.svc_dt, AS_OF) > 60) flag('POLYP_SURV', `용종 뒤 추적 대장내시경 시점 (마지막 ${co.svc_dt})`, `${co.claim_id} D12.5`, 50, 'COL-E 충족으로 표시', '대장 추적 검사 시기가 된 것 같아 연락드렸어요');
  } else if (a >= 45 && a <= 75) flag('CRC_NONE', '대장암 검진 기록 없음', '대장내시경 코드 0건', 30, 'COL-E', '');
  const mm = last(PDX.CPT.mammo);
  if (e.sex === 'F' && a >= 40 && a <= 74 && (!mm || months(mm.svc_dt, AS_OF) > 27)) flag('MAMMO_DUE', `유방촬영 ${mm ? '2년 넘음 (' + mm.svc_dt + ')' : '기록 없음'}`, mm ? mm.claim_id : '77067 0건', 25, a >= 50 ? 'BCS-E' : '', '');
  const a1c = Lb.filter(l => l.loinc === '4548-4').sort((x, y) => y.collect_dt.localeCompare(x.collect_dt))[0];
  const isDm = dxRows(PDX.DX.dm).length > 0;
  if (a1c && +a1c.value >= 9) flag('A1C_HIGH', `당뇨 조절 안 됨 (당화혈색소 ${a1c.value}%, ${a1c.collect_dt})`, 'LOINC 4548-4', 60, 'GSD', '');
  else if (isDm && (!a1c || a1c.collect_dt < '2026-01-01')) flag('A1C_STALE', `당뇨인데 올해 당화혈색소 없음 (마지막 ${a1c ? a1c.collect_dt + ' ' + a1c.value + '%' : '없음'})`, 'LOINC 4548-4', 25, 'GSD', '');
  else if (!isDm && a1c && +a1c.value >= 5.7) flag('PREDM', `당뇨 전단계 (당화혈색소 ${a1c.value}%)`, 'LOINC 4548-4', 15, '', '');
  const bmiRow = M.filter(r => r.icd10_dx.split('|').some(d => PDX.DX.bmi.test(d))).sort((x, y) => y.svc_dt.localeCompare(x.svc_dt))[0];
  if (bmiRow && inf.engineCountry !== 'US' && inf.engineCountry !== 'MX') {
    const m = bmiRow.icd10_dx.split('|').find(d => PDX.DX.bmi.test(d)).match(PDX.DX.bmi); const b = +(m[1] + m[2]);
    if (b >= 23 && b < 25 && !isDm && !(a1c && a1c.collect_dt >= '2023-11-24')) flag('BMI23', `BMI ${b}: 아시아계 기준(23)으로는 당뇨 검사 대상인데 최근 3년 검사 없음`, `${bmiRow.claim_id} Z68.${m[1]}${m[2]}`, 25, '', '');
  }
  const smk = dxRows(PDX.DX.smokeCurrent).length ? 'current' : dxRows(PDX.DX.smokeFormer).length ? 'former' : null;
  if (smk && a >= 50 && a <= 80) { const ct = last(PDX.CPT.ldct); if (!ct || months(ct.svc_dt, AS_OF) > 12) flag('LDCT_DUE', `${smk === 'current' ? '현재' : '과거'} 흡연, 폐 CT ${ct ? '1년 넘음 (' + ct.svc_dt + ')' : '기록 없음'} (흡연량은 청구에 없어 질문 필요)`, ct ? ct.claim_id : '71271 0건', 35, '', ''); }
  if (!last(PDX.CPT.hcv)) flag('HCV_NONE', 'C형간염 1회 검사 기록 없음', '86803 0건', 5);
  return F;
}

/* ---------------- step 3: question plan with the demo engine ---------------- */
const QKO = { country: '출생국', birthYear: '출생연도', sex: '성별', arrivalYear: '미국 온 해', cnRegion: '중국 출신 지역', record: '한국 검진 결과지', fh: '가족력', hbv: 'B형간염 결과', hbvCare: 'B형간염 마지막 진료', hbvInterval: '간 검사 간격', hp: '헬리코박터', egd: '위내시경 시기', egdFinding: '위내시경 소견', colo: '대장내시경 시기', coloPolyp: '용종', smoke: '흡연', packYears: '흡연량', quitYear: '금연 연도', symptoms: '위험 증상', rawFish: '민물고기 회', tb: '결핵 혈액검사', bmi: '키와 몸무게', dm: '당뇨 여부', mammo: '유방촬영 시기', cervix: '자궁경부 검사', fhGastricDetail: '위암 가족 상세', fhCrcDetail: '대장암 가족 상세', fhHbvWho: 'B형간염 가족' };
const COUNTRY_Q = { KR: '한국에서 태어나셨죠?', CN: '중국에서 태어나셨죠?', TW: '대만에서 태어나셨죠?', JP: '일본에서 태어나셨죠?', VN: '베트남에서 태어나셨죠?', PH: '필리핀에서 태어나셨죠?', IN: '인도에서 태어나셨죠?', MX: '멕시코에서 태어나셨죠?' };
const LANGKO = Object.fromEntries(Object.entries(LANG).map(([k, v]) => [k, v[0]]));

function toFile(e) {
  return {
    plan: e.product.startsWith('MAPD') ? 'MA' : 'COMM',
    elig: { member_id: e.member_id, last_name: e.last_name, first_name: e.first_name, dob: e.dob, sex: e.sex, zip: e.zip, lang_spoken: e.lang_spoken, race_self: e.race_ethnicity_self, cms_race_cd: e.cms_race_cd, product: e.product, eff_dt: e.eff_dt },
    medical: by(med, e.member_id).map(r => ({ claim_id: r.claim_id, svc_dt: r.svc_dt, code: r.cpt_hcpcs, dx: r.icd10_dx.split('|'), pos: r.place_of_service, spec: r.provider_specialty })),
    pharmacy: by(rx, e.member_id).map(r => ({ fill_dt: r.fill_dt, drug: r.drug, days: +r.days_supply })),
    labs: by(lab, e.member_id).map(r => ({ dt: r.collect_dt, loinc: r.loinc, test: r.test_name, value: isNaN(+r.value) ? r.value : +r.value, unit: r.unit, lab: 'National lab' }))
  };
}
function plan(e, inf) {
  const file = toFile(e);
  const ing = PDX.ingest(file, { elig: 1, medical: 1, pharmacy: 1, labs: 1 }, AS_OF);
  const p = PDX.applyTo({ answers: {}, claims: {}, plan: file.plan }, ing);
  const c = inf.engineCountry;
  p.country = c;
  const foreign = !['US', 'US_ASIAN'].includes(c);
  if (foreign) p.arrivalYear = Math.min(p.birthYear + 30, 2016); // planning assumption only; the call asks it
  p.answers.recordChoice = 'none'; p.answers.symptoms = ['none'];
  if (!foreign) p.arrivalYear = p.birthYear; // born here: the engine treats every non-'US' code as possibly foreign
  let snap = A.nextQuestionVOI(JSON.parse(JSON.stringify(p)), AS_OF, {});
  for (let g = 0; g < 6 && snap.q && snap.phase !== 'voi'; g++) { snap.q.apply(p, snap.q.id === 'cnRegion' ? 'unknown' : snap.q.id === 'arrivalYear' ? p.birthYear + 30 : 'none'); snap = A.nextQuestionVOI(JSON.parse(JSON.stringify(p)), AS_OF, {}); }
  const ranked = snap.ranked || [];
  const stop = A.PARAMS.voiStop.v;
  const part = p.partial || {};
  const fixed = [];
  fixed.push(inf.tier === 'confirm' ? `출생국 확인 ("${COUNTRY_Q[c]}")` : inf.tier === 'ask' ? `출생국 질문 (보기 순서: ${[inf.top, inf.second].filter(Boolean).map(x => ONAME[x]).join(', ')} 먼저)` : '출생국 질문 (보기 기본 순서)');
  if (foreign) fixed.push('미국 온 해');
  if (c === 'KR') fixed.push('한국 검진 결과지 있는지');
  fixed.push('위험 증상 (안전 질문, 항상)');
  const ask = ranked.filter(r => r.voi >= stop).map(r => (part[r.id] ? `${QKO[r.id]}(확인형)` : QKO[r.id]));
  const low = ranked.filter(r => r.voi < stop).map(r => QKO[r.id]);
  const dataSkip = Object.entries(p.ansSrc || {}).filter(([k]) => QKO[k] && !['birthYear', 'sex'].includes(k)).map(([k, s]) => `${QKO[k]}: ${s.ko}`);
  const ev = A.evaluate(p, { asOf: AS_OF });
  // birth-country effect only: same person, same data, country set to US
  const base = JSON.parse(JSON.stringify(p)); base.country = 'US'; delete base.arrivalYear;
  const evB = A.evaluate(base, { asOf: AS_OF });
  const R = A.TIER_RANK, live = i => !['done', 'info'].includes(i.tier);
  const bMap = Object.fromEntries(evB.items.filter(live).map(i => [i.id, i]));
  const added = c === 'US' ? [] : ev.items.filter(live).filter(i => !bMap[i.id] || R[i.tier] < R[bMap[i.id].tier]).map(i => `${(i.title && i.title.ko) || i.id}${bMap[i.id] ? ' (우선순위 올림)' : ''}`);
  return { fixed, ask, low, dataSkip, added, nItems: ev.items.length, partialCountry: part.country };
}

/* ---------------- run ---------------- */
fs.mkdirSync(OUT, { recursive: true });
const S1 = [], S2 = [], S3 = [], S4 = [];
const TIERKO = { confirm: '확인형 (출생국 거의 확실)', ask: '질문형 (출생국 불확실)', standard: '표준 경로 (미국 출생 가능성 높음)' };
for (const e of elig) {
  const inf = inferOrigin(e);
  const name = `${e.last_name} ${e.first_name}`;
  S1.push({ member_id: e.member_id, 이름: name, 나이: inf.age, 상품: e.product, '근거 신호': inf.signals.join(' / '), '추정 혈통 1순위': `${ONAME[inf.ancestryTop]} ${(inf.post[inf.ancestryTop] * 100).toFixed(0)}%`, '보험사 데이터의 인종 칸': e.race_ethnicity_self || (CMS_RACE[e.cms_race_cd] ? `코드 ${e.cms_race_cd} (${CMS_RACE[e.cms_race_cd][0]})만` : '비어 있음'), '해외 출생 확률': (inf.pFB * 100).toFixed(0) + '%', '해외 출생이라면 출생국': inf.pFB < .2 ? '-' : `${ONAME[inf.top]} ${(inf.conf * 100).toFixed(0)}%${inf.second ? ', 다음 ' + ONAME[inf.second] : ''}`, 경로: TIERKO[inf.tier], '엔진에 넣는 출생국 가설': inf.engineCountry });
  const F = gapFlags(e, inf);
  const planGaps = by(hedis, e.member_id);
  F.forEach(f => S2.push({ member_id: e.member_id, 이름: name, 코드: f.code, 내용: f.ko, '근거 (청구, 검사)': f.evidence, 가중치: f.w, 'HEDIS 연결': f.hedis || '없음', '보험사 기존 갭 리스트에 있나': f.hedis && planGaps.some(g => f.hedis.startsWith(g.hedis_measure) && g.status === 'open') ? '있음' : '없음' }));
  const P = plan(e, inf);
  S3.push({ member_id: e.member_id, 이름: name, '출생국 가설': inf.engineCountry, 경로: TIERKO[inf.tier], '먼저 묻는 기본 질문': P.fixed.join(' > '), '이어서 물어볼 질문 (중요한 순)': P.ask.join(' > '), '데이터로 이미 알아서 생략': P.dataSkip.join(' / ') || '-', '답해도 결과가 안 바뀌어 생략': P.low.join(', ') || '-', '총 질문 수 (꼬리 질문 제외)': P.fixed.length + P.ask.length, '출생국 때문에 추가되거나 앞당겨지는 검사': P.added.join(', ') || '없음 (표준 검진과 같음)' });
  const notHedis = F.filter(f => !f.hedis || f.hedis.startsWith('COL-E 충족'));
  const scoreGap = F.reduce((s, f) => s + f.w * (f.hedis && !f.hedis.startsWith('COL-E 충족') ? 0.5 : 1), 0);
  const score = Math.round(scoreGap * (0.3 + 0.7 * inf.pFB) + 8 * P.added.length * inf.pFB);
  const say = (F.find(f => f.say) || {}).say || (inf.tier !== 'standard' ? '건강검진 안내를 도와드리려고 연락드렸어요' : '');
  S4.push({ _s: score, member_id: e.member_id, 이름: name, 나이: inf.age, 상품: e.product, '해외 출생 확률': (inf.pFB * 100).toFixed(0) + '%', '출생국 가설': ONAME[inf.top] && inf.tier !== 'standard' ? ONAME[inf.top] : '-', 우선순위점수: score, '안심만 잡는 것': notHedis.filter(f => f.w >= 25).map(f => f.ko.split(' (')[0]).join(', ') || '-', '보험사 리스트에도 있는 것': F.filter(f => f.hedis && !f.hedis.startsWith('COL-E 충족')).map(f => f.hedis).join(', ') || '-', '첫 마디 (회원에게)': say ? `${say}` : '-', '연락 언어': LANGKO[e.lang_spoken] || e.lang_spoken, '연락 방법': e.phone_type === 'mobile' ? '문자 링크 먼저, 답 없으면 AI 전화' : '유선 전화 (AI 음성 동의 확인 후)', 대상: inf.tier === 'standard' && score < 40 ? '안심 대상 아님 (기존 프로그램)' : '안심 대상' });
}
S4.sort((x, y) => y._s - x._s).forEach((r, i) => { delete r._s; r.순위 = i + 1; });
const S4o = S4.map(r => Object.assign({ 순위: r.순위 }, Object.fromEntries(Object.entries(r).filter(([k]) => k !== '순위'))));
writeCSV('step1_birth_country.csv', S1);
writeCSV('step2_gap_flags.csv', S2);
writeCSV('step3_question_plan.csv', S3);
writeCSV('step4_outreach_list.csv', S4o);
console.log('done', S1.length, S2.length, S3.length, S4o.length);
