/* Ansim Care: what a health plan actually sends a care-coordination vendor, and what Ansim does with it.
   File shapes follow common payer-to-vendor feeds: an eligibility file (834 or plan layout), a medical claims
   extract (CPT/HCPCS and ICD-10-CM per line), a pharmacy claims extract, a lab results feed (LOINC, from
   national labs), and a HEDIS care-gap list. All people, IDs and values are fictional. */
(function (root) {
'use strict';

/* ------------------------------------------------------------ code sets Ansim reads */
const CPT = {
  colo: ['45378', '45380', '45381', '45384', '45385', 'G0105', 'G0121'],
  egd: ['43235', '43239'],
  mammo: ['77067', '77063'],
  cervix: ['88175', '88142', '87624', '87625', 'G0476', 'G0123', 'Q0091'],
  hbvScreen: ['G0499', '87340', '86704', '86706'],
  hbvDna: ['87517'],
  liverUs: ['76700', '76705'],
  hpTest: ['83013', '87338', '86677'],
  igra: ['86480', '86481'],
  hcv: ['86803', 'G0472'],
  ldct: ['71271'],
  path: ['88305']
};
const DX = {
  chronicHbv: /^(B18\.[01]|B19\.1)/,
  gim: /^K31\.A/,
  atrophic: /^K29\.4/,
  colonPolyp: /^(D12\.|K63\.5)/,
  hpylori: /^B96\.81/,
  dm: /^E11\./,
  prediabetes: /^R73\.0[39]/,
  smokeCurrent: /^F17\.2/,
  smokeFormer: /^Z87\.891/,
  bmi: /^Z68\.(\d)(\d)/,
  fhDigestive: /^Z80\.0/,
  ltbi: /^(R76\.1|Z22\.7)/
};
const RX = {
  ppi: /omeprazole|esomeprazole|pantoprazole|lansoprazole|rabeprazole|dexlansoprazole/i,
  hpRegimen: /bismuth|pylera|talicia|vonoprazan|clarithromycin/i,
  hbvAntiviral: /entecavir|tenofovir/i,
  metformin: /metformin/i,
  statin: /statin\b|atorvastatin|rosuvastatin|simvastatin|pravastatin/i,
  ltbiTx: /isoniazid|rifapentine|rifampin/i
};
const LOINC = { '4548-4': 'a1c', '2093-3': 'tc', '2085-9': 'hdl', '13457-7': 'ldl', '1742-6': 'alt', '1920-8': 'ast', '777-3': 'plt', '5196-1': 'hbsag', '16935-9': 'antiHbs', '13952-7': 'antiHbc', '17780-8': 'hpStool' };

/* ------------------------------------------------------------ sample files */
// Kim: no US diagnosis that matters; her endoscopy, colonoscopy and hepatitis B tests were done in Korea and never billed here.
// Lee: hepatitis B diagnosed in the US, care lapsed; no Korean report. Nguyen: US colonoscopy with a polyp, former smoker.
const FILES = {
  kim: {
    label: { ko: '김순자: 미국 청구에 관련 진단 없음, 한국 결과지 있음', en: 'Soonja Kim: nothing relevant in US claims, Korean report on hand' },
    plan: 'MA', history: { from: '2024-01-01', note: { ko: '2024년 1월 가입, 그 뒤 청구 전체', en: 'Enrolled Jan 2024; all claims since' } },
    elig: { member_id: 'H5521-0004417', last_name: 'KIM', first_name: 'SOONJA', dob: '1958-04-12', sex: 'F', zip: '90010', lang_spoken: 'KOR', race_self: 'Asian: Korean', cms_race_cd: '4 (Asian)', product: 'MAPD HMO', eff_dt: '2024-01-01', pcp_npi: '1•••••••42' },
    medical: [
      { claim_id: 'M24-118201', svc_dt: '2024-02-06', code: 'G0438', dx: ['Z00.00', 'Z68.24'], pos: '11', spec: 'Family medicine' },
      { claim_id: 'M24-118201', svc_dt: '2024-02-06', code: '80061', dx: ['E78.5'], pos: '81', spec: 'Clinical lab' },
      { claim_id: 'M24-118201', svc_dt: '2024-02-06', code: '83036', dx: ['R73.03'], pos: '81', spec: 'Clinical lab' },
      { claim_id: 'M25-020933', svc_dt: '2025-02-11', code: 'G0439', dx: ['Z00.00', 'R73.03', 'E78.5', 'Z68.24'], pos: '11', spec: 'Family medicine' },
      { claim_id: 'M25-020933', svc_dt: '2025-02-11', code: '83036', dx: ['R73.03'], pos: '81', spec: 'Clinical lab' },
      { claim_id: 'M25-031207', svc_dt: '2025-03-12', code: '77067', dx: ['Z12.31'], pos: '22', spec: 'Radiology' }
    ],
    pharmacy: [
      { fill_dt: '2025-05-14', drug: 'omeprazole 20 mg DR capsule', days: 90, prescriber: 'Family medicine' },
      { fill_dt: '2025-08-19', drug: 'omeprazole 20 mg DR capsule', days: 90, prescriber: 'Family medicine' },
      { fill_dt: '2026-07-08', drug: 'omeprazole 20 mg DR capsule', days: 90, prescriber: 'Family medicine' }
    ],
    labs: [
      { dt: '2025-02-11', loinc: '4548-4', test: 'Hemoglobin A1c', value: 6.0, unit: '%', flag: 'H', lab: 'Quest' },
      { dt: '2025-02-11', loinc: '2093-3', test: 'Cholesterol, total', value: 228, unit: 'mg/dL', flag: 'H', lab: 'Quest' },
      { dt: '2025-02-11', loinc: '2085-9', test: 'HDL cholesterol', value: 54, unit: 'mg/dL', flag: '', lab: 'Quest' },
      { dt: '2025-02-11', loinc: '13457-7', test: 'LDL cholesterol (calc)', value: 149, unit: 'mg/dL', flag: 'H', lab: 'Quest' },
      { dt: '2025-02-11', loinc: '1742-6', test: 'ALT', value: 29, unit: 'U/L', flag: '', lab: 'Quest' },
      { dt: '2025-02-11', loinc: '1920-8', test: 'AST', value: 26, unit: 'U/L', flag: '', lab: 'Quest' },
      { dt: '2025-02-11', loinc: '777-3', test: 'Platelets', value: 231, unit: '10*3/uL', flag: '', lab: 'Quest' }
    ],
    gaps: [
      { measure: 'COL-E', name: 'Colorectal cancer screening', status: 'open', evidence: 'none in claims' },
      { measure: 'BCS-E', name: 'Breast cancer screening', status: 'met', evidence: '77067 on 2025-03-12' }
    ],
    // what she would say from memory if she does not upload the report
    recall: { egd: 'lt2', egdFinding: 'unknown', colo: '5to10', coloPolyp: 'unknown', hbv: 'unknown', hp: 'unknown', mammo: 'lt2', dm: 'unknown', height: 154, weight: 57.5, cervix: 'adequate' }
  },
  lee: {
    label: { ko: '이정호: 미국에서 B형간염 진단, 진료 끊김, 결과지 없음', en: 'Jungho Lee: hepatitis B diagnosed in the US, care lapsed, no report' },
    plan: 'EMP', history: { from: '2022-11-01', note: { ko: '최근 48개월 청구 (가입 시 이력 파일)', en: 'Last 48 months (onboarding history file)' } },
    elig: { member_id: 'EMP-88231-02', last_name: 'LEE', first_name: 'JUNGHO', dob: '1966-09-03', sex: 'M', zip: '07024', lang_spoken: 'KOR', race_self: '(not provided)', cms_race_cd: 'n/a (commercial)', product: 'Employer PPO', eff_dt: '2019-01-01', pcp_npi: '1•••••••08' },
    medical: [
      { claim_id: 'C22-551870', svc_dt: '2022-12-02', code: '76705', dx: ['B18.1'], pos: '22', spec: 'Radiology' },
      { claim_id: 'C23-271144', svc_dt: '2023-06-14', code: '87517', dx: ['B18.1'], pos: '81', spec: 'Clinical lab' },
      { claim_id: 'C23-271144', svc_dt: '2023-06-14', code: '80076', dx: ['B18.1'], pos: '81', spec: 'Clinical lab' },
      { claim_id: 'C24-640022', svc_dt: '2024-09-17', code: '99396', dx: ['Z00.00', 'F17.210', 'Z68.25'], pos: '11', spec: 'Internal medicine' },
      { claim_id: 'C25-519930', svc_dt: '2025-09-23', code: '80061', dx: ['Z13.220'], pos: '81', spec: 'Clinical lab' },
      { claim_id: 'C25-519930', svc_dt: '2025-09-23', code: '83036', dx: ['Z13.1'], pos: '81', spec: 'Clinical lab' }
    ],
    pharmacy: [],
    labs: [
      { dt: '2023-06-14', loinc: '1742-6', test: 'ALT', value: 41, unit: 'U/L', flag: 'H', lab: 'Labcorp' },
      { dt: '2023-06-14', loinc: '1920-8', test: 'AST', value: 35, unit: 'U/L', flag: '', lab: 'Labcorp' },
      { dt: '2023-06-14', loinc: '', local: 'HBVQNT', test: 'HBV DNA, quantitative', value: 1850, unit: 'IU/mL', flag: 'A', lab: 'Labcorp' },
      { dt: '2023-06-14', loinc: '', local: 'HBEAG', test: 'HBeAg', value: 'Negative', unit: '', flag: '', lab: 'Labcorp' },
      { dt: '2025-09-23', loinc: '4548-4', test: 'Hemoglobin A1c', value: 5.6, unit: '%', flag: '', lab: 'Labcorp' },
      { dt: '2025-09-23', loinc: '2093-3', test: 'Cholesterol, total', value: 204, unit: 'mg/dL', flag: 'H', lab: 'Labcorp' },
      { dt: '2025-09-23', loinc: '2085-9', test: 'HDL cholesterol', value: 41, unit: 'mg/dL', flag: '', lab: 'Labcorp' },
      { dt: '2025-09-23', loinc: '13457-7', test: 'LDL cholesterol (calc)', value: 131, unit: 'mg/dL', flag: 'H', lab: 'Labcorp' },
      { dt: '2025-09-23', loinc: '777-3', test: 'Platelets', value: 198, unit: '10*3/uL', flag: '', lab: 'Labcorp' }
    ],
    gaps: [{ measure: 'COL-E', name: 'Colorectal cancer screening', status: 'open', evidence: 'none in claims' }],
    recall: {}
  },
  nguyen: {
    label: { ko: 'Nguyễn Văn Minh: 미국 대장내시경에서 용종, 과거 흡연', en: 'Minh Nguyen: US colonoscopy with a polyp, former smoker' },
    plan: 'MA', history: { from: '2018-01-01', note: { ko: '2018년 가입, 그 뒤 청구 전체', en: 'Enrolled 2018; all claims since' } },
    elig: { member_id: 'H5521-0019830', last_name: 'NGUYEN', first_name: 'VAN MINH', dob: '1960-11-20', sex: 'M', zip: '92844', lang_spoken: 'VIE', race_self: 'Asian: Vietnamese', cms_race_cd: '4 (Asian)', product: 'MAPD HMO', eff_dt: '2018-01-01', pcp_npi: '1•••••••77' },
    medical: [
      { claim_id: 'M19-338120', svc_dt: '2019-05-10', code: '45385', dx: ['Z12.11', 'D12.5'], pos: '24', spec: 'Gastroenterology' },
      { claim_id: 'M19-338120', svc_dt: '2019-05-10', code: '88305', dx: ['D12.5'], pos: '81', spec: 'Pathology' },
      { claim_id: 'M24-120944', svc_dt: '2024-03-05', code: 'G0439', dx: ['Z00.00', 'R73.03', 'Z87.891', 'Z68.24'], pos: '11', spec: 'Family medicine' },
      { claim_id: 'M25-140377', svc_dt: '2025-04-08', code: 'G0439', dx: ['Z00.00', 'R73.03', 'Z87.891', 'Z80.0'], pos: '11', spec: 'Family medicine' },
      { claim_id: 'M25-140377', svc_dt: '2025-04-08', code: '83036', dx: ['R73.03'], pos: '81', spec: 'Clinical lab' }
    ],
    pharmacy: [],
    labs: [
      { dt: '2025-04-08', loinc: '4548-4', test: 'Hemoglobin A1c', value: 6.2, unit: '%', flag: 'H', lab: 'Quest' },
      { dt: '2025-04-08', loinc: '2093-3', test: 'Cholesterol, total', value: 196, unit: 'mg/dL', flag: '', lab: 'Quest' },
      { dt: '2025-04-08', loinc: '2085-9', test: 'HDL cholesterol', value: 44, unit: 'mg/dL', flag: '', lab: 'Quest' },
      { dt: '2025-04-08', loinc: '13457-7', test: 'LDL cholesterol (calc)', value: 118, unit: 'mg/dL', flag: '', lab: 'Quest' },
      { dt: '2025-04-08', loinc: '1742-6', test: 'ALT', value: 33, unit: 'U/L', flag: '', lab: 'Quest' },
      { dt: '2025-04-08', loinc: '1920-8', test: 'AST', value: 30, unit: 'U/L', flag: '', lab: 'Quest' },
      { dt: '2025-04-08', loinc: '777-3', test: 'Platelets', value: 214, unit: '10*3/uL', flag: '', lab: 'Quest' }
    ],
    gaps: [{ measure: 'COL-E', name: 'Colorectal cancer screening', status: 'met', evidence: '45385 on 2019-05-10' }],
    recall: {}
  }
};

/* ------------------------------------------------------------ ingestion */
const LAYERS = ['elig', 'medical', 'pharmacy', 'labs', 'report'];
const LAYER_NAME = {
  ko: { none: '데이터 없음', elig: '가입 정보', medical: '의료 청구', pharmacy: '약국 청구', labs: '검사 결과 피드', gaps: '케어 갭 목록', report: '한국 결과지' },
  en: { none: 'No data', elig: 'Eligibility', medical: 'Medical claims', pharmacy: 'Pharmacy claims', labs: 'Lab feed', gaps: 'Care-gap list', report: 'Korean report' }
};
const monthsBetween = (a, b) => (new Date(b) - new Date(a)) / (1000 * 3600 * 24 * 30.44);
const yrsAgo = (d, asOf) => monthsBetween(d, asOf) / 12;
const T = (ko, en) => ({ ko, en });

function ingest(file, on, asOf) {
  asOf = asOf || '2026-11-23';
  const out = { answers: {}, src: {}, partial: {}, planDone: {}, claims: {}, usLabs: null, rx: {}, top: {}, used: [] };
  const set = (qid, v, src, row, txt) => { out.answers[qid] = v; out.src[qid] = { src, row, ko: txt.ko, en: txt.en }; };
  const done = (qid, src, row, txt) => { out.planDone[qid] = true; out.src[qid] = { src, row, ko: txt.ko, en: txt.en }; };
  const note = (qid, src, row, txt) => { out.partial[qid] = { src, row, ko: txt.ko, en: txt.en }; };
  const use = (layer, i, ko, en) => out.used.push({ layer, i, ko, en });

  if (on.elig && file.elig) {
    const e = file.elig;
    out.top.birthYear = +e.dob.slice(0, 4); out.top.birthMonth = +e.dob.slice(5, 7); out.top.sex = e.sex;
    out.src.birthYear = { src: 'elig', ko: `가입 정보 생년월일 ${e.dob}`, en: `Eligibility DOB ${e.dob}` };
    out.src.sex = { src: 'elig', ko: `가입 정보 성별 ${e.sex}`, en: `Eligibility sex ${e.sex}` };
    use('elig', 'dob', '생년월일, 성별: 질문 생략', 'DOB, sex: questions skipped');
    const lang = { KOR: ['한국어', 'Korean'], VIE: ['베트남어', 'Vietnamese'], CHI: ['중국어', 'Chinese'] }[e.lang_spoken];
    if (lang || /Korean|Vietnamese|Chinese/.test(e.race_self)) {
      const raceKo = { Korean: '한국계', Vietnamese: '베트남계', Chinese: '중국계' }[(e.race_self.split(': ')[1] || '')];
      note('country', 'elig', 'lang', T(`가입 정보에 선호 언어 ${lang ? lang[0] : ''}${raceKo ? `, 인종 ${raceKo}` : ''}로 되어 있어요. 태어난 나라는 가입 정보에 없어서 확인만 해요.`, `Eligibility shows preferred language ${lang ? lang[1] : ''}${/:/.test(e.race_self) ? `, race ${e.race_self}` : ''}. Birth country is not in plan data, so we only confirm it.`));
      use('elig', 'lang_spoken', '선호 언어, 인종: 출생국 질문을 확인형으로', 'Language, race: birth-country question becomes a confirmation');
    }
  }
  if (on.medical && file.medical) {
    const rows = file.medical.map((r, i) => Object.assign({ i }, r));
    const latest = codes => rows.filter(r => codes.includes(r.code)).sort((a, b) => b.svc_dt.localeCompare(a.svc_dt))[0];
    const anyDx = re => rows.filter(r => r.dx.some(d => re.test(d)));
    // colonoscopy
    const co = latest(CPT.colo);
    if (co) {
      const y = yrsAgo(co.svc_dt, asOf);
      set('colo', y < 5 ? 'lt5' : y < 10 ? '5to10' : 'gt10', 'medical', co.i, T(`청구: ${co.svc_dt} 대장내시경 (CPT ${co.code})`, `Claims: colonoscopy ${co.svc_dt} (CPT ${co.code})`));
      out.claims.colonoscopy = co.svc_dt;
      use('medical', co.i, '대장내시경 날짜: 질문 생략', 'Colonoscopy date: question skipped');
      const sameDay = rows.filter(r => r.svc_dt === co.svc_dt);
      const polypDx = sameDay.flatMap(r => r.dx).find(d => DX.colonPolyp.test(d));
      if (polypDx) {
        note('coloPolyp', 'medical', co.i, T(`청구에 용종 진단 ${polypDx}와 조직검사(88305)가 있어요. 개수와 크기는 청구에 없어서 물어봐요.`, `Claims show polyp diagnosis ${polypDx} with pathology (88305); number and size are not in claims, so we ask.`));
        use('medical', co.i, `용종 진단 ${polypDx}: 용종 질문을 확인형으로`, `Polyp dx ${polypDx}: polyp question becomes a confirmation`);
      } else { set('coloPolyp', 'none', 'medical', co.i, T('청구: 대장내시경에 용종 진단 코드 없음', 'Claims: no polyp diagnosis on the colonoscopy')); }
    }
    // upper endoscopy
    const eg = latest(CPT.egd);
    if (eg) {
      const y = yrsAgo(eg.svc_dt, asOf);
      set('egd', y < 2 ? 'lt2' : y < 5 ? '2to5' : 'gt5', 'medical', eg.i, T(`청구: ${eg.svc_dt} 위내시경 (CPT ${eg.code})`, `Claims: upper endoscopy ${eg.svc_dt} (CPT ${eg.code})`));
      const dx = rows.filter(r => r.svc_dt === eg.svc_dt).flatMap(r => r.dx);
      const f = dx.some(d => DX.gim.test(d)) ? 'gim' : dx.some(d => DX.atrophic.test(d)) ? 'atrophic' : eg.code === '43239' ? 'normal' : null;
      if (f) set('egdFinding', f, 'medical', eg.i, T(`청구 진단 코드: ${dx.join(', ')}`, `Claim diagnoses: ${dx.join(', ')}`));
      use('medical', eg.i, '위내시경 날짜와 소견 코드', 'Endoscopy date and finding codes');
    }
    // hepatitis B
    const hb = anyDx(DX.chronicHbv);
    if (hb.length) {
      const r0 = hb.sort((a, b) => b.svc_dt.localeCompare(a.svc_dt))[0];
      set('hbv', 'carrier', 'medical', r0.i, T(`청구: 만성 B형간염 진단 ${r0.dx.find(d => DX.chronicHbv.test(d))}`, `Claims: chronic hepatitis B ${r0.dx.find(d => DX.chronicHbv.test(d))}`));
      out.claims.hbvDx = true;
      use('medical', r0.i, 'B형간염 진단: 상태 질문 생략', 'HBV diagnosis: status question skipped');
      const care = latest(CPT.hbvDna.concat(CPT.liverUs, ['80076']));
      if (care) {
        const m = monthsBetween(care.svc_dt, asOf);
        set('hbvCare', m < 6 ? 'lt6' : m < 12 ? '6to12' : m < 36 ? '1to3' : 'gt3', 'medical', care.i, T(`청구: 마지막 간 검사 ${care.svc_dt} (CPT ${care.code}), ${Math.round(m)}개월 전`, `Claims: last liver test ${care.svc_dt} (CPT ${care.code}), ${Math.round(m)} months ago`));
        out.claims.lastLiverTestMonths = Math.round(m);
        use('medical', care.i, '마지막 간 검사 날짜: 진료 질문 생략', 'Last liver test: care question skipped');
      }
    } else {
      const sc = latest(CPT.hbvScreen);
      if (sc) { note('hbv', 'medical', sc.i, T(`청구에 ${sc.svc_dt} B형간염 검사(${sc.code})가 있어요. 결과는 청구에 없어서 물어봐요.`, `Claims show a hepatitis B test ${sc.svc_dt} (${sc.code}); results are not in claims, so we ask.`)); use('medical', sc.i, 'B형간염 검사 청구: 결과만 확인', 'HBV test claim: confirm result only'); }
    }
    // H. pylori
    const hpDx = anyDx(DX.hpylori);
    if (hpDx.length) { set('hp', 'pos_untreated', 'medical', hpDx[0].i, T('청구: 헬리코박터 감염 진단 B96.81', 'Claims: H. pylori infection B96.81')); use('medical', hpDx[0].i, '헬리코박터 진단', 'H. pylori diagnosis'); }
    // TB
    const tbDx = anyDx(DX.ltbi); const ig = latest(CPT.igra);
    if (tbDx.length) set('tb', 'pos_untreated', 'medical', tbDx[0].i, T('청구: 잠복결핵 진단', 'Claims: latent TB diagnosis'));
    else if (ig) note('tb', 'medical', ig.i, T(`청구에 ${ig.svc_dt} 결핵 혈액검사(${ig.code})가 있어요. 결과만 확인해요.`, `Claims show an IGRA on ${ig.svc_dt}; we confirm the result only.`));
    // smoking
    const cur = anyDx(DX.smokeCurrent), frm = anyDx(DX.smokeFormer);
    if (cur.length) { set('smoke', 'current', 'medical', cur[0].i, T(`청구: 니코틴 의존 ${cur[0].dx.find(d => DX.smokeCurrent.test(d))} (현재 흡연)`, `Claims: nicotine dependence ${cur[0].dx.find(d => DX.smokeCurrent.test(d))} (current)`)); use('medical', cur[0].i, '현재 흡연 코드: 흡연 질문 생략, 흡연량은 물어봄', 'Current smoking code: skip status, still ask pack-years'); }
    else if (frm.length) { set('smoke', 'former', 'medical', frm[0].i, T('청구: 과거 니코틴 의존 Z87.891 (과거 흡연)', 'Claims: history of nicotine dependence Z87.891')); use('medical', frm[0].i, '과거 흡연 코드: 흡연 질문 생략, 흡연량과 금연 연도는 물어봄', 'Former smoking code: skip status, still ask pack-years and quit year'); }
    // BMI band
    const bm = rows.filter(r => r.dx.some(d => DX.bmi.test(d))).sort((a, b) => b.svc_dt.localeCompare(a.svc_dt))[0];
    if (bm) { const m = bm.dx.find(d => DX.bmi.test(d)).match(DX.bmi); const v = +(m[1] + m[2]) + 0.5; out.claims.bmi = v; done('bmi', 'medical', bm.i, T(`청구: BMI 코드 ${bm.dx.find(d => DX.bmi.test(d))} (${m[1]}${m[2]}대)`, `Claims: BMI code ${bm.dx.find(d => DX.bmi.test(d))}`)); use('medical', bm.i, 'BMI 범위 코드: 키와 몸무게 질문 생략', 'BMI band code: height and weight skipped'); }
    // glycemia
    const dmr = anyDx(DX.dm), pre = anyDx(DX.prediabetes);
    if (dmr.length) set('dm', 'dm', 'medical', dmr[0].i, T('청구: 당뇨 진단 E11', 'Claims: diabetes E11'));
    else if (pre.length) { set('dm', 'pre', 'medical', pre[0].i, T(`청구: 당뇨 전단계 ${pre[0].dx.find(d => DX.prediabetes.test(d))}`, `Claims: prediabetes ${pre[0].dx.find(d => DX.prediabetes.test(d))}`)); use('medical', pre[0].i, '당뇨 전단계 코드: 당뇨 질문 생략', 'Prediabetes code: diabetes question skipped'); }
    // screening dates
    const mm = latest(CPT.mammo);
    if (mm) { const y = yrsAgo(mm.svc_dt, asOf); set('mammo', y < 2 ? 'lt2' : 'gt2', 'medical', mm.i, T(`청구: ${mm.svc_dt} 유방촬영 (CPT ${mm.code})`, `Claims: mammogram ${mm.svc_dt} (CPT ${mm.code})`)); out.claims.mammogram = mm.svc_dt; use('medical', mm.i, '유방촬영 날짜: 질문 생략', 'Mammogram date: question skipped'); }
    const cx = latest(CPT.cervix);
    if (cx) out.claims.cervix = cx.svc_dt;
    if (latest(CPT.hcv)) out.claims.hcvTested = true;
    // family history code is only a hint: Z80.0 covers every digestive organ
    const fhd = anyDx(DX.fhDigestive);
    if (fhd.length) { note('fh', 'medical', fhd[0].i, T('청구에 소화기암 가족력 코드 Z80.0이 있어요. 어느 장기인지 코드에 없어서 물어봐요.', 'Claims carry Z80.0 (family history of digestive cancer), which does not say which organ, so we ask.')); use('medical', fhd[0].i, '가족력 코드 Z80.0: 가족력 질문을 확인형으로', 'Z80.0: family question becomes a confirmation'); }
  }
  if (on.pharmacy && file.pharmacy && file.pharmacy.length) {
    const rows = file.pharmacy.map((r, i) => Object.assign({ i }, r)).sort((a, b) => b.fill_dt.localeCompare(a.fill_dt));
    const last = re => rows.find(r => re.test(r.drug));
    const ppi = last(RX.ppi);
    if (ppi && monthsBetween(ppi.fill_dt, asOf) < 6) { out.rx.ppi = { drug: ppi.drug.split(' ')[0], date: ppi.fill_dt }; use('pharmacy', ppi.i, '위산 억제제 복용: 헬리코박터 검사 2주 전 중단 안내 추가', 'PPI use: hold 2 weeks before H. pylori testing'); }
    const reg = last(RX.hpRegimen);
    if (reg) { set('hp', 'pos_treated_unconfirmed', 'pharmacy', reg.i, T(`약국 청구: ${reg.fill_dt} 제균 치료제 ${reg.drug}`, `Pharmacy: eradication regimen ${reg.drug} on ${reg.fill_dt}`)); use('pharmacy', reg.i, '제균 치료 조제: 헬리코박터 질문 생략', 'Eradication fill: H. pylori question skipped'); }
    const av = last(RX.hbvAntiviral);
    if (av) { set('hbv', 'carrier', 'pharmacy', av.i, T(`약국 청구: B형간염 항바이러스제 ${av.drug}`, `Pharmacy: HBV antiviral ${av.drug}`)); if (monthsBetween(av.fill_dt, asOf) < 6) set('hbvCare', 'lt6', 'pharmacy', av.i, T(`약국 청구: ${av.fill_dt} 항바이러스제 조제`, `Pharmacy: antiviral filled ${av.fill_dt}`)); }
    const mf = last(RX.metformin);
    if (mf && !out.answers.dm) set('dm', 'pre', 'pharmacy', mf.i, T(`약국 청구: ${mf.drug}`, `Pharmacy: ${mf.drug}`));
    const st = last(RX.statin);
    if (st) out.rx.statin = { drug: st.drug, date: st.fill_dt };
  }
  if (on.labs && file.labs && file.labs.length) {
    const L = {}; let dt = null;
    file.labs.forEach((r, i) => {
      const k = LOINC[r.loinc] || (r.local === 'HBVQNT' ? 'hbvDna' : r.local === 'HBEAG' ? 'hbeag' : null);
      if (!k) return;
      if (L[k] == null || r.dt > L[k + '_dt']) { L[k] = k === 'hbeag' ? (/pos/i.test(r.value) ? 'pos' : 'neg') : r.value; L[k + '_dt'] = r.dt; L[k + '_i'] = i; }
      if (!dt || r.dt > dt) dt = r.dt;
    });
    out.usLabs = Object.assign({ date: dt, lab: file.labs[0].lab }, L);
    if (L.a1c != null) { done('dm', 'labs', L.a1c_i, T(`검사 결과 피드: ${L.a1c_dt} 당화혈색소 ${L.a1c}% (LOINC 4548-4)`, `Lab feed: A1c ${L.a1c}% on ${L.a1c_dt} (LOINC 4548-4)`)); use('labs', L.a1c_i, '당화혈색소 수치: 당뇨 질문 생략', 'A1c value: diabetes question skipped'); }
    if (L.hbsag != null) {
      const v = L.hbsag === 'Positive' ? 'carrier' : (L.antiHbs != null && +L.antiHbs >= 10) ? 'immune' : 'negative';
      set('hbv', v, 'labs', L.hbsag_i, T(`검사 결과 피드: HBsAg ${L.hbsag}${L.antiHbs != null ? `, anti-HBs ${L.antiHbs}` : ''}`, `Lab feed: HBsAg ${L.hbsag}${L.antiHbs != null ? `, anti-HBs ${L.antiHbs}` : ''}`));
    }
    if (L.hbvDna != null) use('labs', L.hbvDna_i, 'HBV DNA, HBeAg: 간암 위험 범위 좁힘', 'HBV DNA, HBeAg: narrows liver cancer risk');
    ['tc', 'ldl', 'alt', 'plt'].forEach(k => { if (L[k] != null) use('labs', L[k + '_i'], '혈액 수치: 심혈관 위험, 간 섬유화 계산', 'Values feed heart and liver-fibrosis scores'); });
  }
  return out;
}

/* apply ingested data to a blank profile */
function applyTo(p, ing) {
  Object.assign(p, ing.top);
  p.answers = Object.assign({}, p.answers || {}, ing.answers);
  p.ansSrc = ing.src; p.planDone = ing.planDone; p.partial = ing.partial; p.rxFlags = ing.rx;
  p.claims = Object.assign({}, p.claims || {}, ing.claims);
  if (ing.usLabs) p.usLabs = ing.usLabs;
  return p;
}

/* run the adaptive intake for one data combination and report what happened to every question */
function trace(A, persona, file, on, asOf) {
  asOf = asOf || '2026-11-23';
  const ing = ingest(file, on, asOf);
  const p = applyTo({ name: persona.name, answers: {}, claims: {}, plan: file.plan || persona.plan }, ing);
  if (on.report && persona.rawRecord) p.record = A.parseRecord(persona.rawRecord);
  const answerOf = q => {
    if (['country', 'birthYear', 'sex', 'arrivalYear'].includes(q.id)) return persona[q.id];
    if (q.id === 'record') return on.report && persona.rawRecord ? 'upload' : 'none';
    if (q.id === 'hx') return A.hxFromAnswers(!on.report && file.recall ? Object.assign({}, persona.answers, file.recall) : persona.answers);
    if (q.id === 'scr') return A.scrFromAnswers(A.scrRows(p), !on.report && file.recall ? Object.assign({}, persona.answers, file.recall) : persona.answers);
    const src = !on.report && file.recall && file.recall[q.id] !== undefined ? file.recall : persona.answers;
    if (q.id === 'bmi') { const s = !on.report && file.recall && file.recall.height ? file.recall : persona.answers; return { height: s.height || 160, weight: s.weight || 60 }; }
    const v = src[q.id];
    return v !== undefined ? v : (q.type === 'multi' ? ['none'] : 'unknown');
  };
  const asked = []; let r, g = 0;
  while ((r = A.nextQuestionVOI(p, asOf)) && r.q && g++ < 45) {
    asked.push({ id: r.q.id, voi: r.voi, phase: r.phase, partial: p.partial && p.partial[r.q.id] ? p.partial[r.q.id] : null });
    r.q.apply(p, answerOf(r.q));
  }
  const res = A.evaluate(p, { asOf });
  const askedIds = new Set(asked.map(a => a.id));
  const rows = A.QUESTIONS.map(q => {
    if (askedIds.has(q.id)) { const a = asked.find(z => z.id === q.id); return { id: q.id, st: a.partial ? 'confirm' : 'ask', note: a.partial, order: asked.indexOf(a) + 1 }; }
    const s = p.ansSrc && p.ansSrc[q.id];
    if (s) return { id: q.id, st: 'data', src: s.src, note: s };
    if (!q.when(p)) return { id: q.id, st: 'na' };
    if (p.record && q.done(p) && !(p.planDone && p.planDone[q.id])) return { id: q.id, st: 'data', src: 'report', note: { ko: '한국 결과지에서 확인', en: 'Found in the Korean report' } };
    return { id: q.id, st: 'skip' };
  });
  ['birthYear', 'sex'].forEach(id => { const s = p.ansSrc && p.ansSrc[id]; const row = rows.find(z => z.id === id); if (s && row && row.st !== 'ask') Object.assign(row, { st: 'data', src: 'elig', note: s }); });
  return { p, res, rows, asked, used: ing.used, ing };
}

const api = { FILES, CPT, DX, RX, LOINC, LAYERS, LAYER_NAME, ingest, applyTo, trace };
if (typeof module !== 'undefined' && module.exports) module.exports = api;
else root.AnsimPlanData = api;
})(typeof window !== 'undefined' ? window : globalThis);
