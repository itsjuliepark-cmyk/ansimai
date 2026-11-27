/* Care loop data: a fictional provider directory per city, scripted visit outcomes for the showcase members, generic
   outcomes for everyone else, and the AI booking call script. All clinics, doctors and results are fictional. */
(function (root) {
'use strict';
const T = (ko, en) => ({ ko, en });
const AS_OF = '2026-11-23';
const dayISO = n => new Date(Date.UTC(2026, 10, 23) + n * 864e5).toISOString().slice(0, 10);
const dayOf = s => Math.round((Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10)) - Date.UTC(2026, 10, 23)) / 864e5);

/* ------------------------------------------------------------ visit stops */
const STOPS = {
  urgent: { name: T('이번 주 주치의 진료', 'Doctor visit this week'), spec: T('주치의', 'Primary care'), dur: 30 },
  pcp: { name: T('주치의 연간 웰니스 방문', 'Annual wellness visit'), spec: T('주치의', 'Primary care'), dur: 40 },
  hep: { name: T('간 전문의', 'Hepatology'), spec: T('간 전문의', 'Hepatology'), dur: 30 },
  breast: { name: T('유방 영상센터', 'Breast imaging center'), spec: T('유방 영상의학과', 'Breast imaging'), dur: 60 },
  img: { name: T('영상 검사', 'Imaging'), spec: T('영상의학과', 'Radiology'), dur: 45 },
  gi: { name: T('소화기내과', 'Gastroenterology'), spec: T('소화기내과', 'Gastroenterology'), dur: 120 },
  program: { name: T('당뇨 예방 프로그램', 'Diabetes prevention program'), spec: T('지역 프로그램', 'Community program'), dur: 60 },
  lab: { name: T('검사실 채혈', 'Lab draw'), spec: T('검사실', 'Laboratory'), dur: 15 },
  nephro: { name: T('신장내과', 'Nephrology'), spec: T('신장내과', 'Nephrology'), dur: 40 },
  nurse: { name: T('간호사 방문 (예방접종)', 'Nurse visit (vaccine)'), spec: T('주치의 진료실', 'Primary care office'), dur: 15 }
};
// which stop a follow-up item goes to
const ITEM_STOP = { hp_confirm: 'lab', lipid_recheck: 'lab', bmp_recheck: 'lab', iron_recheck: 'lab', hbv_monitor: 'lab', hbv_vaccine: 'nurse', ref_nephro: 'nephro', nephro_fu: 'nephro', breast_fu: 'breast', dxa_repeat: 'img', hbv_relink: 'hep' };

/* ------------------------------------------------------------ cities and a generated directory */
const CITY = {
  'Los Angeles': { lang: 'ko', area: T('윌셔', 'Wilshire'), area2: T('올림픽', 'Olympic'), st: 'CA', zip: '90010', street: 'Wilshire Blvd' },
  'Fort Lee, NJ': { lang: 'ko', area: T('포트리', 'Fort Lee'), area2: T('잉글우드', 'Englewood'), st: 'NJ', zip: '07024', street: 'Main St' },
  'Flushing, NY': { lang: 'zh', area: T('플러싱', 'Flushing'), area2: T('메인 스트리트', 'Main Street'), st: 'NY', zip: '11354', street: 'Main St' },
  'Garden Grove, CA': { lang: 'vi', area: T('가든그로브', 'Garden Grove'), area2: T('웨스트민스터', 'Westminster'), st: 'CA', zip: '92844', street: 'Brookhurst St' },
  'San Gabriel, CA': { lang: 'zh', area: T('샌개브리얼', 'San Gabriel'), area2: T('알함브라', 'Alhambra'), st: 'CA', zip: '91776', street: 'Valley Blvd' },
  'Torrance, CA': { lang: 'ja', area: T('토런스', 'Torrance'), area2: T('가디나', 'Gardena'), st: 'CA', zip: '90503', street: 'Hawthorne Blvd' },
  'Santa Ana, CA': { lang: 'es', area: T('샌타애나', 'Santa Ana'), area2: T('오렌지', 'Orange'), st: 'CA', zip: '92701', street: 'Bristol St' },
  'Edison, NJ': { lang: 'hi', area: T('에디슨', 'Edison'), area2: T('뉴브런즈윅', 'New Brunswick'), st: 'NJ', zip: '08817', street: 'Oak Tree Rd' },
  'Boston, MA': { lang: 'ko', area: T('올스턴', 'Allston'), area2: T('백베이', 'Back Bay'), st: 'MA', zip: '02134', street: 'Harvard Ave', thin: ['breast', 'nephro', 'hep', 'gi', 'img'] },
  'Duluth, GA': { lang: 'ko', area: T('덜루스', 'Duluth'), area2: T('귀넷', 'Gwinnett'), st: 'GA', zip: '30096', street: 'Pleasant Hill Rd' }
};
const NAMES = {
  ko: [['Grace Park', 'F'], ['David Kim', 'M'], ['Esther Lee', 'F'], ['Joseph Choi', 'M'], ['Hannah Yoon', 'F'], ['Andrew Jung', 'M'], ['Rachel Han', 'F'], ['Paul Shin', 'M'], ['Julia Kang', 'F'], ['Samuel Oh', 'M'], ['Sarah Lim', 'F'], ['David Cho', 'M'], ['Irene Seo', 'F'], ['Peter Hwang', 'M'], ['Clara Song', 'F'], ['Brian Moon', 'M']],
  zh: [['Lily Chen', 'F'], ['Kevin Wang', 'M'], ['Mei Lin', 'F'], ['Wei Zhang', 'M'], ['Amy Liu', 'F'], ['Jason Huang', 'M'], ['Helen Wu', 'F'], ['Eric Zhou', 'M']],
  vi: [['Linh Tran', 'F'], ['Minh Pham', 'M'], ['Thu Nguyen', 'F'], ['Bao Le', 'M'], ['Hoa Vo', 'F'], ['Quang Do', 'M']],
  ja: [['Aiko Sato', 'F'], ['Ken Yamada', 'M'], ['Yuki Tanaka', 'F'], ['Hiro Suzuki', 'M'], ['Mari Ito', 'F'], ['Taro Kato', 'M']],
  es: [['Sofia Ramirez', 'F'], ['Luis Hernandez', 'M'], ['Elena Torres', 'F'], ['Carlos Mendoza', 'M'], ['Ana Flores', 'F'], ['Jorge Castillo', 'M']],
  hi: [['Priya Shah', 'F'], ['Arjun Mehta', 'M'], ['Neha Patel', 'F'], ['Rahul Desai', 'M'], ['Anita Rao', 'F'], ['Vikram Iyer', 'M']],
  en: [['Emily Carter', 'F'], ['James Wilson', 'M'], ['Laura Bennett', 'F'], ['Michael Ross', 'M'], ['Karen Doyle', 'F'], ['Steven Clark', 'M'], ['Megan Ward', 'F'], ['Robert Hayes', 'M']]
};
const ORG = {
  pcp: c => T(`퍼시픽 한빛 ${c.area.ko} 클리닉`, `Pacific Hanbit ${c.area.en} Clinic`),
  urgent: c => T(`퍼시픽 한빛 ${c.area.ko} 클리닉`, `Pacific Hanbit ${c.area.en} Clinic`),
  nurse: c => T(`퍼시픽 한빛 ${c.area.ko} 클리닉`, `Pacific Hanbit ${c.area.en} Clinic`),
  hep: c => T(`한빛 네트워크 ${c.area2.ko} 간센터`, `Hanbit Network ${c.area2.en} Liver Center`),
  breast: c => T(`한빛 네트워크 ${c.area2.ko} 유방 영상센터`, `Hanbit Network ${c.area2.en} Breast Imaging`),
  img: c => T(`한빛 네트워크 ${c.area.ko} 영상의학센터`, `Hanbit Network ${c.area.en} Imaging`),
  gi: c => T(`한빛 네트워크 ${c.area2.ko} 소화기내과`, `Hanbit Network ${c.area2.en} GI & Endoscopy`),
  program: c => T(`${c.area.ko} 커뮤니티센터 당뇨 예방 교실`, `${c.area.en} Community Center DPP`),
  lab: c => T(`한빛 검사센터 ${c.area.ko}점`, `Hanbit Labs, ${c.area.en}`),
  nephro: c => T(`한빛 네트워크 ${c.area2.ko} 신장내과`, `Hanbit Network ${c.area2.en} Kidney Care`)
};
// names for the pilot, where there is no partner network: plain local practices
const ORG_GEN = {
  pcp: c => T(`${c.area.ko} 한인 가정의학과`, `${c.area.en} Family Medicine`),
  urgent: c => T(`${c.area.ko} 한인 가정의학과`, `${c.area.en} Family Medicine`),
  nurse: c => T(`${c.area.ko} 한인 가정의학과`, `${c.area.en} Family Medicine`),
  hep: c => T(`${c.area2.ko} 간 클리닉`, `${c.area2.en} Liver Clinic`),
  breast: c => T(`${c.area2.ko} 유방 영상센터`, `${c.area2.en} Breast Imaging`),
  img: c => T(`${c.area.ko} 영상의학센터`, `${c.area.en} Imaging Center`),
  gi: c => T(`${c.area2.ko} 소화기내과 내시경센터`, `${c.area2.en} GI and Endoscopy`),
  program: c => T(`${c.area.ko} 커뮤니티센터 당뇨 예방 교실`, `${c.area.en} Community Center DPP`),
  lab: c => T(`${c.area.ko} 검사센터`, `${c.area.en} Lab`),
  nephro: c => T(`${c.area2.ko} 신장내과`, `${c.area2.en} Kidney Clinic`)
};
const STOP_IX = { pcp: 0, urgent: 0, nurse: 0, hep: 1, breast: 2, img: 3, gi: 4, program: 5, lab: 6, nephro: 7 };
function hashStr(s) { let h = 7; for (const ch of String(s)) h = (h * 31 + ch.charCodeAt(0)) % 999983; return h; }
// three choices per stop: two who speak the member's language (one woman, one man) and the nearest English-only office,
// except where the city has few clinicians in that language (Boston specialists): then an interpreter is booked
function providers(city, stop, opt) {
  opt = opt || {};
  const c0 = CITY[city] || CITY['Los Angeles'], key = (CITY[city] ? city : 'Los Angeles');
  const c = opt.lang ? Object.assign({}, c0, { lang: opt.lang }) : c0;
  const pool = NAMES[c.lang] || NAMES.en, en = NAMES.en, base = STOP_IX[stop] || 0, h = hashStr(key);
  const pick = (arr, i) => arr[(base + i * 3 + h) % arr.length];
  const org = ((opt.generic ? ORG_GEN : ORG)[stop] || (opt.generic ? ORG_GEN : ORG).pcp)(c), thin = (c.thin || []).includes(stop);
  const mk = (nm, sex, lang, mi, ch, first, i) => ({ id: `${key}|${stop}|${i}`, doc: stop === 'program' || stop === 'lab' ? null : nm, sex: stop === 'program' || stop === 'lab' ? null : sex, org, lang, mi, ch, first, inNet: true,
    addr: `${100 + (h + base * 37 + i * 211) % 8800} ${c.street}, ${key.replace(/, [A-Z]{2}$/, '')}, ${c.st} ${c.zip}` });
  const w = pool.filter(x => x[1] === 'F'), m = pool.filter(x => x[1] === 'M');
  const a = pick(w, 0), b = pick(m, 1), e = pick(en, 0);
  const out = [];
  if (!thin) {
    out.push(mk(a[0], 'F', [c.lang, 'en'], +(1.0 + (h % 9) / 10 + base / 10).toFixed(1), stop === 'gi' || stop === 'nephro' || stop === 'hep' || stop === 'breast' ? 'call' : 'api', 7 + (base % 3), 0));
    out.push(mk(b[0], 'M', [c.lang, 'en'], +(2.1 + (h % 7) / 10).toFixed(1), 'api', 9 + (base % 4), 1));
  } else out.push(mk(b[0], 'M', [c.lang, 'en'], +(14.5 + (h % 5)).toFixed(1), 'call', 24, 1));
  out.push(mk(e[0], e[1], ['en'], +(0.7 + (h % 5) / 10).toFixed(1), stop === 'breast' || stop === 'gi' ? 'call' : 'api', 5 + (base % 2), 2));
  // no partner scheduling links in the pilot: the AI books every visit by phone and checks coverage on the call
  if (opt.generic) out.forEach(p => { p.ch = 'call'; p.inNet = null; });
  return out;
}

/* ------------------------------------------------------------ scripted visits for the showcase members
   day = days after Nov 23, 2026. lines use the report vocabulary the rules engine reads. The visit's results (and with
   them the doctor's plan) count from resDay. docs are narrative reports that arrive as files: the AI reads them. */
const L = (label, value, en, date) => Object.assign({ label, value }, en ? { en } : {}, date ? { date } : {});
const RX = {
  hpq: T('비스무트 4제 요법 14일 (위산억제제, 비스무트, 메트로니다졸, 테트라사이클린)', 'Bismuth quadruple therapy, 14 days (PPI, bismuth, metronidazole, tetracycline)'),
  hepb: T('B형간염 백신 (2회 접종형)', 'Hepatitis B vaccine (2-dose)'),
  ator10: T('아토르바스타틴 10mg', 'Atorvastatin 10 mg'), ator20: T('아토르바스타틴 20mg', 'Atorvastatin 20 mg'),
  losartan: T('로사르탄 25mg', 'Losartan 25 mg'), iron: T('황산제1철 325mg, 이틀에 한 번', 'Ferrous sulfate 325 mg every other day'),
  mdpp: T('메디케어 당뇨 예방 프로그램', 'Medicare Diabetes Prevention Program')
};
const SCEN = {
  kim: [
    { id: 'pcp', stop: 'pcp', day: 8, time: '09:30', resDay: 10, ch: 'api', src: 'fhir', claims: ['G0439', '87338', '86480', '83036', '87177', '90739'],
      note: T('연간 웰니스 방문. 헬리코박터 대변 검사, 결핵 혈액검사, 당화혈색소, 간흡충 대변 검사. B형간염 백신 1차. 상의 후 스타틴 시작. 소화기내과 의뢰서와 골밀도 검사 처방.', 'Annual wellness visit. H. pylori stool antigen, IGRA, A1c, stool ova and parasites. Hepatitis B vaccine dose 1. Statin started after discussion. GI referral and DXA ordered.'),
      lines: [L('헬리코박터 대변 항원', '양성', 'Positive'), L('IGRA 결핵 혈액검사', '음성', 'Negative'), L('당화혈색소', '6.2 %'), L('충란 검사 (대변)', '음성', 'Negative'), L('LDL 콜레스테롤', '148 mg/dL')],
      ans: { hp: 'pos_treated_unconfirmed', tb: 'neg' },
      rx: [{ k: 'hp_quad', startDay: 11, days: 14, name: RX.hpq }, { k: 'hepb_vax', startDay: 8, name: RX.hepb }, { k: 'statin', startDay: 8, name: RX.ator10 }],
      close: { hp_treat: T('대변 항원 양성, 제균 치료 시작', 'stool antigen positive; treatment started'), igra: T('결핵 혈액검사(IGRA) 음성', 'IGRA negative'), fluke: T('간흡충 대변 검사 음성', 'stool ova and parasites negative') } },
    { id: 'img', stop: 'img', day: 15, time: '10:00', resDay: 16, ch: 'api', src: 'fhir', claims: ['77080'],
      note: T('골밀도 검사와 골절 위험(FRAX) 계산.', 'Bone density scan and FRAX.'),
      lines: [L('골밀도', '요추 T-score -2.2, 대퇴골 경부 T-score -1.8 (골감소증)', 'Lumbar spine T-score -2.2, femoral neck -1.8 (osteopenia)')],
      close: { osteo_frax: T('골밀도 재검과 FRAX: 10년 고관절 골절 위험 2.1%로 약 기준 아래', 'DXA and FRAX: 10-year hip fracture risk 2.1%, below the treatment threshold') },
      follow: [{ id: 'dxa_repeat', months: 18, title: T('골밀도 재검', 'Bone density recheck'), plain: T('골감소증이 골다공증 기준에 가까워 1~2년 뒤 다시 재요. 칼슘과 비타민 D, 걷기와 근력 운동을 꾸준히 하세요.', 'Close to the osteoporosis line, so retest in 1 to 2 years. Keep up calcium, vitamin D, walking and strength exercise.'), tests: [{ n: 'DXA', cpt: '77080' }], ev: ['gourlay_2012', 'uspstf_osteo_2025'], cov: 'prev0', domain: 'bone' }] },
    { id: 'program', stop: 'program', day: 15, time: '18:00', resDay: 15, ch: 'api', src: 'program',
      note: T('당뇨 예방 프로그램 첫 모임. 1년 과정 등록.', 'First diabetes prevention session; enrolled for the year.'),
      rx: [{ k: 'mdpp', startDay: 15, name: RX.mdpp }] },
    { id: 'gi', stop: 'gi', day: 22, time: '08:00', resDay: 25, ch: 'call', src: 'doc', claims: ['43239'], needs: ['ref', 'pa'],
      note: T('위내시경과 위 지도 조직검사 (시드니 프로토콜 5곳).', 'EGD with gastric mapping biopsies (updated Sydney protocol).'),
      docs: { pages: ['sample/v_kim_egd.jpg'], pre: 'sample/v_kim_egd.json', title: T('내시경 결과지와 조직검사 결과지', 'Endoscopy and pathology report') },
      lines: [L('위내시경', '전정부와 체부 장상피화생. 조직검사 시행 (시드니 프로토콜 5곳): 불완전형 장상피화생, OLGIM 2기, 이형성 없음. 헬리코박터 양성 (치료 중).', 'Intestinal metaplasia in antrum and body. Mapping biopsies (5 sites): incomplete-type metaplasia, OLGIM stage II, no dysplasia. H. pylori present (on treatment).')] },
    { id: 'vax2', item: 'hbv_vaccine', stop: 'nurse', day: 43, time: '11:00', resDay: 43, ch: 'api', src: 'fhir', claims: ['90739'],
      note: T('B형간염 백신 2차.', 'Hepatitis B vaccine dose 2.'),
      rx: [{ k: 'hepb_vax', startDay: 43, of: 2, name: RX.hepb }] },
    { id: 'tc', item: 'hp_confirm', stop: 'lab', day: 58, time: '08:00', resDay: 59, ch: 'api', src: 'fhir', claims: ['83013'],
      note: T('제균 확인 요소호기검사.', 'Urea breath test for cure.'),
      lines: [L('헬리코박터 요소호기검사', '음성', 'Negative')], ans: { hp: 'pos_treated_confirmed' },
      close: { hp_confirm: T('요소호기검사 음성: 제균 성공', 'urea breath test negative: eradicated') } },
    { id: 'lipid', item: 'lipid_recheck', stop: 'lab', day: 71, time: '08:00', resDay: 72, ch: 'api', src: 'fhir', claims: ['80061'],
      note: T('스타틴 시작 후 콜레스테롤 재검.', 'Lipid panel after starting the statin.'),
      lines: [L('LDL 콜레스테롤', '96 mg/dL')], close: { lipid_recheck: T('LDL 152 → 96: 스타틴 효과 확인', 'LDL 152 → 96 on the statin') } }
  ],
  baek: [
    { id: 'pcp', stop: 'pcp', day: 9, time: '08:30', resDay: 10, ch: 'api', src: 'fhir', claims: ['99396', '80048', '82043', '83036', '87338', '86480'],
      note: T('신장 기능, 소변 알부민, 당화혈색소, 헬리코박터 대변 검사, 결핵 혈액검사. 로사르탄과 스타틴 시작. 신장내과 의뢰.', 'Kidney labs, urine albumin, A1c, H. pylori stool antigen, IGRA. Losartan and a statin started. Nephrology referral.'),
      lines: [L('크레아티닌', '1.52 mg/dL'), L('신사구체여과율', '49 mL/min/1.73m²'), L('소변 알부민/크레아티닌 비', '120 mg/g', '120 mg/g'), L('칼륨', '4.6 mmol/L'), L('당화혈색소', '6.2 %'), L('LDL 콜레스테롤', '141 mg/dL'), L('헬리코박터 대변 항원', '음성', 'Negative'), L('IGRA 결핵 혈액검사', '음성', 'Negative')],
      ans: { hp: 'neg', tb: 'neg' },
      rx: [{ k: 'arb', startDay: 10, name: RX.losartan }, { k: 'statin', startDay: 10, name: RX.ator20 }],
      ref: [{ k: 'nephro', domain: 'metabolic', title: T('신장내과 진료 (신장 기능이 빨리 떨어짐)', 'Nephrology visit (fast decline in kidney function)'), plain: T('2년 사이 신장 기능이 72에서 49로 25% 넘게 떨어져서, 신장내과에서 원인과 치료를 함께 봐요. 신장 초음파도 같이 해요.', 'Kidney function fell from 72 to 49 in two years, over 25%, so a kidney specialist reviews the cause and treatment, with a kidney ultrasound.'), ev: ['kdigo_ras_2024'], tests: [{ n: 'Nephrology consult', cpt: '99204' }, { n: 'Renal ultrasound', cpt: '76770' }] }],
      close: { hp_test: T('헬리코박터 대변 항원 음성', 'H. pylori stool antigen negative'), igra: T('결핵 혈액검사(IGRA) 음성', 'IGRA negative') } },
    { id: 'img', stop: 'img', day: 16, time: '09:30', resDay: 16, ch: 'api', src: 'fhir', claims: ['91200'],
      note: T('간 탄력도 검사.', 'Liver stiffness (transient elastography).'),
      lines: [L('간 탄력도 (FibroScan)', '5.8 kPa', '5.8 kPa')], close: { fib4_mid: T('간 탄력도 5.8 kPa: 섬유화 위험 낮음, 2~3년 뒤 다시 계산', 'liver stiffness 5.8 kPa: low fibrosis risk; recalculate in 2 to 3 years') } },
    { id: 'bmp', item: 'bmp_recheck', stop: 'lab', day: 24, time: '08:00', resDay: 24, ch: 'api', src: 'fhir', claims: ['80048'],
      note: T('로사르탄 시작 2주 뒤 피검사.', 'Labs two weeks after starting losartan.'),
      lines: [L('크레아티닌', '1.58 mg/dL'), L('신사구체여과율', '47 mL/min/1.73m²'), L('칼륨', '4.9 mmol/L')],
      close: { bmp_recheck: T('크레아티닌 1.52 → 1.58 (4% 상승), 칼륨 4.9: 예상 범위라 약 계속', 'creatinine 1.52 → 1.58 (+4%), potassium 4.9: expected; continue') } },
    { id: 'nephro', item: 'ref_nephro', stop: 'nephro', day: 25, time: '14:00', resDay: 25, ch: 'call', src: 'fhir', claims: ['99204', '76770'],
      note: T('신장내과 첫 진료와 신장 초음파.', 'First nephrology visit and kidney ultrasound.'),
      close: { ref_nephro: T('신장 초음파 정상 크기, 고혈압성 신장병 가능성. 로사르탄 유지', 'normal kidney size on ultrasound; likely hypertensive CKD; continue losartan') },
      follow: [{ id: 'nephro_fu', months: 6, title: T('신장내과 재진', 'Nephrology follow-up'), plain: T('6개월 뒤 신장 수치와 소변 알부민을 확인하고 신장내과에서 약을 조정해요.', 'In 6 months: kidney labs and urine albumin, then a nephrology review of medicines.'), tests: [{ n: 'BMP', cpt: '80048' }, { n: 'UACR', cpt: '82043' }], ev: ['kdigo_2024'], cov: 'visit', domain: 'metabolic' }] },
    { id: 'gi', stop: 'gi', day: 50, time: '07:30', resDay: 53, ch: 'call', src: 'doc', claims: ['45385'],
      note: T('대장내시경과 용종 절제.', 'Colonoscopy with polypectomy.'),
      lines: [L('대장내시경', '상행결장 관상선종 1개 (6 mm) 절제, 고도 이형성 없음', 'One 6 mm tubular adenoma removed (ascending colon), no high-grade dysplasia')] },
    { id: 'lipid', item: 'lipid_recheck', stop: 'lab', day: 71, time: '08:00', resDay: 72, ch: 'api', src: 'fhir', claims: ['80061'],
      note: T('스타틴 시작 후 콜레스테롤 재검.', 'Lipid panel after starting the statin.'),
      lines: [L('LDL 콜레스테롤', '82 mg/dL')], close: { lipid_recheck: T('LDL 141 → 82: 스타틴 효과 확인', 'LDL 141 → 82 on the statin') } }
  ],
  yoon: [
    { id: 'pcp', stop: 'pcp', day: 8, time: '10:00', resDay: 9, ch: 'api', src: 'fhir', claims: ['G0439', '85025', '82728', '86480', '87624'],
      note: T('빈혈 검사 다시 확인, 결핵 혈액검사, HPV 검사. 철분 시작. 소화기내과에 위, 대장 내시경 의뢰.', 'Repeat anemia labs, IGRA, HPV test. Iron started. GI referral for upper and lower endoscopy.'),
      lines: [L('혈색소', '10.4 g/dL'), L('페리틴', '7 ng/mL'), L('평균적혈구용적 (MCV)', '76 fL'), L('IGRA 결핵 혈액검사', '음성', 'Negative'), L('HPV 검사', '음성', 'Negative')],
      ans: { tb: 'neg' }, rx: [{ k: 'iron', startDay: 9, name: RX.iron }],
      close: { igra: T('결핵 혈액검사(IGRA) 음성', 'IGRA negative'), cervix_catchup: T('HPV 검사 음성: 자궁경부암 검진 마무리', 'HPV test negative: cervical screening complete') } },
    { id: 'gi', stop: 'gi', day: 17, time: '08:00', resDay: 21, ch: 'call', src: 'doc', claims: ['43239', '45385'], needs: ['ref', 'pa'],
      note: T('위내시경과 대장내시경을 같은 날. 조직검사와 용종 절제.', 'Upper endoscopy and colonoscopy the same day, with biopsies and polypectomy.'),
      docs: { pages: ['sample/v_yoon_endo.jpg'], pre: 'sample/v_yoon_endo.json', title: T('위, 대장 내시경 결과지와 조직검사 결과지', 'Endoscopy, colonoscopy and pathology report') },
      lines: [L('위내시경', '전정부 만성 위염. 조직검사 시행: 헬리코박터 양성, 장상피화생 없음. 십이지장 조직검사 정상.', 'Chronic antral gastritis. Biopsies: H. pylori present, no intestinal metaplasia. Duodenal biopsies normal.'), L('대장내시경', '관상선종 2개 (4 mm, 7 mm) 절제, 출혈 병변 없음, 고도 이형성 없음', 'Two tubular adenomas (4 mm, 7 mm) removed; no bleeding source; no high-grade dysplasia')],
      ans: { hp: 'pos_treated_unconfirmed' }, rx: [{ k: 'hp_quad', startDay: 22, days: 14, name: RX.hpq }],
      close: { hp_test: T('위 조직검사에서 헬리코박터 양성, 제균 치료 시작', 'H. pylori positive on gastric biopsy; treatment started') } },
    { id: 'iron', item: 'iron_recheck', stop: 'lab', day: 43, time: '08:30', resDay: 43, ch: 'api', src: 'fhir', claims: ['85025', '82728'],
      note: T('철분 시작 후 빈혈 회복 확인.', 'Anemia check on iron.'),
      lines: [L('혈색소', '11.8 g/dL'), L('페리틴', '28 ng/mL')],
      close: { iron_recheck: T('혈색소 10.4 → 11.8: 철분 효과 확인, 3개월 더 복용', 'hemoglobin 10.4 → 11.8: responding; continue 3 more months') } },
    { id: 'tc', item: 'hp_confirm', stop: 'lab', day: 64, time: '08:00', resDay: 65, ch: 'api', src: 'fhir', claims: ['83013'],
      note: T('제균 확인 요소호기검사.', 'Urea breath test for cure.'),
      lines: [L('헬리코박터 요소호기검사', '음성', 'Negative')], ans: { hp: 'pos_treated_confirmed' },
      close: { hp_confirm: T('요소호기검사 음성: 제균 성공', 'urea breath test negative: eradicated') } }
  ],
  namgoong: [
    { id: 'hep', stop: 'hep', day: 10, time: '09:00', resDay: 11, ch: 'call', src: 'fhir', claims: ['99204', '87517', '84460', '87350', '82105'],
      note: T('간 전문의 진료 재개. HBV DNA, 간 수치, e항원, AFP. 3개월 뒤 재검으로 치료 여부 결정.', 'Back in liver care. HBV DNA, ALT, HBeAg, AFP. Recheck in 3 months to decide on treatment.'),
      lines: [L('HBV DNA', '2,400 IU/mL', '2,400 IU/mL'), L('ALT (SGPT)', '38 U/L'), L('B형간염 e항원', '음성', 'Negative'), L('AFP', '4.1 ng/mL'), L('혈소판', '212 ×10³/μL')],
      ans: { hbvCare: 'lt6', hbvInterval: '6m' },
      follow: [{ id: 'hbv_monitor', months: 3, title: T('B형간염 바이러스와 간 수치 재검', 'Hepatitis B viral load and liver enzymes'), plain: T('HBV DNA가 2,000을 조금 넘고 간 수치(ALT)는 정상 상한 근처라 치료 기준의 경계에 있어요. 3개월 뒤 다시 재서 약을 시작할지 정해요.', 'HBV DNA is just over 2,000 and ALT is near the upper limit, at the edge of treatment criteria. A recheck in 3 months decides on medicine.'), tests: [{ n: 'HBV DNA quant', cpt: '87517' }, { n: 'ALT', cpt: '84460' }], ev: ['aasld_hbv_2018'], cov: 'lab', domain: 'liver' }],
      close: { hbv_relink: T('간 전문의 진료 재개 (HBV DNA 2,400, ALT 38, e항원 음성)', 'back in liver care (HBV DNA 2,400, ALT 38, HBeAg negative)'), afp_recheck: T('AFP 11.2 → 4.1, 정상', 'AFP 11.2 → 4.1, normal') } },
    { id: 'img', stop: 'img', day: 14, time: '15:00', resDay: 15, ch: 'api', src: 'doc', claims: ['74183'],
      note: T('간 MRI (조영증강).', 'Liver MRI with contrast.'),
      docs: { pages: ['sample/v_namgoong_mri.jpg'], pre: 'sample/v_namgoong_mri.json', title: T('간 MRI 판독지', 'Liver MRI report') },
      lines: [L('간 MRI (조영증강)', '간 우엽 S6에 1.8 cm 혈관종 (LI-RADS LR-1). 그 밖의 간 결절 없음. 간경변 소견 없음.', '1.8 cm hemangioma in right lobe segment 6 (LI-RADS LR-1). No other liver lesion. No cirrhosis.')],
      close: { liver_lesion: T('간 MRI: 1.8 cm 혈관종 (양성), 추가 검사 필요 없음', 'liver MRI: 1.8 cm hemangioma (benign); no further tests') } },
    { id: 'pcp', stop: 'pcp', day: 16, time: '08:30', resDay: 17, ch: 'api', src: 'fhir', claims: ['99396', '83036', '87338', '86480'],
      note: T('주치의 진료. 당화혈색소, 헬리코박터 대변 검사, 결핵 혈액검사. 가족 B형간염 검사 안내문 발급.', 'Primary care visit. A1c, H. pylori stool antigen, IGRA. Family hepatitis B testing letter.'),
      lines: [L('당화혈색소', '5.9 %'), L('헬리코박터 대변 항원', '음성', 'Negative'), L('IGRA 결핵 혈액검사', '음성', 'Negative')], ans: { hp: 'neg', tb: 'neg' },
      close: { hp_test: T('헬리코박터 대변 항원 음성', 'H. pylori stool antigen negative'), igra: T('결핵 혈액검사(IGRA) 음성', 'IGRA negative') } }
  ],
  ha: [
    // already biopsied before the report was uploaded: the AI fetches the result from the breast center instead of booking
    { id: 'path', fetch: 'breast_us_bx', stop: 'breast', day: 2, resDay: 2, src: 'doc', claims: ['19083', '88305'],
      note: T('초음파 유도 조직검사 결과 (11월 9일 검사).', 'Ultrasound-guided core biopsy result (biopsy Nov 9).'),
      docs: { pages: ['sample/v_ha_path.jpg'], pre: 'sample/v_ha_path.json', title: T('유방 조직검사 결과지', 'Breast biopsy pathology report') },
      lines: [L('유방 조직검사 (초음파 유도)', '좌측 유방 2시 방향 1.1 cm 결절: 섬유선종, 양성. 비정형 없음. 영상 소견과 일치.', 'Left breast 2 o\'clock 1.1 cm mass: fibroadenoma, benign. No atypia. Concordant with imaging.', '2026-11-09')],
      close: { breast_us_bx: T('조직검사 결과 섬유선종 (양성), 영상과 일치', 'biopsy: fibroadenoma (benign), concordant with imaging'), mammo_add: T('추가 영상과 조직검사 결과 확인', 'diagnostic imaging and biopsy result obtained') },
      follow: [{ id: 'breast_fu', months: 6, title: T('유방 추적 초음파', 'Follow-up breast ultrasound'), plain: T('양성 결과가 영상과 일치해서 수술은 필요 없어요. 영상의학과 권고에 따라 6개월 뒤 초음파로 크기 변화만 확인해요.', 'A benign, concordant result needs no surgery. Per the radiologist, a 6-month ultrasound checks for change.'), tests: [{ n: 'Breast ultrasound', cpt: '76642' }], ev: ['acr_bx_2023'], cov: 'diag', domain: 'breast' }] },
    // or, if she says it has not been done yet: booked at the breast center, with a Korean interpreter
    { id: 'bx', alt: 'path', stop: 'breast', day: 10, time: '13:00', resDay: 14, ch: 'call', src: 'doc', claims: ['19083', '88305'], interp: true,
      note: T('초음파 유도 조직검사 (한국어 의료통역).', 'Ultrasound-guided core biopsy (Korean medical interpreter).'),
      docs: { pages: ['sample/v_ha_path.jpg'], pre: 'sample/v_ha_path.json', title: T('유방 조직검사 결과지', 'Breast biopsy pathology report') },
      lines: [L('유방 조직검사 (초음파 유도)', '좌측 유방 2시 방향 1.1 cm 결절: 섬유선종, 양성. 비정형 없음. 영상 소견과 일치.', 'Left breast 2 o\'clock 1.1 cm mass: fibroadenoma, benign. No atypia. Concordant with imaging.')],
      close: { breast_us_bx: T('조직검사 결과 섬유선종 (양성), 영상과 일치', 'biopsy: fibroadenoma (benign), concordant with imaging'), mammo_add: T('추가 영상과 조직검사 결과 확인', 'diagnostic imaging and biopsy result obtained') },
      follow: [{ id: 'breast_fu', months: 6, title: T('유방 추적 초음파', 'Follow-up breast ultrasound'), plain: T('양성 결과가 영상과 일치해서 수술은 필요 없어요. 영상의학과 권고에 따라 6개월 뒤 초음파로 크기 변화만 확인해요.', 'A benign, concordant result needs no surgery. Per the radiologist, a 6-month ultrasound checks for change.'), tests: [{ n: 'Breast ultrasound', cpt: '76642' }], ev: ['acr_bx_2023'], cov: 'diag', domain: 'breast' }] }
  ]
};

/* ------------------------------------------------------------ generic outcomes for any other member
   Each booked item gets a plausible, mostly reassuring result so the loop runs end to end. */
const GEN = {
  hbv_screen: { lines: [L('B형간염 표면항원', '음성', 'Negative'), L('B형간염 표면항체', '음성 (3 mIU/mL)', 'Negative (3 mIU/mL)'), L('B형간염 코어항체 (anti-HBc)', '음성', 'Negative')], ans: { hbv: 'negative' }, close: T('B형간염 음성, 항체 없음: 예방접종 안내로 바뀜', 'hepatitis B negative, not immune: vaccine next') },
  hcv_screen: { lines: [L('C형간염 항체', '음성', 'Negative')], ans: { hcvAns: 'neg' }, close: T('C형간염 항체 음성', 'hepatitis C antibody negative') },
  hcv: { lines: [L('C형간염 항체', '음성', 'Negative')], ans: { hcvAns: 'neg' }, close: T('C형간염 항체 음성', 'hepatitis C antibody negative') },
  igra: { lines: [L('IGRA 결핵 혈액검사', '음성', 'Negative')], ans: { tb: 'neg' }, close: T('결핵 혈액검사(IGRA) 음성', 'IGRA negative') },
  hp_test: { lines: [L('헬리코박터 대변 항원', '음성', 'Negative')], ans: { hp: 'neg' }, close: T('헬리코박터 대변 항원 음성', 'H. pylori stool antigen negative') },
  dm_screen: { lines: [L('당화혈색소', '5.6 %')], close: T('당화혈색소 5.6%, 정상', 'A1c 5.6%, normal') },
  dm_confirm: { lines: [L('당화혈색소', '6.0 %')], close: T('당화혈색소 6.0%: 당뇨 아님, 당뇨 전단계로 관리', 'A1c 6.0%: not diabetes; prediabetes care') },
  lipid_panel: { lines: [L('LDL 콜레스테롤', '118 mg/dL'), L('HDL 콜레스테롤', '54 mg/dL'), L('총콜레스테롤', '196 mg/dL')], close: T('콜레스테롤 검사 완료', 'lipid panel done') },
  crc_due: { stop: 'gi', lines: [L('대장내시경', '정상, 용종 없음', 'Normal, no polyps')], close: T('대장내시경 정상: 다음은 10년 뒤', 'colonoscopy normal: next in 10 years') },
  mammo_due: { lines: [L('유방촬영술', 'BI-RADS 1, 정상', 'BI-RADS 1, negative')], close: T('유방촬영 정상 (BI-RADS 1)', 'mammogram normal (BI-RADS 1)') },
  cervix_due: { lines: [L('HPV 검사', '음성', 'Negative')], close: T('HPV 검사 음성', 'HPV test negative') },
  cervix_catchup: { lines: [L('HPV 검사', '음성', 'Negative')], close: T('HPV 검사 음성: 검진 마무리', 'HPV test negative: screening complete') },
  ldct: { lines: [L('저선량 흉부CT', 'Lung-RADS 2, 4 mm 결절 (양성 소견)', 'Lung-RADS 2, 4 mm nodule (benign appearance)')], close: T('폐 CT Lung-RADS 2: 1년 뒤 다시', 'lung CT Lung-RADS 2: repeat in a year') },
  hcc_surv: { lines: [L('복부초음파', '간 실질 정상, 간 결절 없음', 'Normal liver, no lesion'), L('AFP', '3.2 ng/mL')], close: T('간 초음파 정상, AFP 3.2', 'liver ultrasound normal, AFP 3.2') },
  hbv_relink: { stop: 'hep', lines: [L('HBV DNA', '미검출', 'Not detected'), L('ALT (SGPT)', '22 U/L')], ans: { hbvCare: 'lt6', hbvInterval: '6m' }, close: T('간 전문의 진료 재개, 바이러스 미검출', 'back in liver care; HBV DNA not detected') },
  egd_screen: { stop: 'gi', lines: [L('위내시경', '정상, 이상 소견 없음', 'Normal')], close: T('위내시경 정상', 'upper endoscopy normal') },
  dxa: { lines: [L('골밀도', '요추 T-score -1.4', 'Lumbar spine T-score -1.4')], close: T('골밀도 T-score -1.4', 'DXA T-score -1.4') },
  osteo_frax: { lines: [L('골밀도', '요추 T-score -1.9', 'Lumbar spine T-score -1.9')], close: T('골밀도 재검과 FRAX: 약 기준 아래', 'DXA and FRAX: below the treatment threshold') },
  hbv_vaccine: { rx: [{ k: 'hepb_vax', name: RX.hepb }] },
  statin: { rx: [{ k: 'statin', name: RX.ator10 }] },
  statin_discuss: { rx: [{ k: 'statin', name: RX.ator10 }] },
  predm: { lines: [L('당화혈색소', '5.9 %')], rx: [{ k: 'mdpp', name: RX.mdpp }] },
  quit: { close: T('금연 상담과 금연 약 시작', 'cessation counseling and medicine started') },
  hp_treat: { lines: [L('헬리코박터 대변 항원', '양성', 'Positive')], ans: { hp: 'pos_treated_unconfirmed' }, rx: [{ k: 'hp_quad', days: 14, name: RX.hpq, startOffset: 2 }], close: T('대변 항원 양성, 제균 치료 시작', 'stool antigen positive; treatment started') }
};

// a scripted visit with absolute dates, as the engine's careApply reads it
function visitAbs(v, shift) {
  const sh = shift || 0, d = v.date || dayISO(v.day + sh), r = v.resDate || dayISO((v.resDay != null ? v.resDay : v.day) + sh);
  return Object.assign({}, v, { date: d, resDate: r < d ? d : r,
    rx: (v.rx || []).map(x => Object.assign({}, x, { start: x.start || (x.startDay != null ? dayISO(x.startDay + sh) : dayISO(dayOf(d) + (x.startOffset || 0))) })),
    lines: (v.lines || []).map(l => Object.assign({}, l)) });
}

const api = { visitAbs, STOPS, ITEM_STOP, CITY, providers, SCEN, GEN, dayISO, dayOf, AS_OF, RX };
if (typeof module !== 'undefined' && module.exports) module.exports = api;
else root.AnsimCare = api;
})(typeof window !== 'undefined' ? window : globalThis);
