/* Demo personas. All people, records and plans are fictional. */
(function (root) {
'use strict';
const KIM_RECORD = {
  source: '서울 한빛병원 건강증진센터', type: '종합건강검진', date: '2025-09-18',
  lines: [
    { label: '키', value: '154.2 cm' },
    { label: '몸무게', value: '57.5 kg' },
    { label: '허리둘레', value: '81 cm' },
    { label: '혈압', value: '134/82 mmHg' },
    { label: '공복혈당', value: '108 mg/dL' },
    { label: '당화혈색소', value: '6.1 %' },
    { label: '총콜레스테롤', value: '231 mg/dL' },
    { label: 'HDL 콜레스테롤', value: '52 mg/dL' },
    { label: 'LDL 콜레스테롤', value: '152 mg/dL' },
    { label: '중성지방', value: '134 mg/dL' },
    { label: 'AST (SGOT)', value: '28 U/L' },
    { label: 'ALT (SGPT)', value: '31 U/L' },
    { label: '감마지티피', value: '24 U/L' },
    { label: '혈소판', value: '228 ×10³/μL' },
    { label: '혈색소', value: '12.6 g/dL' },
    { label: '크레아티닌', value: '0.74 mg/dL' },
    { label: '신사구체여과율', value: '84 mL/min/1.73m²' },
    { label: '요단백', value: '음성' },
    { label: 'B형간염 표면항원', value: '음성' },
    { label: 'B형간염 표면항체', value: '음성 (2.1 mIU/mL)' },
    { label: 'C형간염 항체', value: '음성' },
    { label: '헬리코박터 IgG 항체', value: '양성' },
    { label: 'AFP', value: '2.4 ng/mL' },
    { label: 'CEA', value: '1.6 ng/mL' },
    { label: 'TSH', value: '2.1 uIU/mL' },
    { label: '위내시경', value: '만성 위축성 위염, 장상피화생 (전정부). 조직검사 미시행.' },
    { label: '복부초음파', value: '경도 지방간' },
    { label: '갑상선 초음파', value: '우엽 결절 0.8 cm, K-TIRADS 3' },
    { label: '유방촬영술', value: '치밀유방 (C), BI-RADS 2 양성 소견' },
    { label: '자궁경부 세포검사', value: '음성' },
    { label: '흉부 X선', value: '정상' },
    { label: '골밀도', date: '2024-10-02', value: '요추 T-score −2.1 골감소증' },
    { label: '대장내시경', date: '2021-10-14', value: 'S상결장 관상선종 1개 (5 mm) 절제' }
  ]
};

const PERSONAS = [
  { id: 'kim', name: '김순자', nameEn: 'Soonja Kim', country: 'KR', birthYear: 1958, birthMonth: 4, sex: 'F', arrivalYear: 1994, city: 'Los Angeles', plan: 'MA',
    blurb: { ko: '68세, 서울 검진 결과지 있음, 아버지 위암', en: '68, Seoul checkup report, father had gastric cancer' },
    rawRecord: KIM_RECORD,
    answers: { recordChoice: 'upload', fh: ['gastric'], fhGastricDetail: '1old', hp: 'pos_untreated', smoke: 'never', symptoms: ['none'], rawFish: 'sometimes', tb: 'unknown', cervix: 'adequate' },
    claims: { bmi: 24.2, smoke: 'never', mammogram: null, colonoscopy: null } },
  { id: 'lee', name: '이정호', nameEn: 'Jungho Lee', country: 'KR', birthYear: 1966, birthMonth: 9, sex: 'M', arrivalYear: 2004, city: 'Fort Lee, NJ', plan: 'EMP',
    blurb: { ko: '60세, 결과지 없음, B형간염 보균, 형 간암', en: '60, no report, HBV carrier, brother had liver cancer' },
    answers: { recordChoice: 'none', fh: ['liver', 'hbv'], fhHbvWho: 'mother', hbv: 'carrier', hbvCare: 'gt3', hp: 'never', egd: 'gt5', egdFinding: 'unknown', colo: 'gt10', smoke: 'current', packYears: 35, symptoms: ['none'], rawFish: 'never', tb: 'unknown', height: 171, weight: 74, dm: 'unknown' },
    claims: { bmi: 25.3, smoke: 'current', packYears: 35, hbvDx: true, lastLiverTestMonths: 41 } },
  { id: 'chen', name: '陈美玲', nameEn: 'Meiling Chen', country: 'CN', birthYear: 1972, birthMonth: 2, sex: 'F', arrivalYear: 1998, city: 'Flushing, NY', plan: 'EMP',
    blurb: { ko: '54세, 광둥 출신, 어머니 위암, 오빠 비인두암', en: '54, from Guangdong, mother gastric cancer, brother NPC' },
    answers: { cnRegion: 'south', fh: ['gastric', 'npc'], fhGastricDetail: '1old', hbv: 'unknown', hp: 'never', egd: 'never', colo: 'gt10', smoke: 'never', symptoms: ['none'], rawFish: 'sometimes', tb: 'unknown', height: 158, weight: 59, dm: 'unknown', mammo: 'gt2', cervix: '3to5' },
    claims: { bmi: 23.6, smoke: 'never' } },
  { id: 'nguyen', name: 'Nguyễn Văn Minh', nameEn: 'Minh Nguyen', country: 'VN', birthYear: 1960, birthMonth: 11, sex: 'M', arrivalYear: 1985, city: 'Garden Grove, CA', plan: 'MA',
    blurb: { ko: '66세, 아버지 간암, 2015년 금연 (25갑년)', en: '66, father had liver cancer, quit 2015 (25 pack-years)' },
    answers: { fh: ['liver'], hbv: 'unknown', hp: 'never', egd: 'never', colo: '5to10', coloPolyp: 'small', smoke: 'former', packYears: 25, quitYear: 2015, symptoms: ['none'], rawFish: 'often', tb: 'unknown', height: 165, weight: 66, dm: 'pre' },
    claims: { bmi: 24.2, smoke: 'former', packYears: 25, colonoscopy: '2019-05-10' } },
  { id: 'lin', name: '林淑芬', nameEn: 'Shu-fen Lin', country: 'TW', birthYear: 1970, birthMonth: 6, sex: 'F', arrivalYear: 2000, city: 'San Gabriel, CA', plan: 'EMP',
    blurb: { ko: '56세, B형간염 보균(1년마다 초음파), 비흡연, 어머니 폐암', en: '56, HBV carrier on yearly ultrasound, never-smoker, mother lung cancer' },
    answers: { fh: ['lung'], hbv: 'carrier', hbvCare: '6to12', hbvInterval: '12m', hp: 'neg', egd: 'never', colo: 'lt5', coloPolyp: 'none', smoke: 'never', symptoms: ['none'], tb: 'unknown', height: 160, weight: 55, dm: 'no', mammo: 'lt2', cervix: 'lt3' },
    claims: { bmi: 21.5, smoke: 'never', hbvDx: true, lastLiverTestMonths: 8, colonoscopy: '2023-03-02' } },
  { id: 'tanaka', name: '田中由美子', nameEn: 'Yumiko Tanaka', country: 'JP', birthYear: 1955, birthMonth: 1, sex: 'F', arrivalYear: 1980, city: 'Torrance, CA', plan: 'MA',
    blurb: { ko: '71세, B형간염 유병률 낮은 나라, 위암은 높은 나라', en: '71, low-HBV country, high gastric cancer country' },
    answers: { fh: ['none'], hbv: 'unknown', hp: 'never', egd: 'gt5', egdFinding: 'normal', colo: '5to10', coloPolyp: 'none', smoke: 'never', symptoms: ['none'], tb: 'unknown', height: 152, weight: 47, dm: 'no', mammo: 'lt2', cervix: 'adequate' },
    claims: { bmi: 20.3, smoke: 'never', colonoscopy: '2018-08-20', mammogram: '2025-06-01' } },
  { id: 'gonzalez', name: 'María González', nameEn: 'Maria Gonzalez', country: 'MX', birthYear: 1983, birthMonth: 3, sex: 'F', arrivalYear: 2001, city: 'Santa Ana, CA', plan: 'EMP',
    blurb: { ko: '43세, 어머니 당뇨, BMI 29', en: '43, mother has diabetes, BMI 29' },
    answers: { fh: ['dm'], hbv: 'unknown', hp: 'never', egd: 'never', colo: 'gt10', smoke: 'never', symptoms: ['none'], tb: 'unknown', height: 160, weight: 74, dm: 'unknown', mammo: 'never', cervix: 'gt5' },
    claims: { bmi: 28.9, smoke: 'never' } },
  { id: 'patel', name: 'Rajesh Patel', nameEn: 'Rajesh Patel', country: 'IN', birthYear: 1978, birthMonth: 8, sex: 'M', arrivalYear: 2006, city: 'Edison, NJ', plan: 'EMP',
    blurb: { ko: '48세, 남아시아계, BMI 24, 아버지 50세 심근경색', en: '48, South Asian, BMI 24, father had MI at 50' },
    answers: { fh: ['cvd', 'dm'], hbv: 'unknown', hp: 'never', colo: 'gt10', smoke: 'never', symptoms: ['none'], tb: 'neg', height: 175, weight: 74, dm: 'unknown' },
    claims: { bmi: 24.2, smoke: 'never' } },
  // report-reading showcase (engine 1.3): each member brings one of the frozen eval reports
  {"id": "baek", "group": "read", "name": "백상현", "nameEn": "Sanghyun Baek", "country": "KR", "birthYear": 1963, "birthMonth": 5, "sex": "M", "arrivalYear": 2001, "city": "Fort Lee, NJ", "plan": "EMP", "blurb": {"ko": "63세, 2년 치 결과 칸이 있는 결과지, 신장 기능 72에서 51로", "en": "63, report with a past column, kidney function 72 to 51"}, "sample": {"origin": "kr", "pages": ["sample/c38_p1.jpg", "sample/c38_p2.jpg"], "pre": "sample/c38.json", "case": "c38"}, "rawRecord": {"source": "가온의료재단 검진센터", "type": "종합검진 (귀국 검진)", "date": "2026-03-03", "lines": [{"label": "키", "value": "168 cm"}, {"label": "몸무게", "value": "72 kg"}, {"label": "허리둘레", "value": "92 cm"}, {"label": "혈압", "value": "138/86 mmHg"}, {"label": "혈색소", "value": "13.6 g/dL"}, {"label": "혈소판", "value": "214 10³/µL"}, {"label": "AST (SGOT)", "value": "22 U/L"}, {"label": "ALT (SGPT)", "value": "20 U/L"}, {"label": "총콜레스테롤", "value": "188 mg/dL"}, {"label": "HDL 콜레스테롤", "value": "42 mg/dL"}, {"label": "LDL 콜레스테롤", "value": "112 mg/dL"}, {"label": "중성지방", "value": "170 mg/dL"}, {"label": "공복혈당", "value": "108 mg/dL"}, {"label": "당화혈색소", "value": "6.1 %"}, {"label": "크레아티닌", "value": "1.48 mg/dL"}, {"label": "신사구체여과율", "value": "51 mL/min/1.73m²"}, {"label": "B형간염 표면항원", "value": "음성 (0.33)"}, {"label": "B형간염 표면항체", "value": "양성 (20.0)"}, {"label": "C형간염 항체", "value": "음성 (0.08)"}, {"label": "요단백", "value": "양성 (1+)"}, {"label": "AFP", "value": "2.6 ng/mL"}, {"label": "CEA", "value": "2.5 ng/mL"}, {"label": "CA19-9", "value": "12 U/mL"}, {"label": "PSA", "value": "1.3 ng/mL"}, {"label": "복부초음파", "value": "양측 신장 실질 에코 증가. 경도 지방간."}, {"label": "위내시경", "value": "만성 표재성 위염. 조직검사 미시행."}]}, "answers": {"symptoms": ["none"], "fh": ["none"], "smoke": "never", "rawFish": "never", "dm": "pre", "hp": "never", "colo": "5to10", "tb": "unknown"}, "claims": {}},
  {"id": "ha", "group": "read", "name": "하윤서", "nameEn": "Yunseo Ha", "country": "KR", "birthYear": 1985, "birthMonth": 2, "sex": "F", "arrivalYear": 2013, "city": "Boston, MA", "plan": "EMP", "blurb": {"ko": "41세, 유방 BI-RADS 4A, 결과지 뒤에 이미 조직검사 받음", "en": "41, breast BI-RADS 4A, biopsy already done after the report"}, "sample": {"origin": "kr", "pages": ["sample/c37_p1.jpg", "sample/c37_p2.jpg"], "pre": "sample/c37.json", "case": "c37"}, "rawRecord": {"source": "가온의료재단 검진센터", "type": "종합검진 (여성 정밀)", "date": "2026-06-30", "lines": [{"label": "키", "value": "165 cm"}, {"label": "몸무게", "value": "57 kg"}, {"label": "허리둘레", "value": "70 cm"}, {"label": "혈압", "value": "110/70 mmHg"}, {"label": "혈색소", "value": "13 g/dL"}, {"label": "혈소판", "value": "250 10³/µL"}, {"label": "AST (SGOT)", "value": "18 U/L"}, {"label": "ALT (SGPT)", "value": "13 U/L"}, {"label": "총콜레스테롤", "value": "182 mg/dL"}, {"label": "HDL 콜레스테롤", "value": "64 mg/dL"}, {"label": "LDL 콜레스테롤", "value": "102 mg/dL"}, {"label": "중성지방", "value": "70 mg/dL"}, {"label": "공복혈당", "value": "88 mg/dL"}, {"label": "당화혈색소", "value": "5.3 %"}, {"label": "크레아티닌", "value": "0.66 mg/dL"}, {"label": "신사구체여과율", "value": "108 mL/min/1.73m²"}, {"label": "B형간염 표면항원", "value": "음성 (0.30)"}, {"label": "B형간염 표면항체", "value": "양성 (61.0)"}, {"label": "C형간염 항체", "value": "음성 (0.05)"}, {"label": "요단백", "value": "음성"}, {"label": "유방초음파", "value": "좌측 1시 방향 1.1 cm 불규칙한 저에코 종괴, BI-RADS 4A. 조직검사 권유."}, {"label": "유방촬영술", "value": "치밀유방 (D). BI-RADS 0, 추가 검사 필요."}, {"label": "자궁경부 세포검사", "value": "Negative for intraepithelial lesion or malignancy."}]}, "answers": {"symptoms": ["none"], "fh": ["none"], "smoke": "never", "rawFish": "never", "dm": "no", "since": {"breast_us_bx": "done", "mammo_add": "done"}, "tb": "unknown"}, "claims": {}},
  {"id": "yoon", "group": "read", "name": "윤복희", "nameEn": "Bokhee Yoon", "country": "KR", "birthYear": 1960, "birthMonth": 10, "sex": "F", "arrivalYear": 2000, "city": "Los Angeles", "plan": "MA", "blurb": {"ko": "66세, 휴대폰으로 찍은 결과지, 철결핍 빈혈", "en": "66, report photographed on a phone, iron deficiency anemia"}, "sample": {"origin": "kr", "pages": ["sample/c10_p1.jpg", "sample/c10_p2.jpg"], "pre": "sample/c10.json", "case": "c10"}, "rawRecord": {"source": "가온의료재단 검진센터", "type": "종합검진 (귀국 검진)", "date": "2026-08-05", "lines": [{"label": "키", "value": "157 cm"}, {"label": "몸무게", "value": "55 kg"}, {"label": "허리둘레", "value": "79 cm"}, {"label": "혈압", "value": "122/74 mmHg"}, {"label": "혈색소", "value": "9.8 g/dL"}, {"label": "평균적혈구용적 (MCV)", "value": "71 fL"}, {"label": "페리틴", "value": "6 ng/mL"}, {"label": "혈소판", "value": "412 10³/µL"}, {"label": "AST (SGOT)", "value": "19 U/L"}, {"label": "ALT (SGPT)", "value": "14 U/L"}, {"label": "감마지티피", "value": "16 U/L"}, {"label": "총콜레스테롤", "value": "189 mg/dL"}, {"label": "HDL 콜레스테롤", "value": "61 mg/dL"}, {"label": "LDL 콜레스테롤", "value": "104 mg/dL"}, {"label": "중성지방", "value": "92 mg/dL"}, {"label": "공복혈당", "value": "96 mg/dL"}, {"label": "당화혈색소", "value": "5.5 %"}, {"label": "크레아티닌", "value": "0.64 mg/dL"}, {"label": "신사구체여과율", "value": "92 mL/min/1.73m²"}, {"label": "TSH", "value": "2.2 µIU/mL"}, {"label": "B형간염 표면항원", "value": "음성 (0.33)"}, {"label": "B형간염 표면항체", "value": "양성 (24.0)"}, {"label": "C형간염 항체", "value": "음성 (0.09)"}, {"label": "요단백", "value": "음성"}, {"label": "AFP", "value": "2.6 ng/mL"}, {"label": "CEA", "value": "1.7 ng/mL"}, {"label": "CA19-9", "value": "9 U/mL"}, {"label": "위내시경", "value": "만성 표재성 위염. 조직검사 미시행."}, {"label": "유방촬영술", "value": "특이 소견 없음. BI-RADS 2 (양성 석회화)."}, {"label": "골밀도", "value": "요추 T-score -1.8. 골감소증."}, {"label": "복부초음파", "value": "특이 소견 없음."}, {"label": "대장내시경", "value": "정상. 용종 없음.", "date": "2018-05-09"}]}, "answers": {"symptoms": ["none"], "fh": ["none"], "smoke": "never", "rawFish": "never", "hp": "never", "dm": "no", "dxaAns": "lt2", "dxaRes": "osteopenia", "tb": "unknown"}, "claims": {}},
  {"id": "namgoong", "group": "read", "name": "남궁철", "nameEn": "Cheol Namgoong", "country": "KR", "birthYear": 1968, "birthMonth": 9, "sex": "M", "arrivalYear": 2012, "city": "Duluth, GA", "plan": "EMP", "blurb": {"ko": "58세, B형간염 양성에 간 결절 1.6 cm", "en": "58, hepatitis B positive with a 1.6 cm liver nodule"}, "sample": {"origin": "kr", "pages": ["sample/c28_p1.jpg", "sample/c28_p2.jpg"], "pre": "sample/c28.json", "case": "c28"}, "rawRecord": {"source": "가온의료재단 검진센터", "type": "종합검진 (귀국 검진)", "date": "2026-08-20", "lines": [{"label": "키", "value": "172 cm"}, {"label": "몸무게", "value": "70 kg"}, {"label": "허리둘레", "value": "88 cm"}, {"label": "혈압", "value": "128/80 mmHg"}, {"label": "혈색소", "value": "14.6 g/dL"}, {"label": "혈소판", "value": "138 10³/µL"}, {"label": "AST (SGOT)", "value": "52 U/L"}, {"label": "ALT (SGPT)", "value": "48 U/L"}, {"label": "감마지티피", "value": "66 U/L"}, {"label": "총콜레스테롤", "value": "172 mg/dL"}, {"label": "HDL 콜레스테롤", "value": "46 mg/dL"}, {"label": "LDL 콜레스테롤", "value": "98 mg/dL"}, {"label": "중성지방", "value": "130 mg/dL"}, {"label": "공복혈당", "value": "102 mg/dL"}, {"label": "당화혈색소", "value": "5.7 %"}, {"label": "크레아티닌", "value": "0.9 mg/dL"}, {"label": "신사구체여과율", "value": "92 mL/min/1.73m²"}, {"label": "B형간염 표면항원", "value": "양성 (3,120.0)"}, {"label": "B형간염 표면항체", "value": "음성 (1.0)"}, {"label": "C형간염 항체", "value": "음성 (0.08)"}, {"label": "요단백", "value": "음성"}, {"label": "AFP", "value": "11.2 ng/mL"}, {"label": "CEA", "value": "2.4 ng/mL"}, {"label": "CA19-9", "value": "14 U/mL"}, {"label": "PSA", "value": "1.1 ng/mL"}, {"label": "복부초음파", "value": "간 실질 거침, 만성 간질환. 간 우엽 1.6 cm 저에코 고형 결절. 추가 검사 권유."}, {"label": "위내시경", "value": "만성 표재성 위염. 조직검사 미시행."}, {"label": "대장내시경", "value": "정상. 용종 없음.", "date": "2023-08-02"}]}, "answers": {"symptoms": ["none"], "fh": ["none"], "smoke": "never", "rawFish": "never", "dm": "no", "hbvCare": "gt3", "tb": "unknown"}, "claims": {}}
];

const api = { PERSONAS, KIM_RECORD };
if (typeof module !== 'undefined' && module.exports) module.exports = api;
else root.AnsimPersonas = api;
})(typeof window !== 'undefined' ? window : globalThis);
