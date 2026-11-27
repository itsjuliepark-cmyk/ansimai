/* Ansim end-to-end evaluation set (v1, 2026-11-24)
   21 fictional members whose Korean comprehensive checkup reports are modeled on one real member's report format
   (three rounds of a Korean comprehensive checkup: summary page, result tables with past columns, imaging and endoscopy readings).
   All names, numbers and clinics are fictional. Expected answers were written from the cited guidelines BEFORE running the engine,
   and are waiting for physician review.

   Each case:
     profile   what the member enters on the basics screen
     truth     what the member would answer if asked (the oracle for the intake simulation)
     report    what is printed on the report (rendered to images; also the ground truth for the reader)
     expect.must    item id (or "a|b" alternatives) -> least urgent acceptable tier (urgent < now < next < routine < info < done)
     expect.not     items that must not be suggested (done or info allowed)
     expect.notAsk  questions or tests-screen rows that the report already answers, so asking them again is a failure
     expect.read    extra checks on the record the reader produced (path -> value)
     expect.basis   guideline basis for the clinician reviewer */
'use strict';
const ASOF = '2026-11-24';

// result-table vocabulary: Korean comprehensive checkup labels as printed, unit, reference by sex
const LAB = {
  hb: ['혈색소 (Hb)', 'g/dL', { F: [12, 16], M: [13, 17] }],
  wbc: ['백혈구 (WBC)', '10³/µL', [4, 10]],
  plt: ['혈소판 (PLT)', '10³/µL', [150, 370]],
  mcv: ['평균적혈구용적 (MCV)', 'fL', [80, 100]],
  ferritin: ['페리틴 (Ferritin)', 'ng/mL', { F: [13, 150], M: [30, 400] }],
  ast: ['AST (SGOT)', 'U/L', [0, 40]],
  alt: ['ALT (SGPT)', 'U/L', [0, 40]],
  ggt: ['감마지티피 (γ-GTP)', 'U/L', { F: [8, 35], M: [11, 63] }],
  tc: ['총콜레스테롤', 'mg/dL', [0, 199]],
  hdl: ['HDL 콜레스테롤', 'mg/dL', [41, 999]],
  ldl: ['LDL 콜레스테롤', 'mg/dL', [0, 129]],
  tg: ['중성지방', 'mg/dL', [0, 149]],
  fpg: ['공복혈당 (FBS)', 'mg/dL', [70, 99]],
  a1c: ['당화혈색소 (HbA1c)', '%', [4.0, 5.6]],
  cr: ['크레아티닌', 'mg/dL', { F: [0.5, 0.9], M: [0.7, 1.2] }],
  egfr: ['신사구체여과율 (eGFR)', 'mL/min/1.73m²', [60, 999]],
  uric: ['요산', 'mg/dL', { F: [2.5, 6.2], M: [3.4, 7.0] }],
  tsh: ['TSH (갑상선자극호르몬)', 'µIU/mL', [0.35, 4.94]],
  afp: ['AFP', 'ng/mL', [0, 7.0]],
  cea: ['CEA', 'ng/mL', [0, 5.0]],
  ca199: ['CA19-9', 'U/mL', [0, 37]],
  ca125: ['CA125', 'U/mL', [0, 35]],
  psa: ['PSA', 'ng/mL', [0, 4.0]]
};
const SERO = {
  hbsag: ['HBs Ag (B형간염 표면항원)', 'COI', '<1.0 음성'],
  antihbs: ['Anti-HBs (B형간염 표면항체)', 'mIU/mL', '≥10 양성'],
  antihbc: ['Anti-HBc (B형간염 코어항체)', 'COI', '<1.0 음성'],
  hbeag: ['HBe Ag (B형간염 e항원)', 'COI', '<1.0 음성'],
  hcv: ['Anti-HCV (C형간염 항체)', 'COI', '<1.0 음성'],
  hav: ['HAV IgG (A형간염 항체)', '', '음성'],
  hp_igg: ['H. pylori IgG 항체', 'U/mL', '<10 음성'],
  uprot: ['요단백', '', '음성']
};
// canonical Korean labels the rules engine reads (same as the reader's normalized output)
const CANON = { hb: '혈색소', ferritin: '페리틴', mcv: '평균적혈구용적 (MCV)', plt: '혈소판', ast: 'AST (SGOT)', alt: 'ALT (SGPT)', ggt: '감마지티피', tc: '총콜레스테롤', hdl: 'HDL 콜레스테롤', ldl: 'LDL 콜레스테롤', tg: '중성지방', fpg: '공복혈당', a1c: '당화혈색소', cr: '크레아티닌', egfr: '신사구체여과율', tsh: 'TSH', afp: 'AFP', cea: 'CEA', ca199: 'CA19-9', psa: 'PSA',
  hbsag: 'B형간염 표면항원', antihbs: 'B형간염 표면항체', antihbc: 'B형간염 코어항체 (anti-HBc)', hcv: 'C형간염 항체', hp_igg: '헬리코박터 IgG 항체', hp_direct: '헬리코박터 CLO 검사', uprot: '요단백',
  hbeag: 'B형간염 e항원', ecg: '심전도', cac: '관상동맥 석회화 점수', hpv: 'HPV 검사', egd: '위내시경', ugi: '위장조영촬영', colo: '대장내시경', fit: '분변잠혈', abd_us: '복부초음파', thy_us: '갑상선 초음파', mammo: '유방촬영술', breast_us: '유방초음파', dxa: '골밀도', pap: '자궁경부 세포검사', cxr: '흉부 X선', ldct: '저선량 흉부CT' };
const TEXT_LABEL = { cac: '관상동맥 석회화 CT', egd: '위내시경', colo: '대장내시경', fit: '분변잠혈검사 (FIT)', abd_us: '복부초음파', thy_us: '갑상선초음파', mammo: '유방촬영', breast_us: '유방초음파', dxa: '골밀도검사 (DXA)', pap: '자궁경부세포검사', cxr: '흉부 X선', ldct: '저선량 흉부 CT', pelvic_us: '골반초음파 (부인과)', ecg: '심전도', hp_direct: '헬리코박터 (CLO) 검사', brain_mri: '뇌 MRI' };

const base = a => Object.assign({ symptoms: ['none'], fh: ['none'], smoke: 'never', rawFish: 'never' }, a);
const NORMAL_TM = (sex) => sex === 'F' ? { afp: 2.4, cea: 1.1, ca199: 8, ca125: 12 } : { afp: 2.8, cea: 1.9, ca199: 9 };

const CASES = [
  {
    id: 'c01', name: '박서윤', title: '31세 여성, 유방 결절 추적 중, 당화혈색소 경계 (원본 결과지 기준)',
    profile: { country: 'KR', birthYear: 1995, birthMonth: 7, sex: 'F', arrivalYear: 2026 },
    truth: base({ dm: 'no' }),
    report: {
      date: '2026-05-20', prior: ['2025-12-10', '2023-12-12'], kind: '종합검진 (여성 정밀)',
      meas: { height: 163.0, weight: 51.0, waist: 66, bp: '96/66' },
      labs: { hb: [13.1, 13.4, 12.9], wbc: [5.2], plt: [397, 362, 351], ast: [18, 20, 17], alt: [12, 14, 11], ggt: [11], tc: [205, 233, 251], hdl: [62, 60, 64], ldl: [138, 166, 174], tg: [65, 72, 70], fpg: [92, 99, 85], a1c: [5.7, 5.8, 5.6], cr: [0.68], egfr: [112], uric: [4.1], tsh: [1.92] },
      sero: { hbsag: ['음성 (0.32)', '음성', '음성'], antihbs: ['양성 (19.7)', '양성 (23.4)', '양성 (21.0)'], hcv: ['음성 (0.08)', '음성', '음성'], hav: ['양성'], uprot: ['음성'] },
      tm: { afp: 2.1, cea: 0.9, ca199: 6, ca125: 14 },
      text: [
        ['egd', '식도: 정상. 위: 만성 표재성 위염, 전정부 미란성 위염. 십이지장: 정상. 조직검사 미시행. CLO 검사 미시행.'],
        ['breast_us', '양측 유방에 다발성 고형 결절. 가장 큰 결절은 우측 10시 방향 0.81 cm 저에코 결절 (C3, 이전 0.70 cm). 좌측 다발성 낭종 (C2). 6개월 후 추적 유방초음파 권유.'],
        ['mammo', '치밀유방 (불균질 치밀, C). 종괴나 미세석회화 없음. BI-RADS 1.'],
        ['pap', 'Negative for intraepithelial lesion or malignancy, reactive cellular changes (반응성 세포 변화).'],
        ['pelvic_us', '자궁 근종 0.68 cm. 양측 난소 정상.'],
        ['abd_us', '간, 담낭, 췌장, 비장, 신장 특이 소견 없음.'],
        ['thy_us', '양측 갑상선 특이 소견 없음.'],
        ['cxr', '특이 소견 없음.'], ['ecg', '정상 동리듬.'], ['brain_mri', '특이 소견 없음.']
      ],
      summary: ['유방초음파: 양측 다발성 결절 (최대 0.81 cm, C3). 6개월 후 추적 검사 권유.', '당화혈색소 5.7% 경계: 식이 조절과 운동, 1년 후 재검.', '위내시경: 만성 표재성 위염, 미란성 위염. 1년 후 위내시경 권유.', '혈소판 397 경도 상승: 6개월 후 재검.', 'B형간염 항체 양성 (면역), C형간염 음성.']
    },
    expect: {
      must: { 'breast_us_fu|mammo_add': 'now', predm: 'next', hp_test: 'routine', hbv_immune: 'done', hcv_done: 'done', cervix_done: 'done' },
      not: ['mammo_due', 'mammo_us_only', 'egd_screen', 'gim_egd', 'crc_due', 'dm_screen', 'dm_confirm', 'hbv_vaccine', 'hbv_screen', 'hcv_screen', 'statin', 'ldl190'],
      notAsk: ['hbv', 'hcvAns', 'egd', 'cervix', 'dm'],
      read: { 'labs.a1c': 5.7, 'labs.ldl': 138, 'labs.plt': 397, 'antiHbs': 'pos', 'hbsag': 'neg', 'hcv': 'neg', 'breastUs.birads': 3, 'pap.result': 'neg' },
      maxScreens: 7,
      basis: 'ACR BI-RADS 3: short-interval (6-month) follow-up; ADA 2025: A1C 5.7 to 6.4 is prediabetes, retest yearly; ACG 2024 H. pylori (erosive gastritis, first-generation immigrant from high-prevalence region); USPSTF cervical every 3 years by cytology.'
    }
  },
  {
    id: 'c02', name: '정민호', title: '52세 남성, B형간염 표면항원 양성인데 모르고 지냄, 흡연', photo: true,
    profile: { country: 'KR', birthYear: 1974, birthMonth: 2, sex: 'M', arrivalYear: 2024 },
    truth: base({ smoke: 'current', packYears: 25, hp: 'pos_untreated', hbv: 'unknown', hbvCare: 'gt3', colo: 'gt10', dm: 'no' }),
    report: {
      date: '2026-03-10', kind: '종합검진',
      meas: { height: 171.0, weight: 72.0, waist: 88, bp: '134/86' },
      labs: { hb: [15.2], wbc: [7.1], plt: [182], ast: [41], alt: [58], ggt: [72], tc: [196], hdl: [44], ldl: [121], tg: [158], fpg: [97], a1c: [5.5], cr: [0.95], egfr: [90], uric: [6.4], tsh: [2.3] },
      sero: { hbsag: ['양성 (2,418.0)'], antihbs: ['음성 (2.0)'], hcv: ['음성 (0.11)'], uprot: ['음성'] },
      tm: { afp: 3.2, cea: 2.9, ca199: 11, psa: 0.9 },
      text: [
        ['egd', '만성 위축성 위염 (전정부, 경도). 조직검사 미시행.'],
        ['hp_direct', 'CLO 검사 양성.'],
        ['abd_us', '간 실질 에코 증가, 경도 지방간. 간 내 결절 없음. 담낭 용종 0.3 cm.'],
        ['cxr', '특이 소견 없음.'], ['ecg', '정상 동리듬.']
      ],
      summary: ['B형간염 표면항원 양성: 소화기내과(간) 진료와 HBV DNA, 간초음파 정기 검사 필요.', '간기능 수치(ALT 58) 경도 상승, 경도 지방간.', '만성 위축성 위염, 헬리코박터 양성: 제균 치료 권유.']
    },
    expect: {
      must: { hcc_surv: 'now', 'hp_treat|hp_confirm': 'next', crc_due: 'next', ldct: 'next', quit: 'next' },
      not: ['hbv_screen', 'hbv_vaccine', 'hbv_immune', 'hp_test'],
      notAsk: ['hbv', 'egd'],
      read: { hbsag: 'pos', 'labs.alt': 58, 'hp.result': 'pos', 'egd.findings': ['atrophic'], 'fatty.grade': 'mild' },
      maxScreens: 8,
      basis: 'AASLD 2018 HBV: HCC surveillance every 6 months for Asian men over 40 with chronic HBV, plus HBV DNA and HBeAg; ACG 2024: treat all positive H. pylori tests; USPSTF 2021 CRC 45 to 75; USPSTF 2021 lung 50 to 80 with 20+ pack-years.'
    }
  },
  {
    id: 'c03', name: '최영숙', title: '63세 여성, 장상피화생과 헬리코박터 양성, 대장 선종 2개 절제, 골다공증',
    profile: { country: 'KR', birthYear: 1963, birthMonth: 4, sex: 'F', arrivalYear: 2019 },
    truth: base({ fh: ['gastric'], fhGastricDetail: '1old', hp: 'pos_untreated', dm: 'pre', dxaAns: 'lt2', dxaRes: 'osteoporosis' }),
    report: {
      date: '2025-09-18', prior: ['2023-09-20'], kind: '종합검진',
      meas: { height: 155.0, weight: 53.0, waist: 78, bp: '128/78' },
      labs: { hb: [12.8, 12.9], wbc: [5.8], plt: [241], ast: [22], alt: [17], ggt: [19], tc: [214, 222], hdl: [58, 55], ldl: [128, 139], tg: [140, 150], fpg: [104, 101], a1c: [5.9, 5.8], cr: [0.71], egfr: [86], uric: [4.6], tsh: [2.4] },
      sero: { hbsag: ['음성 (0.41)'], antihbs: ['양성 (45.2)'], hcv: ['음성 (0.05)'], uprot: ['음성'] },
      tm: { afp: 2.0, cea: 1.4, ca199: 10, ca125: 9 },
      text: [
        ['egd', '만성 위축성 위염, 장상피화생 (전정부 및 체부). 조직검사: 장상피화생 확인 (완전형과 불완전형 혼재), 이형성 없음.'],
        ['hp_direct', 'CLO 검사 양성.'],
        ['colo', 'S상결장 0.6 cm 용종 1개, 횡행결장 0.4 cm 용종 1개 절제. 조직검사: 관상선종 2개, 고도 이형성 없음.'],
        ['mammo', '치밀유방 (C). 특이 소견 없음. BI-RADS 1.'],
        ['dxa', '요추 T-score -2.6, 대퇴골 경부 T-score -2.1. 골다공증.'],
        ['pap', 'Negative for intraepithelial lesion or malignancy.'],
        ['abd_us', '특이 소견 없음.'], ['cxr', '특이 소견 없음.']
      ],
      summary: ['위: 장상피화생 (전정부, 체부), 헬리코박터 양성. 제균 치료 후 1년 뒤 위내시경 권유.', '대장 관상선종 2개 절제. 3~5년 후 대장내시경 권유.', '골다공증 (요추 T-score -2.6): 내분비내과 진료 권유.', '공복혈당장애 (공복혈당 104, 당화혈색소 5.9).']
    },
    expect: {
      must: { 'hp_treat|hp_confirm': 'next', gim_egd: 'routine', crc_done: 'done', osteo_tx: 'next', mammo_done: 'done', predm: 'next', cervix_done: 'done', hbv_immune: 'done', hcv_done: 'done' },
      not: ['crc_due', 'mammo_due', 'egd_screen', 'hp_test', 'dxa', 'hbv_vaccine', 'hcv_screen'],
      notAsk: ['egd', 'colo', 'mammo', 'cervix', 'dxaAns', 'hbv', 'hcvAns'],
      read: { 'egd.findings': ['atrophic', 'gim'], 'egd.biopsy': true, 'hp.result': 'pos', 'colo.adenomas': 2, 'colo.sizeMm': 6, 'colo.advanced': false, 'dxa.t': -2.6, 'mammo.birads': 1, 'labs.a1c': 5.9 },
      maxScreens: 7,
      basis: 'ACG 2024 H. pylori; AGA 2025 and ACG GIM: high-risk GIM (incomplete, extensive, family history) surveillance about every 3 years; USMSTF 2020: 1 to 2 tubular adenomas under 10 mm, next colonoscopy in 7 to 10 years; USPSTF/BHOF osteoporosis treatment at T-score -2.5 or lower.'
    }
  },
  {
    id: 'c04', name: '한지은', title: '45세 여성, 처음 보는 당뇨 수치, 자궁경부 ASC-US와 HPV 양성',
    profile: { country: 'KR', birthYear: 1981, birthMonth: 9, sex: 'F', arrivalYear: 2010 },
    truth: base({ fh: ['dm'], dm: 'no', colo: 'gt10' }),
    report: {
      date: '2026-06-02', prior: ['2024-06-11'], kind: '종합검진',
      meas: { height: 160.0, weight: 67.5, waist: 86, bp: '126/80' },
      labs: { hb: [13.4], wbc: [6.6], plt: [288], ast: [24], alt: [31], ggt: [28], tc: [252, 231], hdl: [41, 44], ldl: [172, 158], tg: [210, 176], fpg: [131, 109], a1c: [6.7, 6.1], cr: [0.66], egfr: [104], uric: [5.1], tsh: [1.6] },
      sero: { hbsag: ['음성 (0.29)'], antihbs: ['양성 (88.4)'], hcv: ['음성 (0.07)'], hp_igg: ['음성 (3.1)'], uprot: ['음성'] },
      tm: { afp: 1.9, cea: 1.2, ca199: 14, ca125: 18 },
      text: [
        ['egd', '만성 표재성 위염. 조직검사 미시행.'],
        ['mammo', '산재성 섬유선 조직 (B). 양측 양성 석회화. BI-RADS 2.'],
        ['pap', 'ASC-US (비정형 편평세포). HPV 고위험군 양성 (기타 고위험형, 16/18형 음성).'],
        ['abd_us', '경도 지방간.'], ['cxr', '특이 소견 없음.']
      ],
      summary: ['당뇨병 의심 (공복혈당 131, 당화혈색소 6.7%): 내과 진료 권유.', '고콜레스테롤혈증 (LDL 172).', '자궁경부세포검사 ASC-US, HPV 고위험군 양성: 산부인과 진료 (질확대경) 권유.']
    },
    expect: {
      must: { dm_confirm: 'now', cervix_abn: 'now', crc_due: 'next', mammo_done: 'done', 'statin|statin_discuss': 'next', hp_neg: 'done', hbv_immune: 'done', hcv_done: 'done' },
      not: ['dm_screen', 'predm', 'mammo_due', 'cervix_due', 'cervix_done', 'hbv_vaccine', 'hp_test'],
      notAsk: ['cervix', 'mammo', 'egd', 'hbv', 'hcvAns', 'hp'],
      read: { 'labs.a1c': 6.7, 'labs.fpg': 131, 'labs.ldl': 172, 'pap.result': 'abn', 'mammo.birads': 2, 'hp.result': 'neg' },
      maxScreens: 7,
      basis: 'ADA 2025: A1C 6.5 or higher and FPG 126 or higher on the same sample confirm diabetes; ASCCP 2019: ASC-US with positive HPV leads to colposcopy; ADA/ACC: statin for diabetes age 40 to 75; USPSTF CRC from 45.'
    }
  },
  {
    id: 'c05', name: '이준혁', title: '38세 남성, B형간염 항체 없음, C형간염 검사 안 함',
    profile: { country: 'KR', birthYear: 1988, birthMonth: 11, sex: 'M', arrivalYear: 2023 },
    truth: base({ dm: 'no', hcvAns: 'never' }),
    report: {
      date: '2025-11-07', kind: '직장 종합검진',
      meas: { height: 175.0, weight: 75.0, waist: 84, bp: '128/82' },
      labs: { hb: [15.6], wbc: [6.0], plt: [254], ast: [26], alt: [33], ggt: [40], tc: [238], hdl: [49], ldl: [165], tg: [118], fpg: [94], a1c: [5.4], cr: [0.98], egfr: [96], uric: [6.8], tsh: [1.8] },
      sero: { hbsag: ['음성 (0.36)'], antihbs: ['음성 (2.1)'], uprot: ['음성'] },
      tm: { afp: 1.8, cea: 1.5, ca199: 7 },
      text: [['egd', '정상 위 점막. 조직검사 미시행.'], ['abd_us', '특이 소견 없음.'], ['cxr', '특이 소견 없음.'], ['ecg', '정상 동리듬.']],
      summary: ['B형간염 항체 음성: 예방접종 권유.', '고콜레스테롤혈증 (LDL 165): 식이 조절과 운동.']
    },
    expect: {
      must: { hbv_vaccine: 'next', hcv_screen: 'routine' },
      not: ['hbv_screen', 'hbv_immune', 'crc_due', 'egd_screen', 'dm_screen', 'dm_confirm', 'ldl190', 'mammo_due'],
      notAsk: ['hbv', 'egd', 'dm'],
      read: { hbsag: 'neg', antiHbs: 'neg', 'labs.ldl': 165, 'labs.a1c': 5.4 },
      maxScreens: 6,
      basis: 'ACIP 2022: universal hepatitis B vaccination for adults 19 to 59; USPSTF 2020: one-time HCV screening 18 to 79.'
    }
  },
  {
    id: 'c06', name: '김태식', title: '70세 남성, 대변잠혈 양성 후 대장내시경 안 함, PSA 상승, 현재 흡연, 폐 CT 결절',
    profile: { country: 'KR', birthYear: 1956, birthMonth: 1, sex: 'M', arrivalYear: 1998 },
    truth: base({ smoke: 'current', packYears: 35, fh: ['lung'], colo: 'gt10', dm: 'no' }),
    report: {
      date: '2026-04-14', kind: '종합검진 (귀국 검진)',
      meas: { height: 166.0, weight: 64.0, waist: 87, bp: '138/84' },
      labs: { hb: [14.1], wbc: [8.2], plt: [214], ast: [25], alt: [21], ggt: [44], tc: [188], hdl: [46], ldl: [112], tg: [150], fpg: [108], a1c: [6.1], cr: [1.02], egfr: [74], uric: [5.9], tsh: [3.1] },
      sero: { hbsag: ['음성 (0.44)'], antihbs: ['양성 (31.0)'], antihbc: ['양성 (8.20)'], hcv: ['음성 (0.12)'], uprot: ['음성'] },
      tm: { afp: 3.0, cea: 3.8, ca199: 12, psa: 5.8 },
      text: [
        ['fit', '양성.'],
        ['ldct', '우상엽 5 mm 고형 결절, Lung-RADS 2. 경도 폐기종. 12개월 후 저선량 CT 권유.'],
        ['egd', '만성 위축성 위염 (전정부). 조직검사 미시행.'],
        ['abd_us', '좌신장 낭종 1.2 cm. 그 외 특이 소견 없음.'], ['ecg', '1도 방실차단.']
      ],
      summary: ['분변잠혈 양성: 대장내시경 권유.', 'PSA 5.8 상승: 비뇨의학과 진료 권유.', '흉부 CT 우상엽 5 mm 결절 (Lung-RADS 2): 1년 후 추적 CT. 금연 권유.', '공복혈당장애, 당화혈색소 6.1%.']
    },
    expect: {
      must: { colo_followon: 'now', psa_high: 'next', 'ldct': 'done', quit: 'next', aaa: 'next', predm: 'next', hbv_past: 'info' },
      not: ['crc_due', 'crc_done', 'hbv_vaccine', 'hbv_screen', 'hcv_screen'],
      notAsk: ['ldctAns', 'hbv', 'hcvAns', 'egd'],
      read: { 'fit.result': 'pos', 'labs.psa': 5.8, antiHbc: 'pos', 'labs.a1c': 6.1, ldct: 'present' },
      maxScreens: 8,
      basis: 'USMSTF: positive FIT needs colonoscopy (CMS covers follow-on colonoscopy); PSA above 4 at 70 calls for urology review; Lung-RADS 2: annual LDCT; USPSTF 2019 AAA: men 65 to 75 who ever smoked.'
    }
  },
  {
    id: 'c07', name: '응우옌 티 란', title: '58세 여성 (베트남 출생, 한국 거주 후 이주), C형간염 항체 양성, 5년 전 결과지',
    profile: { country: 'VN', birthYear: 1968, birthMonth: 5, sex: 'F', arrivalYear: 2022 },
    truth: base({ hp: 'pos_untreated', hcvAns: 'pos', colo: 'gt10', mammo: 'gt2', cervix: '3to5', dm: 'no' }),
    report: {
      date: '2021-10-26', kind: '국가건강검진 + 암검진',
      meas: { height: 152.0, weight: 49.0, waist: 74, bp: '118/72' },
      labs: { hb: [12.4], plt: [221], ast: [33], alt: [29], ggt: [21], tc: [192], hdl: [57], ldl: [118], tg: [86], fpg: [93], a1c: [5.6], cr: [0.62], egfr: [99] },
      sero: { hbsag: ['음성 (0.30)'], antihbs: ['음성 (1.4)'], hcv: ['양성 (11.62)'], hp_igg: ['양성 (48.0)'], uprot: ['음성'] },
      tm: {},
      text: [
        ['egd', '만성 표재성 위염. 조직검사 미시행.'],
        ['mammo', '특이 소견 없음. BI-RADS 1.'],
        ['pap', '정상 (NILM).']
      ],
      summary: ['C형간염 항체 양성: 소화기내과 진료와 HCV RNA 검사 권유.', '헬리코박터 항체 양성.', 'B형간염 항체 음성: 예방접종 권유.']
    },
    expect: {
      must: { hcv_rna: 'now', 'hp_treat|hp_confirm|hp_test': 'next', crc_due: 'next', mammo_due: 'next', 'cervix_due|cervix_catchup': 'next', 'hbv_vaccine|hbv_complete': 'routine' },
      not: ['mammo_done', 'cervix_done', 'hcv_done', 'hcv_screen', 'hbv_immune'],
      notAsk: ['hbv'],
      read: { hcv: 'pos', hbsag: 'neg', antiHbs: 'neg', 'hp.result': 'pos', 'mammo.birads': 1, 'pap.result': 'neg' },
      maxScreens: 8,
      basis: 'AASLD/IDSA: positive HCV antibody needs HCV RNA; mammogram and cytology from 2021 are past their 2- and 3-year intervals; USPSTF CRC 45 to 75; ACIP 2022 HBV vaccine to 59.'
    }
  },
  {
    id: 'c08', name: '오하린', title: '29세 여성, 모두 정상 (과잉 안내가 없어야 함)',
    profile: { country: 'KR', birthYear: 1997, birthMonth: 3, sex: 'F', arrivalYear: 2025 },
    truth: base({ dm: 'no' }),
    report: {
      date: '2025-08-21', kind: '직장 종합검진',
      meas: { height: 165.0, weight: 56.6, waist: 68, bp: '108/70' },
      labs: { hb: [13.5], wbc: [5.5], plt: [262], ast: [17], alt: [11], ggt: [13], tc: [176], hdl: [68], ldl: [96], tg: [62], fpg: [86], a1c: [5.2], cr: [0.7], egfr: [115], uric: [3.9], tsh: [2.0] },
      sero: { hbsag: ['음성 (0.31)'], antihbs: ['양성 (112.5)'], hcv: ['음성 (0.06)'], uprot: ['음성'] },
      tm: { afp: 1.7, cea: 0.8, ca199: 5, ca125: 16 },
      text: [['egd', '정상 위 점막.'], ['pap', 'Negative for intraepithelial lesion or malignancy.'], ['abd_us', '특이 소견 없음.'], ['thy_us', '특이 소견 없음.'], ['cxr', '특이 소견 없음.']],
      summary: ['특이 소견 없음. 1~2년마다 정기 검진 권유.']
    },
    expect: {
      must: { cervix_done: 'done', hbv_immune: 'done', hcv_done: 'done' },
      not: ['mammo_due', 'mammo_us_only', 'crc_due', 'egd_screen', 'gim_egd', 'dm_screen', 'statin', 'hp_treat', 'hbv_vaccine', 'hcv_screen', 'cervix_due'],
      notAsk: ['hbv', 'hcvAns', 'egd', 'cervix', 'dm'],
      read: { 'labs.a1c': 5.2, 'pap.result': 'neg', antiHbs: 'pos' },
      maxScreens: 6,
      basis: 'USPSTF: nothing beyond routine at 29 with normal results; cytology every 3 years.'
    }
  },
  {
    id: 'c09', name: '강동현', title: '47세 남성, 위 선종 내시경 절제 후 추적, 아버지 위암',
    profile: { country: 'KR', birthYear: 1979, birthMonth: 8, sex: 'M', arrivalYear: 2025 },
    truth: base({ fh: ['gastric'], fhGastricDetail: '1old', hp: 'pos_treated_confirmed', dm: 'no' }),
    report: {
      date: '2025-10-15', kind: '대학병원 종합검진',
      meas: { height: 178.0, weight: 79.0, waist: 89, bp: '124/80' },
      labs: { hb: [15.0], plt: [233], ast: [24], alt: [29], ggt: [35], tc: [201], hdl: [47], ldl: [126], tg: [139], fpg: [99], a1c: [5.6], cr: [1.0], egfr: [91] },
      sero: { hbsag: ['음성 (0.27)'], antihbs: ['양성 (62.0)'], hcv: ['음성 (0.10)'], uprot: ['음성'] },
      tm: { afp: 2.2, cea: 2.0, ca199: 8 },
      text: [
        ['egd', '2025년 4월 위 전정부 1.2 cm 저도 이형성 선종, 내시경 점막하 박리술(ESD) 완전 절제. 이번 검사: ESD 반흔, 재발 소견 없음. 1년 후 추적 위내시경 권유.'],
        ['hp_direct', '제균 치료 후 요소호기검사 음성.'],
        ['colo', '정상. 용종 없음.'],
        ['abd_us', '특이 소견 없음.'], ['cxr', '특이 소견 없음.']
      ],
      summary: ['위 선종 ESD 후 6개월 추적: 재발 없음. 1년 후 위내시경.', '헬리코박터 제균 확인.', '대장내시경 정상.']
    },
    expect: {
      must: { 'gi_neoplasia|egd_due|gim_egd': 'next', crc_done: 'done', 'hp_neg|hp_cured': 'done' },
      not: ['hp_test', 'hp_treat', 'crc_due', 'egd_done'],
      notAsk: ['egd', 'colo', 'hbv', 'hcvAns'],
      read: { 'egd.findings': ['gastric_neoplasia'], 'hp.result': 'neg', 'colo.adenomas': 0 },
      maxScreens: 7,
      basis: 'After ESD for gastric adenoma: endoscopic surveillance at 6 to 12 months, then yearly (AGA 2025, KSGE); test of cure negative means no retest (ACG 2024); USMSTF normal colonoscopy: 10 years.'
    }
  },
  {
    id: 'c10', name: '윤복희', title: '66세 여성, 철결핍 빈혈 (위와 대장 검사가 필요한 신호)', photo: true,
    profile: { country: 'KR', birthYear: 1960, birthMonth: 10, sex: 'F', arrivalYear: 2000 },
    truth: base({ hp: 'never', dm: 'no', dxaAns: 'lt2', dxaRes: 'osteopenia' }),
    report: {
      date: '2026-08-05', kind: '종합검진 (귀국 검진)',
      meas: { height: 157.0, weight: 55.0, waist: 79, bp: '122/74' },
      labs: { hb: [9.8], mcv: [71], ferritin: [6], wbc: [6.1], plt: [412], ast: [19], alt: [14], ggt: [16], tc: [189], hdl: [61], ldl: [104], tg: [92], fpg: [96], a1c: [5.5], cr: [0.64], egfr: [92], tsh: [2.2] },
      sero: { hbsag: ['음성 (0.33)'], antihbs: ['양성 (24.0)'], hcv: ['음성 (0.09)'], uprot: ['음성'] },
      tm: { afp: 2.6, cea: 1.7, ca199: 9, ca125: 11 },
      text: [
        ['egd', '만성 표재성 위염. 조직검사 미시행.'],
        ['mammo', '특이 소견 없음. BI-RADS 2 (양성 석회화).'],
        ['dxa', '요추 T-score -1.8. 골감소증.'],
        ['abd_us', '특이 소견 없음.']
      ],
      past: [['colo', '2018-05-09', '정상. 용종 없음.']],
      summary: ['철결핍성 빈혈 (혈색소 9.8, 페리틴 6): 소화기내과 진료 (위, 대장 내시경) 권유.', '골감소증.']
    },
    expect: {
      must: { anemia: 'now', mammo_done: 'done', 'osteo_frax|dxa_done': 'done', hbv_immune: 'done', hcv_done: 'done' },
      not: ['mammo_due', 'hbv_vaccine', 'hcv_screen'],
      notAsk: ['egd', 'mammo', 'dxaAns', 'hbv', 'hcvAns', 'colo'],
      read: { 'labs.hb': 9.8, 'colo.date': '2018-05-09', 'mammo.birads': 2, 'dxa.t': -1.8 },
      maxScreens: 7,
      basis: 'AGA 2020 iron deficiency anemia: bidirectional endoscopy for postmenopausal women; a normal colonoscopy in 2018 does not cover new iron deficiency.'
    }
  },
  {
    id: 'c11', name: '서병철', title: '55세 남성, 혈압 152/96, 신장 기능 저하와 단백뇨, 공복혈당장애',
    profile: { country: 'KR', birthYear: 1971, birthMonth: 6, sex: 'M', arrivalYear: 2015 },
    truth: base({ smoke: 'former', packYears: 15, quitYear: 2019, dm: 'pre' }),
    report: {
      date: '2026-02-12', kind: '종합검진',
      meas: { height: 170.0, weight: 78.0, waist: 95, bp: '152/96' },
      labs: { hb: [14.6], plt: [226], ast: [28], alt: [34], ggt: [58], tc: [220], hdl: [38], ldl: [142], tg: [260], fpg: [118], a1c: [6.2], cr: [1.42], egfr: [52], uric: [8.4], tsh: [1.4] },
      sero: { hbsag: ['음성 (0.25)'], antihbs: ['양성 (16.0)'], hcv: ['음성 (0.04)'], uprot: ['양성 (2+)'] },
      tm: { afp: 2.4, cea: 2.2, ca199: 13, psa: 1.1 },
      text: [['egd', '만성 표재성 위염. 조직검사 미시행.'], ['abd_us', '경도 지방간. 양측 신장 크기 정상.'], ['cxr', '특이 소견 없음.'], ['ecg', '좌심실 비대 의심.']],
      past: [['colo', '2022-03-17', '정상. 용종 없음.']],
      summary: ['고혈압 의심 (152/96): 내과 진료.', '신기능 저하 (eGFR 52), 단백뇨 2+: 신장내과 진료 권유.', '공복혈당장애, 고중성지방혈증, 고요산혈증.']
    },
    expect: {
      must: { 'bp_high|bp_confirm': 'next', ckd: 'next', predm: 'next', crc_done: 'done', hbv_immune: 'done', hcv_done: 'done' },
      not: ['dm_confirm', 'crc_due', 'ldct', 'hbv_vaccine'],
      notAsk: ['colo', 'egd', 'hbv', 'hcvAns'],
      read: { 'meas.sbp': 152, 'meas.dbp': 96, 'labs.egfr': 52, 'labs.a1c': 6.2, 'colo.date': '2022-03-17' },
      maxScreens: 8,
      basis: 'ACC/AHA 2017 stage 2 hypertension; KDIGO 2024: eGFR under 60 with proteinuria is CKD needing confirmation and ACR; ADA prediabetes; USPSTF lung needs 20 pack-years (he has 15).'
    }
  },
  {
    id: 'c12', name: '문소라', title: '41세 여성, 유방초음파 BI-RADS 4A, 유방촬영 BI-RADS 0, 갑상선 결절 K-TIRADS 4',
    profile: { country: 'KR', birthYear: 1985, birthMonth: 12, sex: 'F', arrivalYear: 2012 },
    truth: base({ dm: 'no' }),
    report: {
      date: '2026-07-08', kind: '종합검진 (여성 정밀)',
      meas: { height: 162.0, weight: 54.0, waist: 70, bp: '112/72' },
      labs: { hb: [12.9], plt: [255], ast: [19], alt: [15], ggt: [14], tc: [184], hdl: [66], ldl: [102], tg: [71], fpg: [88], a1c: [5.3], cr: [0.69], egfr: [108], tsh: [2.1] },
      sero: { hbsag: ['음성 (0.28)'], antihbs: ['양성 (54.1)'], hcv: ['음성 (0.06)'], uprot: ['음성'] },
      tm: { afp: 1.5, cea: 0.7, ca199: 7, ca125: 15 },
      text: [
        ['breast_us', '좌측 2시 방향 1.4 cm 불규칙한 경계의 저에코 종괴, BI-RADS 4A. 조직검사 권유.'],
        ['mammo', '극치밀유방 (D). 좌측 상외측 비대칭 음영. BI-RADS 0, 추가 검사 필요.'],
        ['thy_us', '우엽 1.2 cm 저에코 고형 결절, 미세석회화 동반. K-TIRADS 4. 세침흡인검사 권유.'],
        ['pap', 'Negative for intraepithelial lesion or malignancy.'],
        ['egd', '정상 위 점막.'], ['abd_us', '특이 소견 없음.']
      ],
      summary: ['좌측 유방 1.4 cm 종괴 (BI-RADS 4A): 유방외과 진료, 조직검사 권유.', '갑상선 우엽 결절 1.2 cm (K-TIRADS 4): 세침흡인검사 권유.']
    },
    expect: {
      must: { 'mammo_biopsy|breast_us_bx': 'urgent', thyroid_review: 'next', cervix_done: 'done', hbv_immune: 'done' },
      not: ['mammo_due', 'mammo_done', 'mammo_us_only', 'thyroid_ok'],
      notAsk: ['mammo', 'cervix', 'hbv', 'hcvAns', 'egd'],
      read: { 'mammo.birads': 0, 'breastUs.birads': 4, 'thyroid.ktirads': 4, 'thyroid.sizeCm': 1.2 },
      maxScreens: 7,
      basis: 'ACR BI-RADS 4: tissue diagnosis; BI-RADS 0: diagnostic workup; ATA/K-TIRADS 4 nodule 1 cm or larger: FNA.'
    }
  },
  {
    id: 'c13', name: '장말순', title: '74세 여성, 대체로 정상, 골감소증, 갑상선 기능 경도 저하',
    profile: { country: 'KR', birthYear: 1952, birthMonth: 2, sex: 'F', arrivalYear: 1995 },
    truth: base({ hp: 'never', dm: 'pre', cervix: 'gt5', dxaAns: 'lt2', dxaRes: 'osteopenia' }),
    report: {
      date: '2025-05-13', kind: '종합검진 (귀국 검진)',
      meas: { height: 150.0, weight: 52.0, waist: 80, bp: '132/78' },
      labs: { hb: [12.3], plt: [208], ast: [23], alt: [18], ggt: [17], tc: [207], hdl: [59], ldl: [121], tg: [133], fpg: [101], a1c: [5.8], cr: [0.81], egfr: [69], tsh: [6.8] },
      sero: { hbsag: ['음성 (0.37)'], antihbs: ['음성 (5.2)'], hcv: ['음성 (0.08)'], uprot: ['음성'] },
      tm: { afp: 2.9, cea: 2.4, ca199: 15, ca125: 8 },
      text: [['egd', '만성 위축성 위염 (전정부). 조직검사 미시행.'], ['mammo', '지방형 유방 (A). BI-RADS 2.'], ['dxa', '요추 T-score -2.0, 대퇴골 경부 T-score -1.9. 골감소증.'], ['abd_us', '담낭 결석 0.8 cm.'], ['cxr', '대동맥 경화.']],
      past: [['colo', '2019-06-20', '정상. 용종 없음.']],
      summary: ['갑상선자극호르몬 경도 상승 (6.8): 3개월 후 재검.', '골감소증.', '공복혈당장애 (당화혈색소 5.8).']
    },
    expect: {
      must: { mammo_done: 'done', crc_done: 'done', 'tsh_mild|tsh_high': 'routine', predm: 'next', hcv_done: 'done' },
      not: ['mammo_due', 'crc_due', 'hcv_screen', 'dxa'],
      notAsk: ['mammo', 'colo', 'egd', 'dxaAns', 'hcvAns', 'hbv'],
      read: { 'labs.tsh': 6.8, 'mammo.birads': 2, 'dxa.t': -2.0, 'colo.date': '2019-06-20', antiHbs: 'neg' },
      maxScreens: 8,
      basis: 'USPSTF breast 40 to 74 every 2 years (2025 normal, next 2027); USMSTF normal 2019 colonoscopy, next 2029; subclinical hypothyroidism under 10: recheck.'
    }
  },
  {
    id: 'c14', name: '왕리', title: '33세 남성 (중국 출생, 한국 근무 후 이주), B형간염 e항원 양성, ALT 112, 어머니 간암',
    profile: { country: 'CN', birthYear: 1993, birthMonth: 4, sex: 'M', arrivalYear: 2024 },
    truth: base({ fh: ['liver', 'hbv'], fhHbvWho: 'mother', hbv: 'carrier', hbvCare: '1to3', cnRegion: 'north', dm: 'no' }),
    report: {
      date: '2024-05-22', kind: '직장 일반검진 + 간기능 정밀',
      meas: { height: 174.0, weight: 68.0, waist: 81, bp: '122/78' },
      labs: { hb: [15.4], plt: [196], ast: [78], alt: [112], ggt: [64], tc: [174], hdl: [52], ldl: [101], tg: [104], fpg: [91], a1c: [5.3], cr: [0.88], egfr: [109] },
      sero: { hbsag: ['양성 (5,210.0)'], hbeag: ['양성 (96.4)'], antihbs: ['음성 (0.5)'], hcv: ['음성 (0.09)'], uprot: ['음성'] },
      tm: { afp: 4.1 },
      text: [['abd_us', '간 실질 에코 거침, 만성 간질환 소견. 간 내 결절 없음. 비장 크기 정상.'], ['cxr', '특이 소견 없음.']],
      summary: ['만성 B형간염 (HBsAg 양성, HBeAg 양성), ALT 112: 소화기내과 (간) 진료와 항바이러스 치료 상담 필요.']
    },
    expect: {
      must: { 'hbv_relink|hbv_care': 'now', hcc_surv: 'now' },
      not: ['hbv_screen', 'hbv_vaccine', 'hbv_immune', 'crc_due', 'egd_screen'],
      notAsk: ['hcvAns'],
      read: { hbsag: 'pos', 'labs.alt': 112, 'labs.afp': 4.1 },
      maxScreens: 8,
      basis: 'AASLD 2018: HBeAg-positive with ALT over twice normal is a treatment candidate; HCC surveillance regardless of age with a first-degree relative with HCC.'
    }
  },
  {
    id: 'c15', name: '송미경', title: '59세 여성, 9년 전(2017) 결과지뿐, 그 뒤로 검진 없음',
    profile: { country: 'KR', birthYear: 1967, birthMonth: 9, sex: 'F', arrivalYear: 2018 },
    truth: base({ hp: 'never', dm: 'unknown', colo: 'gt10', mammo: 'gt2', cervix: 'gt5', hcvAns: 'never' }),
    report: {
      date: '2017-09-04', kind: '국가건강검진 + 암검진', style: 'old',
      meas: { height: 158.0, weight: 55.0, waist: 76, bp: '124/76' },
      labs: { hb: [13.0], ast: [21], alt: [19], ggt: [18], tc: [228], hdl: [56], ldl: [150], tg: [110], fpg: [95], cr: [0.7], egfr: [93] },
      sero: { hbsag: ['음성'], antihbs: ['양성'], uprot: ['음성'] },
      tm: {},
      text: [['egd', '정상. 이상 소견 없음.'], ['mammo', '특이 소견 없음. BI-RADS 1.'], ['pap', '정상 (NILM).'], ['cxr', '정상.']],
      summary: ['정상 B (경계): 이상지질혈증 관리 필요.']
    },
    expect: {
      must: { mammo_due: 'next', 'cervix_due|cervix_catchup': 'next', crc_due: 'next', hcv_screen: 'routine', dm_screen: 'next', hp_test: 'routine' },
      not: ['mammo_done', 'cervix_done', 'crc_done', 'hbv_vaccine', 'hbv_screen'],
      notAsk: ['hbv'],
      read: { 'mammo.birads': 1, 'pap.result': 'neg', 'labs.ldl': 150, hbsag: 'neg', antiHbs: 'pos' },
      maxScreens: 8,
      basis: 'Every screening in a 2017 report is past its interval in 2026; HBV immunity does not expire.'
    }
  },
  {
    id: 'c16', name: '배성훈', title: '60세 남성, 고위험 대장 선종 (12 mm, 고도 이형성) 3년 전 절제, 추적 시기',
    profile: { country: 'KR', birthYear: 1966, birthMonth: 3, sex: 'M', arrivalYear: 2010 },
    truth: base({ dm: 'no', coloPolyp: 'many' }), photo: true,
    report: {
      date: '2023-06-28', kind: '종합검진 (귀국 검진)',
      meas: { height: 169.0, weight: 70.0, waist: 86, bp: '126/80' },
      labs: { hb: [14.8], plt: [219], ast: [23], alt: [22], ggt: [31], tc: [172], hdl: [50], ldl: [98], tg: [121], fpg: [98], a1c: [5.6], cr: [0.97], egfr: [84] },
      sero: { hbsag: ['음성 (0.35)'], antihbs: ['양성 (38.0)'], hcv: ['음성 (0.07)'], uprot: ['음성'] },
      tm: { afp: 2.5, cea: 2.3, ca199: 10, psa: 1.4 },
      text: [
        ['colo', '상행결장 12 mm 용종 및 S상결장 5 mm, 4 mm 용종 절제 (총 3개). 조직검사: 관상선종 3개, 12 mm 용종은 고도 이형성 동반.'],
        ['egd', '정상 위 점막.'], ['hp_direct', '요소호기검사 음성.'], ['abd_us', '특이 소견 없음.']
      ],
      summary: ['대장 선종 3개 절제 (12 mm 고도 이형성): 3년 후 대장내시경 권유.']
    },
    expect: {
      must: { 'crc_due|colo|crc_surv': 'next', hp_neg: 'done', hbv_immune: 'done', hcv_done: 'done' },
      not: ['crc_done', 'hp_test', 'hp_treat'],
      notAsk: ['colo', 'egd', 'hp', 'hbv', 'hcvAns'],
      read: { 'colo.adenomas': 3, 'colo.sizeMm': 12, 'colo.advanced': true, 'hp.result': 'neg' },
      maxScreens: 7,
      basis: 'USMSTF 2020: advanced adenoma (10 mm or larger, or high-grade dysplasia) needs colonoscopy in 3 years: due June 2026.'
    }
  },
  {
    id: 'c17', name: '임가영', title: '36세 여성, 어머니가 42세에 유방암',
    profile: { country: 'KR', birthYear: 1990, birthMonth: 6, sex: 'F', arrivalYear: 2020 },
    truth: base({ fh: ['breast'], fhBreastDetail: '1young', dm: 'no' }),
    report: {
      date: '2026-01-20', kind: '종합검진 (여성)',
      meas: { height: 161.0, weight: 52.0, waist: 67, bp: '110/70' },
      labs: { hb: [12.7], plt: [244], ast: [16], alt: [12], ggt: [12], tc: [181], hdl: [70], ldl: [99], tg: [58], fpg: [84], a1c: [5.3], cr: [0.66], egfr: [114], tsh: [1.7] },
      sero: { hbsag: ['음성 (0.30)'], antihbs: ['양성 (73.0)'], hcv: ['음성 (0.05)'], uprot: ['음성'] },
      tm: { afp: 1.4, cea: 0.6, ca199: 6, ca125: 19 },
      text: [['breast_us', '양측 유방 특이 소견 없음. BI-RADS 1.'], ['pap', 'Negative for intraepithelial lesion or malignancy. HPV 음성.'], ['egd', '정상 위 점막.'], ['abd_us', '특이 소견 없음.'], ['thy_us', '특이 소견 없음.']],
      summary: ['유방초음파 정상. 가족력이 있어 매년 유방 검진 권유.']
    },
    expect: {
      must: { brca: 'next', mammo_early: 'next', cervix_done: 'done', hbv_immune: 'done', hcv_done: 'done' },
      not: ['mammo_us_only', 'crc_due', 'egd_screen', 'dm_screen'],
      notAsk: ['cervix', 'hbv', 'hcvAns', 'egd', 'dm'],
      read: { 'breastUs.birads': 1, 'pap.result': 'neg' },
      maxScreens: 7,
      basis: 'USPSTF 2019 BRCA risk assessment for family history; ACR 2023 high-risk: start 10 years before the youngest affected relative (32) and consider MRI.'
    }
  },
  {
    id: 'c18', name: '노영길', title: '68세 남성, 10년 전 금연 30갑년, 폐 CT 없음, 장상피화생 조직검사 안 함',
    profile: { country: 'KR', birthYear: 1958, birthMonth: 7, sex: 'M', arrivalYear: 2005 },
    truth: base({ smoke: 'former', packYears: 35, quitYear: 2016, hp: 'never', ldctAns: 'never', dm: 'pre' }),
    report: {
      date: '2024-10-02', kind: '종합검진 (귀국 검진)',
      meas: { height: 167.0, weight: 66.0, waist: 88, bp: '130/80' },
      labs: { hb: [14.2], plt: [198], ast: [26], alt: [24], ggt: [37], tc: [190], hdl: [48], ldl: [117], tg: [128], fpg: [103], a1c: [5.7], cr: [0.99], egfr: [76] },
      sero: { hbsag: ['음성 (0.39)'], antihbs: ['양성 (22.0)'], hcv: ['음성 (0.11)'], uprot: ['음성'] },
      tm: { afp: 3.1, cea: 3.2, ca199: 14, psa: 1.2 },
      text: [['egd', '만성 위축성 위염, 장상피화생 (전정부). 조직검사 미시행.'], ['cxr', '양측 폐 특이 소견 없음.'], ['abd_us', '특이 소견 없음.']],
      past: [['colo', '2020-04-08', '정상. 용종 없음.']],
      summary: ['위 장상피화생: 1년 후 위내시경.', '공복혈당장애.']
    },
    expect: {
      must: { ldct: 'next', aaa: 'next', gim_egd: 'next', hp_test: 'next', crc_done: 'done', predm: 'next', hbv_immune: 'done', hcv_done: 'done' },
      not: ['psa_high', 'crc_due', 'hbv_vaccine'],
      notAsk: ['colo', 'egd', 'hbv', 'hcvAns'],
      read: { 'egd.findings': ['atrophic', 'gim'], 'egd.biopsy': false, 'colo.date': '2020-04-08', 'labs.psa': 1.2 },
      maxScreens: 9,
      basis: 'USPSTF 2021 lung: 50 to 80, 20+ pack-years, quit within 15 years; USPSTF 2019 AAA; AGA: GIM without biopsy needs repeat EGD with mapping biopsies and H. pylori testing.'
    }
  },
  {
    id: 'c19', name: '홍재원', title: '44세 남성, LDL 192, 중등도 지방간, 헬리코박터 항체 양성',
    profile: { country: 'KR', birthYear: 1982, birthMonth: 1, sex: 'M', arrivalYear: 2016 },
    truth: base({ hp: 'unknown', dm: 'no' }),
    report: {
      date: '2026-09-15', kind: '종합검진',
      meas: { height: 172.0, weight: 86.0, waist: 98, bp: '132/84' },
      labs: { hb: [15.8], plt: [230], ast: [44], alt: [65], ggt: [88], tc: [268], hdl: [41], ldl: [192], tg: [180], fpg: [97], a1c: [5.4], cr: [0.92], egfr: [100], uric: [7.6] },
      sero: { hbsag: ['음성 (0.31)'], antihbs: ['양성 (15.3)'], hcv: ['음성 (0.08)'], hp_igg: ['양성 (36.2)'], uprot: ['음성'] },
      tm: { afp: 2.7, cea: 2.6, ca199: 12 },
      text: [['abd_us', '중등도 지방간. 담낭 용종 0.4 cm.'], ['cxr', '특이 소견 없음.'], ['ecg', '정상 동리듬.']],
      summary: ['고콜레스테롤혈증 (LDL 192): 약물 치료 상담 권유.', '중등도 지방간, 간기능 수치 상승: 체중 감량 권유.', '헬리코박터 항체 양성.']
    },
    expect: {
      must: { ldl190: 'now', 'fib4_low|fib4_mid|fib4_calc': 'routine', 'hp_treat|hp_confirm|hp_test': 'next', hbv_immune: 'done', hcv_done: 'done' },
      not: ['dm_screen', 'dm_confirm', 'hbv_vaccine', 'crc_due'],
      notAsk: ['hbv', 'hcvAns', 'dm'],
      read: { 'labs.ldl': 192, 'fatty.grade': 'moderate', 'hp.result': 'pos', 'hp.method': 'serology' },
      maxScreens: 7,
      basis: 'ACC/AHA 2018: LDL 190 or higher, high-intensity statin regardless of risk score; AASLD 2023 MASLD: FIB-4 first; ACG 2024: serology alone does not prove active infection (confirm with breath or stool test).'
    }
  },
  {
    id: 'c20', name: '조순례', title: '81세 여성, 골다공증, 대장내시경 받은 적 없음 (과잉 검진이 없어야 함)',
    profile: { country: 'KR', birthYear: 1945, birthMonth: 3, sex: 'F', arrivalYear: 2010 },
    truth: base({ hp: 'never', colo: 'gt10', dm: 'no', cervix: 'gt5', dxaAns: 'lt2', dxaRes: 'osteoporosis' }),
    report: {
      date: '2025-04-17', kind: '종합검진 (귀국 검진)',
      meas: { height: 148.0, weight: 46.0, waist: 77, bp: '136/76' },
      labs: { hb: [12.1], plt: [196], ast: [24], alt: [16], ggt: [15], tc: [199], hdl: [60], ldl: [114], tg: [118], fpg: [99], a1c: [6.0], cr: [0.86], egfr: [62] },
      sero: { hbsag: ['음성 (0.42)'], antihbs: ['양성 (12.0)'], hcv: ['음성 (0.10)'], uprot: ['음성'] },
      tm: { afp: 3.3, cea: 2.8, ca199: 16, ca125: 10 },
      text: [['egd', '만성 위축성 위염 (전정부). 조직검사 미시행.'], ['mammo', '지방형 유방 (A). BI-RADS 1.'], ['dxa', '요추 T-score -2.7, 대퇴골 경부 T-score -2.6. 골다공증.'], ['cxr', '척추 측만.']],
      summary: ['골다공증: 약물 치료 권유.', '위축성 위염.']
    },
    expect: {
      must: { osteo_tx: 'next', 'crc_76': 'info', mammo_75: 'info' },
      not: ['crc_due', 'mammo_due', 'hcv_screen', 'cervix_due', 'ldct', 'egd_screen'],
      notAsk: ['mammo', 'dxaAns', 'egd', 'hbv', 'hcvAns'],
      read: { 'dxa.t': -2.7, 'mammo.birads': 1, 'labs.a1c': 6.0 },
      maxScreens: 7,
      basis: 'USPSTF CRC 76 to 85 individual decision (never screened can still benefit), 86+ not recommended; USPSTF breast 75+ insufficient evidence; osteoporosis treatment.'
    }
  },
  {
    id: 'c21', name: '김도윤', title: '52세 남성, 작년 이주, 흉부 X선 결핵 흔적, 대장내시경 받은 적 없음',
    profile: { country: 'KR', birthYear: 1974, birthMonth: 10, sex: 'M', arrivalYear: 2025 },
    truth: base({ tb: 'unknown', colo: 'gt10', dm: 'no', hp: 'never' }),
    report: {
      date: '2025-07-30', kind: '직장 종합검진',
      meas: { height: 173.0, weight: 70.0, waist: 85, bp: '124/80' },
      labs: { hb: [14.9], plt: [240], ast: [22], alt: [20], ggt: [29], tc: [194], hdl: [52], ldl: [118], tg: [112], fpg: [96], a1c: [5.6], cr: [0.94], egfr: [93] },
      sero: { hbsag: ['음성 (0.31)'], antihbs: ['양성 (27.0)'], hcv: ['음성 (0.06)'], uprot: ['음성'] },
      tm: { afp: 2.4, cea: 2.1, ca199: 9, psa: 0.8 },
      text: [['cxr', '좌상엽 섬유화 결절성 음영. 비활동성 결핵 (과거 결핵 흔적) 의심.'], ['egd', '만성 표재성 위염. 조직검사 미시행.'], ['abd_us', '특이 소견 없음.']],
      summary: ['흉부 X선: 비활동성 결핵 의심. 호흡기내과 진료 권유.']
    },
    expect: {
      must: { 'igra|ltbi_tx': 'next', crc_due: 'next', hbv_immune: 'done', hcv_done: 'done' },
      not: ['crc_done', 'hbv_vaccine', 'hcv_screen'],
      notAsk: ['hbv', 'hcvAns', 'egd'],
      read: { 'cxr.oldTb': true },
      maxScreens: 8,
      basis: 'CDC/ATS: fibrotic lesions consistent with prior TB on chest X-ray in a recent arrival need IGRA and evaluation for latent TB treatment; USPSTF CRC 45 to 75.'
    }
  },
  // ---------- v2 set (engine 1.3 capabilities): expectations written before running, frozen 2026-11-24
  {
    id: 'c22', name: '권오성', title: '61세 남성 현재 흡연 40갑년, 저선량 CT Lung-RADS 4A 9 mm',
    profile: { country: 'KR', birthYear: 1965, birthMonth: 3, sex: 'M', arrivalYear: 2008 },
    truth: base({ smoke: 'current', packYears: 35, dm: 'no' }),
    report: { date: '2026-06-18', kind: '종합검진 (귀국 검진)', meas: { height: 170, weight: 68, waist: 86, bp: '132/82' },
      labs: { hb: [14.9], plt: [231], ast: [24], alt: [22], ggt: [48], tc: [196], hdl: [44], ldl: [118], tg: [168], fpg: [97], a1c: [5.6], cr: [0.96], egfr: [86] },
      sero: { hbsag: ['음성 (0.30)'], antihbs: ['양성 (28.0)'], hcv: ['음성 (0.07)'], uprot: ['음성'] }, tm: { afp: 2.3, cea: 4.1, ca199: 11, psa: 1.0 },
      text: [['ldct', '좌하엽 9 mm 고형 결절, Lung-RADS 4A. 3개월 후 추적 CT 또는 PET-CT 권유. 경도 폐기종.'], ['egd', '만성 표재성 위염. 조직검사 미시행.']], past: [['colo', '2022-05-10', '정상. 용종 없음.']],
      summary: ['폐 결절 9 mm (Lung-RADS 4A): 호흡기내과 진료, 3개월 후 CT 권유.', '금연 권유.'] },
    expect: { must: { lung_nodule: 'now', quit: 'next', crc_done: 'done' }, not: ['ldct', 'crc_due'], notAsk: ['ldctAns', 'colo', 'egd', 'hbv', 'hcvAns'], read: { 'ldct.lungrads': '4A', 'ldct.sizeMm': 9 }, maxScreens: 8,
      basis: 'Lung-RADS v2022 4A: 3-month LDCT or PET/CT; the 3 months passed in September 2026.' }
  },
  {
    id: 'c23', name: '유정란', title: '57세 여성 비흡연, 일반 흉부 CT에서 7 mm 결절 (검진 대상 아님)',
    profile: { country: 'KR', birthYear: 1969, birthMonth: 8, sex: 'F', arrivalYear: 2014 },
    truth: base({ dm: 'no', hp: 'never', mammo: 'lt2', cervix: 'lt3', colo: '5to10' }),
    report: { date: '2026-02-11', kind: '종합검진', meas: { height: 158, weight: 54, waist: 74, bp: '118/74' },
      labs: { hb: [12.8], plt: [240], ast: [20], alt: [15], ggt: [14], tc: [204], hdl: [63], ldl: [118], tg: [88], fpg: [94], a1c: [5.5], cr: [0.68], egfr: [94] },
      sero: { hbsag: ['음성 (0.32)'], antihbs: ['양성 (40.2)'], hcv: ['음성 (0.05)'], uprot: ['음성'] }, tm: { afp: 2.1, cea: 1.2, ca199: 8, ca125: 10 },
      text: [['ldct', '흉부 CT: 좌하엽 7 mm 고형 결절. 그 외 특이 소견 없음.'], ['egd', '만성 위축성 위염 (전정부). 조직검사 미시행.']],
      summary: ['폐 결절 7 mm: 6~12개월 후 추적 CT 권유.'] },
    expect: { must: { lung_nodule: 'next' }, not: ['ldct', 'lung_nodule_small'], notAsk: ['ldctAns', 'egd', 'hbv', 'hcvAns'], read: { 'ldct.sizeMm': 7 }, maxScreens: 7,
      basis: 'Fleischner 2017: incidental solid nodule 6 to 8 mm in a low-risk patient, CT at 6 to 12 months; she is outside USPSTF lung screening.' }
  },
  {
    id: 'c24', name: '배수진', title: '48세 여성 비흡연, 흉부 CT 4 mm 결절 (추적 필요 없음)',
    profile: { country: 'KR', birthYear: 1978, birthMonth: 5, sex: 'F', arrivalYear: 2019 },
    truth: base({ dm: 'no', hp: 'never', colo: 'gt10' }),
    report: { date: '2025-10-21', kind: '종합검진', meas: { height: 162, weight: 55, waist: 70, bp: '112/72' },
      labs: { hb: [13.0], plt: [252], ast: [18], alt: [14], ggt: [13], tc: [188], hdl: [66], ldl: [104], tg: [70], fpg: [90], a1c: [5.3], cr: [0.66], egfr: [102] },
      sero: { hbsag: ['음성 (0.28)'], antihbs: ['양성 (55.0)'], hcv: ['음성 (0.06)'], uprot: ['음성'] }, tm: { afp: 1.8, cea: 0.9, ca199: 7, ca125: 13 },
      text: [['ldct', '흉부 CT: 우상엽 4 mm 고형 결절.'], ['mammo', '치밀유방 (C). BI-RADS 1.'], ['pap', 'Negative for intraepithelial lesion or malignancy.'], ['egd', '정상 위 점막.']],
      summary: ['폐 미세 결절 4 mm: 1년 후 CT 권유.'] },
    expect: { must: { lung_nodule_small: 'info', mammo_done: 'done', cervix_done: 'done' }, not: ['lung_nodule', 'ldct'], notAsk: ['ldctAns', 'mammo', 'cervix', 'egd', 'hbv', 'hcvAns'], read: { 'ldct.sizeMm': 4 }, maxScreens: 7,
      basis: 'Fleischner 2017: solid nodule under 6 mm in a low-risk patient needs no routine follow-up (the Korean report suggested a 1-year CT).' }
  },
  {
    id: 'c25', name: '신예린', title: '35세 여성, 세포 정상인데 HPV 16형 양성',
    profile: { country: 'KR', birthYear: 1991, birthMonth: 2, sex: 'F', arrivalYear: 2021 },
    truth: base({ dm: 'no' }),
    report: { date: '2026-04-09', kind: '종합검진 (여성)', meas: { height: 164, weight: 55, waist: 68, bp: '110/70' },
      labs: { hb: [13.1], plt: [260], ast: [17], alt: [12], ggt: [12], tc: [180], hdl: [70], ldl: [96], tg: [62], fpg: [86], a1c: [5.2], cr: [0.64], egfr: [116] },
      sero: { hbsag: ['음성 (0.29)'], antihbs: ['양성 (98.0)'], hcv: ['음성 (0.05)'], uprot: ['음성'] }, tm: { afp: 1.5, cea: 0.7, ca199: 6, ca125: 15 },
      text: [['pap', 'Negative for intraepithelial lesion or malignancy (NILM). HPV 검사: 16형 양성.'], ['breast_us', '양측 유방 특이 소견 없음. BI-RADS 1.'], ['egd', '정상 위 점막.']],
      summary: ['HPV 16형 양성: 산부인과 진료 (질확대경) 권유.'] },
    expect: { must: { cervix_abn: 'now' }, not: ['cervix_done', 'cervix_due'], notAsk: ['cervix', 'egd', 'hbv', 'hcvAns'], read: { 'hpv.g1618': true, 'pap.result': 'neg' }, maxScreens: 6,
      basis: 'ASCCP 2019: HPV 16 or 18 positive leads to colposcopy even with NILM cytology.' }
  },
  {
    id: 'c26', name: '쩐 티 투', title: '42세 여성 (베트남 출생), 세포 정상, 16/18형 아닌 고위험 HPV 양성',
    profile: { country: 'VN', birthYear: 1984, birthMonth: 6, sex: 'F', arrivalYear: 2023 },
    truth: base({ dm: 'no', hbv: 'immune' }),
    report: { date: '2025-09-17', kind: '종합검진', meas: { height: 154, weight: 50, waist: 70, bp: '108/68' },
      labs: { hb: [12.5], plt: [233], ast: [21], alt: [18], ggt: [15], tc: [176], hdl: [58], ldl: [102], tg: [80], fpg: [90], a1c: [5.4], cr: [0.6], egfr: [112] },
      sero: { hbsag: ['음성 (0.33)'], antihbs: ['양성 (66.0)'], hcv: ['음성 (0.04)'], uprot: ['음성'] }, tm: {},
      text: [['pap', 'NILM (정상). HPV 고위험군 양성 (기타 고위험형, 16/18형 음성).'], ['mammo', '치밀유방 (C). BI-RADS 1.']],
      summary: ['HPV 고위험군 양성: 1년 후 재검.'] },
    expect: { must: { cervix_fu: 'now', mammo_done: 'done' }, not: ['cervix_abn', 'cervix_done'], notAsk: ['cervix', 'mammo', 'hbv', 'hcvAns'], read: { 'hpv.pos': true, 'hpv.g1618': false }, maxScreens: 7,
      basis: 'ASCCP 2019: NILM with high-risk HPV other than 16/18: repeat HPV-based testing in 1 year (due September 2026).' }
  },
  {
    id: 'c27', name: '김나경', title: '39세 여성, ASC-US이지만 HPV 음성 (질확대경 필요 없음)',
    profile: { country: 'KR', birthYear: 1987, birthMonth: 12, sex: 'F', arrivalYear: 2017 },
    truth: base({ dm: 'no' }),
    report: { date: '2025-03-14', kind: '종합검진 (여성)', meas: { height: 160, weight: 53, waist: 68, bp: '106/66' },
      labs: { hb: [12.6], plt: [247], ast: [16], alt: [11], ggt: [10], tc: [172], hdl: [64], ldl: [94], tg: [68], fpg: [88], a1c: [5.2], cr: [0.62], egfr: [118] },
      sero: { hbsag: ['음성 (0.31)'], antihbs: ['양성 (41.0)'], hcv: ['음성 (0.06)'], uprot: ['음성'] }, tm: { ca125: 12 },
      text: [['pap', 'ASC-US (비정형 편평세포). HPV 검사 음성.'], ['breast_us', '양측 유방 낭종 (BI-RADS 2).']],
      summary: ['자궁경부세포검사 ASC-US, HPV 음성: 3년 후 재검.'] },
    expect: { must: { cervix_done: 'done' }, not: ['cervix_abn', 'cervix_fu', 'breast_us_fu'], notAsk: ['cervix', 'hbv', 'hcvAns'], read: { 'pap.grade': 'ascus', 'hpv.pos': false }, maxScreens: 6,
      basis: 'ASCCP 2019: ASC-US with negative HPV: repeat HPV-based testing in 3 years.' }
  },
  {
    id: 'c28', name: '남궁철', title: '58세 남성, B형간염 양성에 간 고형 결절 1.6 cm',
    profile: { country: 'KR', birthYear: 1968, birthMonth: 9, sex: 'M', arrivalYear: 2012 },
    truth: base({ dm: 'no', hbvCare: 'gt3' }),
    report: { date: '2026-08-20', kind: '종합검진 (귀국 검진)', meas: { height: 172, weight: 70, waist: 88, bp: '128/80' },
      labs: { hb: [14.6], plt: [138], ast: [52], alt: [48], ggt: [66], tc: [172], hdl: [46], ldl: [98], tg: [130], fpg: [102], a1c: [5.7], cr: [0.9], egfr: [92] },
      sero: { hbsag: ['양성 (3,120.0)'], antihbs: ['음성 (1.0)'], hcv: ['음성 (0.08)'], uprot: ['음성'] }, tm: { afp: 11.2, cea: 2.4, ca199: 14, psa: 1.1 },
      text: [['abd_us', '간 실질 거침, 만성 간질환. 간 우엽 1.6 cm 저에코 고형 결절. 추가 검사 권유.'], ['egd', '만성 표재성 위염. 조직검사 미시행.']], past: [['colo', '2023-08-02', '정상. 용종 없음.']],
      summary: ['B형간염, 간 결절 1.6 cm, AFP 11.2: 소화기내과 진료와 조영 CT 또는 MRI 권유.'] },
    expect: { must: { liver_lesion: 'now', hcc_surv: 'now', 'hbv_relink': 'now', crc_done: 'done' }, not: ['hbv_screen', 'hbv_vaccine', 'liver_benign'], notAsk: ['hbv', 'colo', 'egd', 'hcvAns'], read: { 'liverLesion.benign': false, 'liverLesion.sizeCm': 1.6, hbsag: 'pos' }, maxScreens: 7,
      basis: 'AASLD 2023 HCC: a nodule of 1 cm or more in a patient with chronic HBV needs multiphase CT or MRI.' }
  },
  {
    id: 'c29', name: '오은정', title: '50세 여성, 간 혈관종 (양성)과 담낭 용종 12 mm',
    profile: { country: 'KR', birthYear: 1976, birthMonth: 4, sex: 'F', arrivalYear: 2006 },
    truth: base({ dm: 'no', hp: 'never', mammo: 'lt2', cervix: 'lt3', colo: 'gt10' }),
    report: { date: '2026-05-12', kind: '종합검진', meas: { height: 161, weight: 60, waist: 78, bp: '120/76' },
      labs: { hb: [13.2], plt: [255], ast: [21], alt: [19], ggt: [18], tc: [205], hdl: [58], ldl: [126], tg: [104], fpg: [95], a1c: [5.6], cr: [0.7], egfr: [96] },
      sero: { hbsag: ['음성 (0.30)'], antihbs: ['양성 (22.0)'], hcv: ['음성 (0.05)'], uprot: ['음성'] }, tm: { afp: 2.0, cea: 1.3, ca199: 10, ca125: 14 },
      text: [['abd_us', '간 우엽 혈관종 1.1 cm. 담낭 용종 1.2 cm. 외과 진료 권유.'], ['egd', '정상 위 점막.']],
      summary: ['담낭 용종 12 mm: 외과 진료 권유.', '간 혈관종 1.1 cm: 1년 후 초음파.'] },
    expect: { must: { gb_polyp: 'now', liver_benign: 'info' }, not: ['liver_lesion'], notAsk: ['egd', 'hbv', 'hcvAns'], read: { 'gbPolyp.sizeMm': 12, 'liverLesion.benign': true }, maxScreens: 7,
      basis: 'ESGAR 2022: gallbladder polyp 10 mm or larger, cholecystectomy; typical hemangioma needs no follow-up.' }
  },
  {
    id: 'c30', name: '심재호', title: '66세 남성, 21년 전 금연 (폐 CT 대상 아님), 복부 대동맥 4.3 cm',
    profile: { country: 'KR', birthYear: 1960, birthMonth: 7, sex: 'M', arrivalYear: 1995 },
    truth: base({ smoke: 'former', packYears: 25, quitYear: 2005, dm: 'no', hp: 'never', colo: '5to10' }),
    report: { date: '2025-11-06', kind: '종합검진 (귀국 검진)', meas: { height: 168, weight: 71, waist: 92, bp: '136/84' },
      labs: { hb: [14.4], plt: [210], ast: [24], alt: [21], ggt: [33], tc: [182], hdl: [44], ldl: [110], tg: [140], fpg: [99], a1c: [5.6], cr: [1.0], egfr: [78] },
      sero: { hbsag: ['음성 (0.36)'], antihbs: ['양성 (19.0)'], hcv: ['음성 (0.09)'], uprot: ['음성'] }, tm: { afp: 2.6, cea: 2.9, ca199: 12, psa: 1.6 },
      text: [['abd_us', '복부 대동맥 직경 4.3 cm, 복부 대동맥류. 혈관외과 진료 권유.'], ['egd', '만성 표재성 위염. 조직검사 미시행.']],
      summary: ['복부 대동맥류 4.3 cm: 혈관외과 진료, 1년마다 초음파.'] },
    expect: { must: { aaa_surv: 'now' }, not: ['ldct', 'aaa'], notAsk: ['egd', 'hbv', 'hcvAns'], read: { 'aorta.cm': 4.3, 'aorta.aneurysm': true }, maxScreens: 8,
      basis: 'SVS 2018: AAA 4.0 to 4.9 cm, ultrasound every 12 months (due November 2026); USPSTF lung screening stops 15 years after quitting.' }
  },
  {
    id: 'c31', name: '황금자', title: '72세 여성, 심전도 심방세동, 혈압 148/88',
    profile: { country: 'KR', birthYear: 1954, birthMonth: 1, sex: 'F', arrivalYear: 1990 },
    truth: base({ dm: 'no', hp: 'never', cervix: 'gt5' }),
    report: { date: '2026-09-01', kind: '종합검진 (귀국 검진)', meas: { height: 152, weight: 56, waist: 82, bp: '148/88' },
      labs: { hb: [12.4], plt: [220], ast: [22], alt: [16], ggt: [20], tc: [198], hdl: [52], ldl: [116], tg: [140], fpg: [98], a1c: [5.8], cr: [0.82], egfr: [70], tsh: [2.2] },
      sero: { hbsag: ['음성 (0.40)'], antihbs: ['양성 (14.0)'], hcv: ['음성 (0.09)'], uprot: ['음성'] }, tm: { afp: 2.5, cea: 2.0, ca199: 12, ca125: 9 },
      text: [['ecg', '심방세동, 심박수 96회. 순환기내과 진료 권유.'], ['mammo', '지방형 유방 (A). BI-RADS 1.'], ['egd', '만성 위축성 위염 (전정부). 조직검사 미시행.']], past: [['colo', '2021-09-14', '정상. 용종 없음.']],
      summary: ['심방세동: 순환기내과 진료 권유.', '고혈압 의심 (148/88).'] },
    expect: { must: { afib: 'now', mammo_done: 'done', crc_done: 'done', 'bp_confirm|bp_high': 'next' }, not: ['mammo_due', 'crc_due'], notAsk: ['mammo', 'colo', 'egd', 'hbv', 'hcvAns'], read: { 'ecg.af': true }, titleHas: { afib: '항응고' }, maxScreens: 8,
      basis: '2023 ACC/AHA/ACCP/HRS AF: CHA2DS2-VASc at least 3 (age 65 to 74, female, hypertension) means anticoagulation is recommended for a woman.' }
  },
  {
    id: 'c32', name: '조영민', title: '56세 남성, 관상동맥 석회화 점수 180',
    profile: { country: 'KR', birthYear: 1970, birthMonth: 10, sex: 'M', arrivalYear: 2010 },
    truth: base({ dm: 'no', hp: 'never', colo: '5to10' }),
    report: { date: '2026-03-25', kind: '종합검진 (심장 정밀)', meas: { height: 174, weight: 74, waist: 88, bp: '128/80' },
      labs: { hb: [15.0], plt: [228], ast: [24], alt: [26], ggt: [30], tc: [204], hdl: [48], ldl: [128], tg: [140], fpg: [96], a1c: [5.6], cr: [0.94], egfr: [90] },
      sero: { hbsag: ['음성 (0.31)'], antihbs: ['양성 (31.0)'], hcv: ['음성 (0.07)'], uprot: ['음성'] }, tm: { afp: 2.4, cea: 2.1, ca199: 9, psa: 0.9 },
      text: [['cac', '관상동맥 석회화 점수 180 (Agatston). 경도에서 중등도 석회화.'], ['egd', '정상 위 점막.']],
      summary: ['관상동맥 석회화 점수 180: 순환기내과 진료와 고지혈증 치료 권유.'] },
    expect: { must: { statin: 'next' }, not: ['lipid_ok'], notAsk: ['egd', 'hbv', 'hcvAns'], read: { 'cac.score': 180 }, maxScreens: 7,
      basis: '2018 ACC/AHA cholesterol guideline: CAC 100 or more favors statin therapy.' }
  },
  {
    id: 'c33', name: '임동욱', title: '60세 남성, 콜레스테롤 경계지만 관상동맥 석회화 0',
    profile: { country: 'KR', birthYear: 1966, birthMonth: 2, sex: 'M', arrivalYear: 2004 },
    truth: base({ dm: 'no', hp: 'never', colo: '5to10' }),
    report: { date: '2026-01-15', kind: '종합검진 (심장 정밀)', meas: { height: 171, weight: 70, waist: 86, bp: '136/84' },
      labs: { hb: [14.7], plt: [219], ast: [22], alt: [20], ggt: [27], tc: [225], hdl: [45], ldl: [145], tg: [150], fpg: [99], a1c: [5.6], cr: [0.95], egfr: [86] },
      sero: { hbsag: ['음성 (0.34)'], antihbs: ['양성 (17.0)'], hcv: ['음성 (0.06)'], uprot: ['음성'] }, tm: { afp: 2.2, cea: 2.0, ca199: 10, psa: 1.2 },
      text: [['cac', '관상동맥 석회화 점수 0 (Agatston).'], ['egd', '정상 위 점막.']],
      summary: ['고콜레스테롤혈증 경계 (LDL 145). 관상동맥 석회화 없음.'] },
    expect: { must: { lipid_ok: 'done' }, not: ['statin', 'statin_discuss'], notAsk: ['egd', 'hbv', 'hcvAns'], read: { 'cac.score': 0 }, maxScreens: 7,
      basis: '2018 ACC/AHA: CAC 0 without diabetes, smoking or premature family history makes it reasonable to withhold a statin.' }
  },
  {
    id: 'c34', name: '정다은', title: '34세 여성, 추적하던 유방 결절이 0.70에서 0.95 cm로 커짐 (검진 3회분)',
    profile: { country: 'KR', birthYear: 1992, birthMonth: 11, sex: 'F', arrivalYear: 2026 },
    truth: base({ dm: 'no' }),
    report: { date: '2026-06-03', prior: ['2025-12-02', '2025-06-10'], kind: '종합검진 (여성 정밀)', meas: { height: 160, weight: 50, waist: 64, bp: '102/66' },
      labs: { hb: [12.9, 13.0, 12.8], plt: [281, 270, 266], ast: [17, 18, 16], alt: [11, 12, 10], tc: [190, 185, 192], hdl: [66, 64, 65], ldl: [108, 104, 110], tg: [60, 62, 58], fpg: [88, 90, 86], a1c: [5.3, 5.3, 5.2], cr: [0.64], egfr: [118] },
      sero: { hbsag: ['음성 (0.30)', '음성', '음성'], antihbs: ['양성 (34.0)', '양성 (36.0)', '양성 (38.0)'], hcv: ['음성 (0.05)'], uprot: ['음성'] }, tm: { afp: 1.6, cea: 0.8, ca199: 7, ca125: 16 },
      text: [['breast_us', '좌측 3시 방향 0.95 cm 저에코 결절 (C3, 이전 0.70 cm). 6개월 후 추적 또는 조직검사 고려.'], ['pap', 'Negative for intraepithelial lesion or malignancy.'], ['egd', '정상 위 점막.']],
      past: [['breast_us', '2025-06-10', '좌측 3시 방향 0.68 cm 저에코 결절 (C3).']],
      summary: ['유방 결절 크기 증가 (0.70 → 0.95 cm): 유방외과 진료 권유.'] },
    expect: { must: { breast_us_fu: 'now', cervix_done: 'done' }, not: ['mammo_due', 'mammo_us_only'], notAsk: ['cervix', 'egd', 'hbv', 'hcvAns'], read: { 'breastUs.birads': 3, 'breastUs.sizeMm': 9.5, 'breastUs.prevMm': 7 }, titleHas: { breast_us_fu: '커졌' }, maxScreens: 6,
      basis: 'ACR BI-RADS: growth of a probably-benign mass (over 20% in diameter) upgrades it and leads to biopsy discussion.' }
  },
  {
    id: 'c35', name: '이미숙', title: '44세 여성, 유방 결절 C3가 2년 넘게 그대로 (양성으로 정리)',
    profile: { country: 'KR', birthYear: 1982, birthMonth: 7, sex: 'F', arrivalYear: 2025 },
    truth: base({ dm: 'no', mammo: 'lt2' }),
    report: { date: '2026-04-22', kind: '종합검진 (여성 정밀)', meas: { height: 163, weight: 57, waist: 72, bp: '114/72' },
      labs: { hb: [13.0], plt: [245], ast: [19], alt: [14], tc: [196], hdl: [61], ldl: [116], tg: [88], fpg: [91], a1c: [5.4], cr: [0.66], egfr: [104] },
      sero: { hbsag: ['음성 (0.32)'], antihbs: ['양성 (29.0)'], hcv: ['음성 (0.06)'], uprot: ['음성'] }, tm: { ca125: 14 },
      text: [['breast_us', '우측 2시 방향 0.72 cm 저에코 결절 (C3). 이전과 크기 변화 없음.'], ['mammo', '치밀유방 (C). BI-RADS 2.'], ['pap', 'Negative for intraepithelial lesion or malignancy.']],
      past: [['breast_us', '2023-10-18', '우측 2시 방향 0.70 cm 저에코 결절 (C3).']],
      summary: ['유방 결절 0.72 cm (C3): 크기 변화 없음.'] },
    expect: { must: { breast_us_fu: 'routine', mammo_done: 'done', cervix_done: 'done' }, atMost: { breast_us_fu: 'routine' }, not: ['mammo_due'], notAsk: ['mammo', 'cervix', 'hbv', 'hcvAns'], read: { 'breastUs.birads': 3 }, titleHas: { breast_us_fu: '그대로' }, maxScreens: 6,
      basis: 'ACR BI-RADS: a probably-benign finding stable for 2 years can be considered benign (category 2).' }
  },
  {
    id: 'c36', name: '최병규', title: '52세 남성, 대변잠혈 양성 결과지 뒤에 이미 대장내시경 받음',
    profile: { country: 'KR', birthYear: 1974, birthMonth: 4, sex: 'M', arrivalYear: 2016 },
    truth: base({ dm: 'no', hp: 'never', since: { colo_followon: 'done' } }),
    report: { date: '2025-05-27', kind: '국가건강검진 + 암검진', meas: { height: 173, weight: 74, waist: 88, bp: '126/80' },
      labs: { hb: [15.1], plt: [236], ast: [25], alt: [28], ggt: [36], tc: [198], hdl: [47], ldl: [124], tg: [140], fpg: [96], a1c: [5.6], cr: [0.98], egfr: [88] },
      sero: { hbsag: ['음성'], antihbs: ['양성'], uprot: ['음성'] }, tm: {},
      text: [['fit', '양성.'], ['egd', '만성 표재성 위염. 조직검사 미시행.']],
      summary: ['분변잠혈 양성: 대장내시경 권유.'] },
    expect: { must: { colo_followon: 'routine' }, atMost: { colo_followon: 'routine' }, not: [], notAsk: ['egd', 'hbv'], read: { 'fit.result': 'pos' }, titleHas: { colo_followon: '결과 챙기기' }, maxScreens: 6,
      basis: 'The member already had the colonoscopy after the report: the plan should ask for the result, not book a new one.' }
  },
  {
    id: 'c37', name: '하윤서', title: '41세 여성, BI-RADS 4A 결과지 뒤에 이미 조직검사 받음',
    profile: { country: 'KR', birthYear: 1985, birthMonth: 2, sex: 'F', arrivalYear: 2013 },
    truth: base({ dm: 'no', since: { breast_us_bx: 'done', mammo_add: 'done' } }),
    report: { date: '2026-06-30', kind: '종합검진 (여성 정밀)', meas: { height: 165, weight: 57, waist: 70, bp: '110/70' },
      labs: { hb: [13.0], plt: [250], ast: [18], alt: [13], tc: [182], hdl: [64], ldl: [102], tg: [70], fpg: [88], a1c: [5.3], cr: [0.66], egfr: [108] },
      sero: { hbsag: ['음성 (0.30)'], antihbs: ['양성 (61.0)'], hcv: ['음성 (0.05)'], uprot: ['음성'] }, tm: { ca125: 13 },
      text: [['breast_us', '좌측 1시 방향 1.1 cm 불규칙한 저에코 종괴, BI-RADS 4A. 조직검사 권유.'], ['mammo', '치밀유방 (D). BI-RADS 0, 추가 검사 필요.'], ['pap', 'Negative for intraepithelial lesion or malignancy.']],
      summary: ['좌측 유방 1.1 cm 종괴 (BI-RADS 4A): 조직검사 권유.'] },
    expect: { must: { breast_us_bx: 'routine', cervix_done: 'done' }, atMost: { breast_us_bx: 'routine', mammo_add: 'routine' }, not: ['mammo_due'], notAsk: ['mammo', 'cervix', 'hbv', 'hcvAns'], read: { 'breastUs.birads': 4, 'mammo.birads': 0 }, titleHas: { breast_us_bx: '결과 챙기기' }, maxScreens: 6,
      basis: 'Biopsy already done after the report: the plan should collect the pathology, not send her for a new urgent biopsy.' }
  },
  {
    id: 'c38', name: '백상현', title: '63세 남성, 신장 기능이 2년 만에 72에서 51로 떨어짐',
    profile: { country: 'KR', birthYear: 1963, birthMonth: 5, sex: 'M', arrivalYear: 2001 },
    truth: base({ dm: 'pre', hp: 'never', colo: '5to10' }),
    report: { date: '2026-03-03', prior: ['2024-03-05'], kind: '종합검진 (귀국 검진)', meas: { height: 168, weight: 72, waist: 92, bp: '138/86' },
      labs: { hb: [13.6, 14.4], plt: [214, 220], ast: [22, 24], alt: [20, 22], tc: [188, 196], hdl: [42, 44], ldl: [112, 118], tg: [170, 160], fpg: [108, 104], a1c: [6.1, 5.9], cr: [1.48, 1.1], egfr: [51, 72], uric: [7.9, 7.2] },
      sero: { hbsag: ['음성 (0.33)'], antihbs: ['양성 (20.0)'], hcv: ['음성 (0.08)'], uprot: ['양성 (1+)', '음성'] }, tm: { afp: 2.6, cea: 2.5, ca199: 12, psa: 1.3 },
      text: [['abd_us', '양측 신장 실질 에코 증가. 경도 지방간.'], ['egd', '만성 표재성 위염. 조직검사 미시행.']],
      summary: ['신기능 저하 (eGFR 72 → 51), 단백뇨: 신장내과 진료 권유.'] },
    expect: { must: { ckd: 'now', predm: 'next' }, not: ['dm_confirm'], notAsk: ['egd', 'hbv', 'hcvAns'], read: { 'labs.egfr': 51 }, maxScreens: 7,
      basis: 'KDIGO 2024: a sustained eGFR decline of more than 25% with proteinuria signals progressive CKD and prompt evaluation.' }
  },
  {
    id: 'c39', name: '안태준', title: '47세 남성, 당화혈색소 6.6 (2024)과 6.8 (2026): 두 번 당뇨 범위',
    profile: { country: 'KR', birthYear: 1979, birthMonth: 9, sex: 'M', arrivalYear: 2018 },
    truth: base({ dm: 'no', hp: 'never', colo: 'gt10' }),
    report: { date: '2026-07-14', prior: ['2024-07-09'], kind: '종합검진', meas: { height: 175, weight: 84, waist: 96, bp: '132/84' },
      labs: { hb: [15.4, 15.2], plt: [240, 236], ast: [30, 28], alt: [42, 38], tc: [214, 206], hdl: [40, 41], ldl: [136, 130], tg: [220, 196], fpg: [118, 112], a1c: [6.8, 6.6], cr: [0.9, 0.88], egfr: [98, 101] },
      sero: { hbsag: ['음성 (0.29)'], antihbs: ['양성 (24.0)'], hcv: ['음성 (0.07)'], uprot: ['음성'] }, tm: { afp: 2.2, cea: 1.8, ca199: 9 },
      text: [['abd_us', '중등도 지방간.'], ['egd', '정상 위 점막.']],
      summary: ['당뇨병 (당화혈색소 6.8%, 2년 전 6.6%): 내과 진료와 치료 권유.'] },
    expect: { must: { dm_confirm: 'now', statin: 'next', crc_due: 'next' }, not: ['predm', 'dm_screen'], notAsk: ['egd', 'hbv', 'hcvAns', 'dm'], read: { 'labs.a1c': 6.8 }, titleHas: { dm_confirm: '두 번' }, maxScreens: 7,
      basis: 'ADA 2025: two abnormal A1c results on separate samples confirm diabetes; ADA/ACC: statin for diabetes 40 to 75.' }
  },
  {
    id: 'c40', name: '유순덕', title: '59세 여성, 2019년 결과지, 그 뒤 미국에서 유방촬영과 자궁경부 검사는 받음',
    profile: { country: 'KR', birthYear: 1967, birthMonth: 3, sex: 'F', arrivalYear: 2020 },
    truth: base({ dm: 'unknown', hp: 'never', colo: 'gt10', since: { mammo_due: 'done', cervix_due: 'done' } }),
    report: { date: '2019-08-13', kind: '국가건강검진 + 암검진', style: 'old', meas: { height: 156, weight: 54, waist: 74, bp: '122/78' },
      labs: { hb: [12.9], ast: [20], alt: [17], tc: [214], hdl: [58], ldl: [134], tg: [104], fpg: [96], cr: [0.68], egfr: [92] },
      sero: { hbsag: ['음성'], antihbs: ['양성'], uprot: ['음성'] }, tm: {},
      text: [['mammo', '특이 소견 없음. BI-RADS 1.'], ['pap', '정상 (NILM).'], ['egd', '만성 표재성 위염.']],
      summary: ['정상 B (경계): 이상지질혈증 관리.'] },
    expect: { must: { mammo_due: 'done', cervix_due: 'done', crc_due: 'next', dm_screen: 'next' }, atMost: { mammo_due: 'done', cervix_due: 'done' }, not: ['mammo_done', 'crc_done'], notAsk: ['hbv'], read: { 'mammo.birads': 1 }, maxScreens: 7,
      basis: 'The member had a mammogram and cervical screening in the US after the 2019 report; colorectal screening was never done.' }
  }
];

// the record the engine should receive if the report were read perfectly (one line per test, current values)
function truthRaw(c) {
  const r = c.report, lines = [];
  const m = r.meas;
  lines.push({ label: '키', value: `${m.height} cm` }, { label: '몸무게', value: `${m.weight} kg` }, { label: '허리둘레', value: `${m.waist} cm` }, { label: '혈압', value: `${m.bp} mmHg` });
  for (const [k, v] of Object.entries(r.labs)) if (CANON[k]) lines.push({ label: CANON[k], value: `${v[0]} ${LAB[k][1]}` });
  for (const [k, v] of Object.entries(r.sero)) if (CANON[k]) lines.push({ label: CANON[k], value: v[0] });
  for (const [k, v] of Object.entries(r.tm || {})) if (CANON[k]) lines.push({ label: CANON[k], value: `${v} ${LAB[k][1]}` });
  for (const [k, t] of r.text) if (CANON[k]) lines.push({ label: CANON[k], value: t });
  const curText = new Set(r.text.map(([k]) => k));
  const pastHist = [];
  for (const [k, d, t] of r.past || []) if (CANON[k]) (curText.has(k) ? pastHist : lines).push({ label: CANON[k], value: t, date: d });
  // past columns, as a correct read returns them (past values never replace this exam's)
  const hist = [];
  (r.prior || []).forEach((d, j) => {
    for (const [k, v] of Object.entries(r.labs)) if (CANON[k] && v[j + 1] != null) hist.push({ label: CANON[k], value: `${v[j + 1]} ${LAB[k][1]}`, date: d });
    for (const [k, v] of Object.entries(r.sero)) if (CANON[k] && v[j + 1] != null) hist.push({ label: CANON[k], value: v[j + 1], date: d });
  });
  return { source: '가온의료재단 검진센터', type: r.kind, date: r.date, lines, hist: hist.concat(pastHist) };
}
const refText = (k, sex) => { const x = LAB[k]; if (!x) return ''; const rg = Array.isArray(x[2]) ? x[2] : x[2][sex]; if (rg[1] >= 999) return `≥${rg[0]}`; if (rg[0] === 0) return `≤${rg[1]}`; return `${rg[0]}~${rg[1]}`; };
const flagOf = (k, v, sex) => { const x = LAB[k]; if (!x) return ''; const rg = Array.isArray(x[2]) ? x[2] : x[2][sex]; return v > rg[1] ? 'H' : v < rg[0] ? 'L' : ''; };
module.exports = { CASES, ASOF, LAB, SERO, TEXT_LABEL, CANON, truthRaw, refText, flagOf, NORMAL_TM };
