/*
 * Ansim Care rules engine (demo build 0.9)
 * Birth-country aware preventive care planning for foreign-born adults in the US.
 * Every recommendation carries: personal reasons, evidence ids, codes, coverage, and a diff vs a standard US age/sex plan.
 * This is a demonstration of logic, not medical advice. Clinical decisions belong to the member's physician.
 */
(function (root) {
'use strict';

const VERSION = '0.9.0';
const T = (ko, en) => ({ ko, en });

/* ------------------------------------------------------------------ dates */
function D(s) {
  if (!s) return null;
  if (s instanceof Date) return s;
  const [y, m = '1', d = '1'] = String(s).split('-');
  return new Date(Date.UTC(+y, +m - 1, +d));
}
function iso(dt) { return dt ? dt.toISOString().slice(0, 10) : null; }
function addMonths(dt, n) {
  const x = new Date(dt.getTime());
  const day = x.getUTCDate();
  x.setUTCDate(1);
  x.setUTCMonth(x.getUTCMonth() + Math.round(n));
  const last = new Date(Date.UTC(x.getUTCFullYear(), x.getUTCMonth() + 1, 0)).getUTCDate();
  x.setUTCDate(Math.min(day, last));
  return x;
}
function monthsBetween(a, b) {
  return (b.getUTCFullYear() - a.getUTCFullYear()) * 12 + (b.getUTCMonth() - a.getUTCMonth()) + (b.getUTCDate() - a.getUTCDate()) / 31;
}
const round1 = v => Math.round(v * 10) / 10;
const round2 = v => Math.round(v * 100) / 100;

/* --------------------------------------------------------------- evidence */
// grade: uspstf (USPSTF A/B), guideline (society or CDC), practice (expert practice update), program (payer or national program rule),
// epi (epidemiology used to set a parameter), ansim (Ansim calibration parameter, to be validated with Bridge outcomes)
const EVIDENCE = {
  kr_hbv_epi: { org: 'Korean J Intern Med', year: 2019, grade: 'epi', title: 'The epidemiology of hepatitis B virus infection in Korea (KNHANES 1998 to 2016)', claim: T('2016년 유병률 약 3%, 40~50대가 가장 높고 10대는 0.3%', 'About 3% in 2016, highest in people in their 40s and 50s, 0.3% in teens'), url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC6718747/' },
  kr_hbv_women: { org: 'Int J Infect Dis', year: 2020, grade: 'epi', title: 'HBsAg among Korean women of childbearing age after three decades of universal vaccination', claim: T('1984년 7월 이전 출생 여성 8.6%, 1986~88년생 2.2%, 그 이후 1.1%', 'Women born before July 1984: 8.6%; born 1986 to 1988: 2.2%; later: 1.1%'), url: 'https://www.sciencedirect.com/science/article/pii/S1201971220324565' },
  lee_hp_2018: { org: 'Lee et al., Helicobacter', year: 2018, grade: 'epi', title: 'Seroprevalence of H. pylori in Korea: nationwide study 2015 to 2016', claim: T('20대 24.2%, 30대 38.1%, 40대 57.7%, 50대 64.3%', '20s 24.2%, 30s 38.1%, 40s 57.7%, 50s 64.3%'), url: 'https://pubmed.ncbi.nlm.nih.gov/29345022/' },
  wang_jp_hp_2017: { org: 'Wang et al., Sci Rep', year: 2017, grade: 'epi', title: 'H. pylori prevalence in Japan by birth year: meta-regression of 170,752 people', claim: T('1950년생 59%, 1970년생 35%, 1990년생 16%. 감염은 대부분 5세 전에 일어남', 'Born 1950: 59%; 1970: 35%; 1990: 16%; almost all infection is acquired before age 5'), url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC5686167/' },
  shah_gc_2020: { org: 'Shah et al., Gastroenterology', year: 2020, grade: 'epi', title: 'Gastric cancer incidence by race and ethnicity in Californians 50 and older', claim: T('50세 이상 한국계 남성 비분문부 위암 10만 명당 70명, 여성 33.5명. 백인보다 12~14.5배', 'Korean American men 50+: 70 per 100k non-cardia gastric cancer; women 33.5; 12 to 14.5 times non-Hispanic White'), url: 'https://www.sciencedirect.com/science/article/abs/pii/S0016508520350137' },
  hcc_hp_2001: { org: 'Helicobacter and Cancer Collaborative Group, Gut', year: 2001, grade: 'meta', title: 'Gastric cancer and H. pylori: combined analysis of 12 nested case-control studies', claim: T('헬리코박터 감염 시 비분문부 위암 위험 5.9배', 'Relative risk of non-cardia gastric cancer with H. pylori: 5.9'), url: 'https://eprints.whiterose.ac.uk/243/' },
  lee_erad_meta: { org: 'Lee et al., Gastroenterology (meta-analysis)', year: 2016, grade: 'meta', title: 'Eradication of H. pylori and gastric cancer incidence', claim: T('제균하면 위암 발생 0.53배', 'Eradication lowers gastric cancer incidence (rate ratio 0.53)'), url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC8790410/' },
  fh_gc_2017: { org: 'Yaghoobi et al., World J Gastroenterol', year: 2017, grade: 'meta', title: 'Quantitative risk of gastric cancer in first-degree relatives: meta-analysis', claim: T('가족력이 있으면 위암 위험 2.35배 (1촌만 보면 2.71배)', 'Family history raises risk 2.35-fold (2.71 for first-degree only)'), url: 'https://pubmed.ncbi.nlm.nih.gov/28428723/' },
  fh_gc_2024: { org: 'Aliment Pharmacol Ther', year: 2024, grade: 'meta', title: 'Risk of gastric cancer with first-degree relatives with gastric cancer: meta-analysis', claim: T('1촌 2명 이상이면 2.81배, 가족력과 헬리코박터가 함께 있으면 4.03배', 'Two or more FDRs: RR 2.81; family history plus H. pylori: 4.03'), url: 'https://onlinelibrary.wiley.com/doi/10.1111/apt.17872' },
  rota_smoke_2024: { org: 'Rota et al., Gastric Cancer', year: 2024, grade: 'meta', title: 'Cigarette smoking and gastric cancer: dose-response meta-analysis of 205 studies', claim: T('현재 흡연 1.53배, 과거 흡연 1.30배', 'Current smokers 1.53, former smokers 1.30'), url: 'https://pubmed.ncbi.nlm.nih.gov/38231449/' },
  aga_gim_tr: { org: 'AGA Technical Review', year: 2020, grade: 'meta', title: 'AGA Institute Technical Review on Gastric Intestinal Metaplasia', claim: T('장상피화생 환자 위암 10만 인년당 124명, 불완전형은 3.3배', 'GIM: 12.4 gastric cancers per 10,000 person-years; incomplete type 3.3-fold'), url: 'https://aga-cms-assets.s3.amazonaws.com/20195331219---TR%20Part%201.pdf' },
  olgim_meta: { org: 'Dig Liver Dis', year: 2025, grade: 'meta', title: 'Standardized endoscopic protocols and neoplasia in gastric precancerous conditions: meta-analysis', claim: T('OLGIM 3~4기는 연 1.12% 신생물, 1~2기는 0.38%', 'OLGIM III to IV: 1.12% neoplasia per year; I to II: 0.38%'), url: 'https://www.sciencedirect.com/science/article/pii/S1590865825007571' },
  song_ag_2017: { org: 'Song et al., Gut Liver', year: 2017, grade: 'epi', title: 'Risk factors for gastric tumorigenesis in underlying atrophic gastritis (Korea, 10,185 people)', claim: T('위축 범위가 넓으면 2.3~4.2배, 장상피화생이 있으면 2.7배', 'Wider atrophy HR 2.3 to 4.2; intestinal metaplasia HR 2.7'), url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC5593322/' },
  areia_2018: { org: 'Areia et al., UEG Journal', year: 2018, grade: 'epi', title: 'Endoscopic screening for gastric cancer: cost-utility analysis for intermediate-risk countries', claim: T('위암 위험 10만 명당 10명 이상이면 대장내시경과 함께하는 위내시경, 25명 넘으면 단독 위내시경도 비용 효과적', 'Upper endoscopy is cost-effective with screening colonoscopy at gastric cancer risk 10 per 100k or more; stand-alone above 25 per 100k'), url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC5833230/' },
  reachb_2011: { org: 'Yang et al., Lancet Oncol', year: 2011, grade: 'guideline', title: 'REACH-B: risk estimation for HCC in chronic hepatitis B', claim: T('성별, 나이, ALT, e항원, 바이러스 수치로 10년 간암 위험 0~81.6% 계산', 'Sex, age, ALT, HBeAg and HBV DNA give 10-year HCC risk from 0 to 81.6%'), url: 'https://www.natap.org/2013/HBV/PIIS1470204511700778.pdf' },
  perinatal_hbv: { org: 'Hepatitis B Online (UW) and Chinese meta-analysis', year: 2015, grade: 'meta', title: 'Perinatal HBV transmission without immunoprophylaxis', claim: T('예방 조치가 없으면 보균 어머니에게서 약 40% 전파, 출생 시 감염의 만성화 28~65%', 'About 40% transmission from carrier mothers without prophylaxis; chronicity of perinatal infection 28 to 65%'), url: 'https://www.hepatitisb.uw.edu/go/hbv/preventing-perinatal-transmission-hbv' },
  hp_dx: { org: 'Frontiers in Medicine (meta-analysis)', year: 2023, grade: 'meta', title: 'Diagnostic accuracy of non-invasive H. pylori tests in older adults', claim: T('혈청 민감도 83.7%, 특이도 73.3%. 호기검사 96.4%, 88.3%', 'Serology sensitivity 83.7%, specificity 73.3%; breath test 96.4% and 88.3%'), url: 'https://www.frontiersin.org/articles/10.3389/fmed.2023.1323113' },
  kr_ari: { org: 'CDC Emerging Infectious Diseases', year: 2015, grade: 'epi', title: 'Achievements in and challenges of TB control in South Korea', claim: T('한국 연간 결핵 감염 위험 1965년 5.3%에서 1995년 0.5%로 감소', 'Annual risk of TB infection in Korea fell from 5.3% (1965) to 0.5% (1995)'), url: 'https://wwwnc.cdc.gov/eid/article/21/11/14-1894_article' },
  kr_hcw_igra: { org: 'Korean healthcare worker IGRA study', year: 2021, grade: 'epi', title: 'Annual risk of TB infection in Korean healthcare workers by IGRA', claim: T('IGRA 양성률 20대 6.6%, 30대 14.4%, 40대 34.3%, 50~60대 약 50%', 'IGRA positivity 6.6% (20s), 14.4% (30s), 34.3% (40s), about 50% (50s and 60s)'), url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC8594200/' },
  cdc_hbv_2023: { org: 'CDC', year: 2023, grade: 'guideline', title: 'Screening and Testing for Hepatitis B Virus Infection: CDC Recommendations, United States, 2023 (MMWR RR 72-1)', claim: T('18세 이상 성인은 평생 한 번 3종 검사(HBsAg, anti-HBs, anti-HBc)를 받도록 권고', 'Universal one-time triple-panel HBV screening (HBsAg, anti-HBs, total anti-HBc) for adults 18+'), url: 'https://www.cdc.gov/mmwr/volumes/72/rr/rr7201a1.htm' },
  uspstf_hbv_2020: { org: 'USPSTF', year: 2020, grade: 'uspstf', title: 'Hepatitis B Virus Infection in Adolescents and Adults: Screening (B)', claim: T('B형간염 유병률 2% 이상 국가 출생자 등 고위험군 검사 (B등급)', 'Screen people at increased risk, including those born in countries with HBsAg prevalence of 2% or more (grade B)'), url: 'https://www.uspreventiveservicestaskforce.org/uspstf/recommendation/hepatitis-b-virus-infection-screening' },
  cms_hbv_screen: { org: 'CMS', year: 2016, grade: 'program', title: 'Medicare NCD 210.6 Screening for Hepatitis B Virus Infection', claim: T('메디케어는 유병률 2% 이상 국가 출생자의 B형간염 검사를 본인부담 없이 보장', 'Medicare covers HBV screening at no cost for high-risk beneficiaries, including those born where HBsAg prevalence is 2% or more') },
  acip_hepb_2022: { org: 'CDC ACIP', year: 2022, grade: 'guideline', title: 'Universal Hepatitis B Vaccination in Adults Aged 19 to 59 Years (MMWR 71-13)', claim: T('19~59세는 모두 접종, 60세 이상은 위험요인이 있으면 접종, 없어도 접종 가능', 'Vaccinate all adults 19 to 59; adults 60+ with risk factors should, and others may, receive HepB vaccine'), url: 'https://www.cdc.gov/mmwr/volumes/71/wr/mm7113a1.htm' },
  cms_hepb_vax_2025: { org: 'CMS', year: 2025, grade: 'program', title: 'CY2025 Physician Fee Schedule: expanded Part B hepatitis B vaccine coverage', claim: T('2025년부터 접종을 끝내지 않았거나 접종력을 모르는 메디케어 가입자도 본인부담 없이 접종', 'From 2025, Part B covers HepB vaccine at no cost for people without a completed series or with unknown history'), url: 'https://www.cms.gov/newsroom/press-releases/hhs-finalizes-physician-payment-rule-strengthening-person-centered-care-health-quality-measures' },
  aasld_hbv_2018: { org: 'AASLD', year: 2018, grade: 'guideline', title: 'Update on Prevention, Diagnosis, and Treatment of Chronic Hepatitis B (Terrault et al., Hepatology 2018)', claim: T('B형간염 보유자 중 아시아계 남성 40세 초과, 여성 50세 초과, 간경변, 간암 가족력이 있으면 6개월마다 간 초음파(AFP 병행 가능)', 'HCC surveillance with ultrasound, with or without AFP, every 6 months for HBsAg+ Asian men over 40, Asian women over 50, cirrhosis, or family history of HCC; test household and sexual contacts'), url: 'https://doi.org/10.1002/hep.29800' },
  kowdley_2012: { org: 'Kowdley et al., Hepatology', year: 2012, grade: 'epi', title: 'Prevalence of chronic hepatitis B among foreign-born persons living in the United States by country of origin', claim: T('출생국별 B형간염 추정 유병률 (예: 한국 4.33%, 중국 10.23%, 베트남 12.48%)', 'Estimated chronic HBV prevalence by country of origin (e.g., Korea 4.33%, China 10.23%, Vietnam 12.48%)'), url: 'https://doi.org/10.1002/hep.24804' },
  hbv_vax_programs: { org: 'National immunization records', year: 2015, grade: 'epi', title: 'Infant HepB vaccination start years (Korea 1983 and 1995; Taiwan 1984; China 1992 and 2002; Vietnam 1997, 2002 and 2003; Philippines 1992)', claim: T('예방접종 도입 전에 태어난 세대는 보유율이 높음', 'Cohorts born before national infant vaccination carry most of the chronic HBV burden'), url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC4699283/' },
  uspstf_hcv_2020: { org: 'USPSTF', year: 2020, grade: 'uspstf', title: 'Hepatitis C Virus Infection in Adolescents and Adults: Screening (B)', claim: T('18~79세 평생 1회 검사', 'One-time screening ages 18 to 79'), url: 'https://www.uspreventiveservicestaskforce.org/uspstf/recommendation/hepatitis-c-screening' },
  aasld_masld_2023: { org: 'AASLD', year: 2023, grade: 'guideline', title: 'AASLD Practice Guidance on the clinical assessment and management of NAFLD (Rinella et al., Hepatology 2023)', claim: T('지방간이나 당뇨, 대사 위험이 있으면 FIB-4로 간 섬유화 위험을 나눔 (1.3 미만 저위험, 2.67 초과 고위험)', 'Risk-stratify steatosis or metabolic risk with FIB-4: below 1.3 low risk, above 2.67 high risk, in between needs elastography') },
  iarc_fluke: { org: 'IARC', year: 2012, grade: 'guideline', title: 'IARC Monographs 100B: Clonorchis sinensis and Opisthorchis viverrini (Group 1)', claim: T('간흡충은 담관암의 1군 발암 요인', 'Liver flukes are Group 1 carcinogens for cholangiocarcinoma') },
  kdca_fluke: { org: 'KDCA', year: 2016, grade: 'epi', title: 'Korean river-basin liver fluke surveys', claim: T('낙동강(11.7%), 섬진강(9.9%) 유역 주민의 간흡충 감염률이 높음', 'High Clonorchis positivity along the Nakdong (11.7%) and Seomjin (9.9%) river basins') },
  acg_hp_2024: { org: 'ACG', year: 2024, grade: 'guideline', title: 'ACG Clinical Guideline: Treatment of Helicobacter pylori Infection (Chey et al., AJG 2024)', claim: T('위암 고위험군, 위암 가족력, 감염자의 동거 가족은 검사. 혈청이 아닌 호기, 대변, 조직 검사 사용. 치료 후 모두 제균 확인', 'Test high gastric-cancer-risk groups, family history of gastric cancer and adult household members of positives; use non-serologic tests; confirm eradication after every treatment'), url: 'https://pubmed.ncbi.nlm.nih.gov/39626064/' },
  hooi_2017: { org: 'Hooi et al., Gastroenterology', year: 2017, grade: 'epi', title: 'Global Prevalence of Helicobacter pylori Infection: Systematic Review and Meta-Analysis', claim: T('국가별 헬리코박터 유병률 차이가 큼', 'Large variation in H. pylori prevalence by country'), url: 'https://pubmed.ncbi.nlm.nih.gov/28456631/' },
  kr_hp_trend: { org: 'Korean nationwide multicenter studies', year: 2018, grade: 'epi', title: 'H. pylori seroprevalence in Korea: 66.9% (1998), 59.6% (2005), 54.4% (2011), 43.9% (2016 to 2017)', claim: T('한국 헬리코박터 감염률은 출생 세대가 젊을수록 낮음', 'Korean H. pylori seroprevalence falls with each younger birth cohort'), url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC5988154/' },
  aga_gc_2025: { org: 'AGA', year: 2025, grade: 'practice', title: 'AGA Clinical Practice Update on Screening and Surveillance in Individuals at Increased Risk for Gastric Cancer in the US (Shah et al., Gastroenterology 2025)', claim: T('고발생 지역 출신 이민 1세대, 위암 1촌 가족력은 검진 고려. 내시경이 최선. 고위험 장상피화생은 약 3년마다 추적', 'Consider screening first-generation immigrants from high-incidence regions and people with a first-degree relative with gastric cancer; endoscopy is the best test; surveil high-risk GIM about every 3 years'), url: 'https://mdedge.com/content/gastric-cancer-prevention-new-aga-update-reflects-latest-high-risk-screening-and-surveillance-advice' },
  acg_gpmc_2025: { org: 'ACG', year: 2025, grade: 'guideline', title: 'ACG Clinical Guideline: Diagnosis and Management of Gastric Premalignant Conditions (Morgan et al., AJG 2025)', claim: T('고위험 장상피화생은 3년마다 내시경 추적. 고위험에는 위암 가족력, 고발생 국가 출생, 동아시아계 등이 포함', 'Endoscopic surveillance every 3 years for high-risk GIM; high risk includes family history, birth in a high-incidence nation, and East Asian ancestry') },
  aga_gim_2020: { org: 'AGA', year: 2020, grade: 'guideline', title: 'AGA Clinical Practice Guidelines on Management of Gastric Intestinal Metaplasia (Gupta et al., Gastroenterology 2020)', claim: T('장상피화생이 있으면 헬리코박터를 확인하고 제균. 불완전형, 광범위, 가족력, 고위험 인종과 이민자는 추적 내시경 고려', 'Test and eradicate H. pylori in GIM; consider surveillance in incomplete or extensive GIM, family history, or high-risk ethnic and immigrant groups') },
  aga_atrophic_2021: { org: 'AGA', year: 2021, grade: 'practice', title: 'AGA Clinical Practice Update on the Diagnosis and Management of Atrophic Gastritis (Shah et al., Gastroenterology 2021)', claim: T('진행된 위축성 위염은 약 3년마다 내시경 추적 고려', 'Consider endoscopic surveillance about every 3 years for advanced atrophic gastritis') },
  saumoy_2018: { org: 'Saumoy et al., Gastroenterology', year: 2018, grade: 'epi', title: 'Cost Effectiveness of Gastric Cancer Screening According to Race and Ethnicity', claim: T('아시아계 미국인은 50세에 대장내시경과 함께 위내시경을 하면 비용 효과적', 'Upper endoscopy at 50, done with screening colonoscopy, is cost-effective for Asian Americans') },
  globocan_2022: { org: 'IARC GLOBOCAN', year: 2022, grade: 'epi', title: 'Stomach cancer age-standardised incidence by country, 2022', claim: T('위암 발생률(10만 명당): 몽골 35.5, 일본 27.6, 한국 27.0, 중국 13.7, 베트남 13.4, 인도 4.5, 미국 4.1', 'Gastric cancer ASR per 100k: Mongolia 35.5, Japan 27.6, Korea 27.0, China 13.7, Vietnam 13.4, India 4.5, US 4.1'), url: 'https://www.wcrf.org/preventing-cancer/cancer-statistics/stomach-cancer-statistics/' },
  kr_ncsp: { org: 'Korea National Cancer Screening Program', year: 2024, grade: 'program', title: 'Korean NCSP schedule', claim: T('위내시경 40세부터 2년마다, 간 고위험군 6개월마다, 대장 분변잠혈 50세부터 매년, 유방 40세부터 2년마다, 자궁경부 20세부터 2년마다', 'EGD every 2 years from 40; liver ultrasound every 6 months for high-risk adults 40+; FIT yearly from 50; mammography every 2 years from 40; cervical cytology every 2 years from 20') },
  igclc_2020: { org: 'IGCLC (Blair et al., Lancet Oncol)', year: 2020, grade: 'guideline', title: 'Hereditary diffuse gastric cancer: updated clinical practice guidelines', claim: T('위암 환자가 가족 중 여럿이거나 젊은 나이에 진단되면 유전 상담', 'Refer families with multiple or early-onset gastric cancers for genetic evaluation') },
  uspstf_crc_2021: { org: 'USPSTF', year: 2021, grade: 'uspstf', title: 'Colorectal Cancer: Screening (A for 50 to 75, B for 45 to 49)', claim: T('45~75세 대장암 검진', 'Screen ages 45 to 75'), url: 'https://www.uspreventiveservicestaskforce.org/uspstf/recommendation/colorectal-cancer-screening' },
  usmstf_2020: { org: 'US Multi-Society Task Force', year: 2020, grade: 'guideline', title: 'Recommendations for Follow-Up After Colonoscopy and Polypectomy', claim: T('정상 10년, 작은 관상선종 1~2개 7~10년, 3~4개 3~5년, 5~10개 또는 1cm 이상 3년', 'Normal 10 years; 1 to 2 small tubular adenomas 7 to 10 years; 3 to 4 adenomas 3 to 5 years; 5 to 10 or 10 mm+ 3 years'), url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC7393611/' },
  usmstf_2017_fh: { org: 'US Multi-Society Task Force', year: 2017, grade: 'guideline', title: 'Colorectal Cancer Screening: Recommendations for Persons at Increased Risk (Rex et al.)', claim: T('1촌이 60세 전에 진단되었거나 1촌 2명 이상이면 40세(또는 가장 젊은 진단 나이 10년 전)부터 5년마다 대장내시경', 'FDR diagnosed before 60, or 2+ FDRs: colonoscopy every 5 years from 40 or 10 years before the youngest diagnosis') },
  cms_crc_followon: { org: 'CMS', year: 2023, grade: 'program', title: 'Medicare follow-on colonoscopy after positive stool test; polyp-removal coinsurance phase-down', claim: T('대변검사 양성 후 대장내시경 본인부담 없음. 검진 중 용종 제거 시 2026년 15%, 2027~2029년 10%, 2030년 0%', 'No cost-share for follow-on colonoscopy after a positive stool test; coinsurance when polyps are removed: 15% through 2026, 10% 2027 to 2029, 0% from 2030') },
  hedis_col_e: { org: 'NCQA HEDIS', year: 2026, grade: 'program', title: 'Colorectal Cancer Screening (COL-E): medical history documentation', claim: T('검사 종류와 날짜가 진료 기록에 남아 있으면 해외 검사도 인정', 'Documented screening type and date in the medical history counts, including tests done abroad') },
  uspstf_breast_2024: { org: 'USPSTF', year: 2024, grade: 'uspstf', title: 'Breast Cancer: Screening (B, biennial ages 40 to 74)', claim: T('40~74세 2년마다 유방촬영. 치밀유방 추가 검사는 근거 불충분', 'Biennial mammography 40 to 74; evidence insufficient for supplemental imaging in dense breasts'), url: 'https://www.uspreventiveservicestaskforce.org/uspstf/recommendation/breast-cancer-screening' },
  acr_birads: { org: 'ACR', year: 2013, grade: 'guideline', title: 'BI-RADS Atlas, 5th edition', claim: T('BI-RADS 0 추가 영상, 3은 6개월 뒤 추적, 4~5는 조직검사', 'BI-RADS 0 needs more imaging, 3 needs 6-month follow-up, 4 and 5 need biopsy') },
  fda_density_2024: { org: 'FDA', year: 2024, grade: 'program', title: 'MQSA breast density notification rule (effective Sept 2024)', claim: T('치밀유방이면 결과 통보 시 알려야 함', 'Mammography reports must tell patients when breasts are dense') },
  uspstf_brca_2019: { org: 'USPSTF', year: 2019, grade: 'uspstf', title: 'BRCA-Related Cancer: Risk Assessment, Genetic Counseling, and Genetic Testing (B)', claim: T('유방, 난소, 췌장, 전립선암 가족력이 있으면 위험 평가 후 유전 상담', 'Assess family history of breast, ovarian, tubal, peritoneal, pancreatic or prostate cancer; refer positives for counseling') },
  uspstf_cervix_2024: { org: 'USPSTF (draft) and HRSA WPSI', year: 2026, grade: 'uspstf', title: 'Cervical Cancer Screening: 21 to 29 cytology every 3 years; 30 to 65 HPV every 5 years, self-collection allowed', claim: T('30~65세 HPV 검사 5년마다(자가 채취 가능), 65세 넘고 이전 검진이 충분하면 중단', 'HPV every 5 years at 30 to 65 (self-collected allowed); stop after 65 with adequate prior screening'), url: 'https://www.uspreventiveservicestaskforce.org/uspstf/draft-recommendation/cervical-cancer-screening-adults-adolescents' },
  uspstf_lung_2021: { org: 'USPSTF', year: 2021, grade: 'uspstf', title: 'Lung Cancer: Screening (B)', claim: T('50~80세, 20갑년 이상, 현재 흡연 또는 금연 15년 이내면 매년 저선량 CT (메디케어는 77세까지)', 'Annual LDCT ages 50 to 80 with 20 pack-years who smoke or quit within 15 years (Medicare covers to 77)'), url: 'https://www.uspreventiveservicestaskforce.org/uspstf/recommendation/lung-cancer-screening' },
  tw_lung_2022: { org: 'Taiwan Health Promotion Administration', year: 2022, grade: 'program', title: 'Taiwan national LDCT program for family history of lung cancer and heavy smokers', claim: T('대만은 폐암 가족력이 있으면 흡연과 관계없이 저선량 CT 제공', 'Taiwan offers LDCT to people with a family history of lung cancer regardless of smoking') },
  uspstf_aaa_2019: { org: 'USPSTF', year: 2019, grade: 'uspstf', title: 'Abdominal Aortic Aneurysm: Screening (B for men 65 to 75 who ever smoked)', claim: T('65~75세 흡연 경험 남성 1회 복부 초음파', 'One-time ultrasound for men 65 to 75 who ever smoked') },
  uspstf_tobacco_2021: { org: 'USPSTF', year: 2021, grade: 'uspstf', title: 'Tobacco Smoking Cessation in Adults (A)', claim: T('흡연자에게 금연 상담과 약물', 'Counseling and medication for adults who smoke') },
  ada_2025: { org: 'ADA', year: 2025, grade: 'guideline', title: 'Standards of Care in Diabetes 2025, Section 2', claim: T('아시아계는 BMI 23부터 검사 기준, 35세부터 모두 검사, 당뇨 전단계는 매년 재검', 'Test Asian Americans from BMI 23; test everyone from 35; retest prediabetes yearly and normal results every 3 years') },
  uspstf_dm_2021: { org: 'USPSTF', year: 2021, grade: 'uspstf', title: 'Prediabetes and Type 2 Diabetes: Screening (B, 35 to 70 with overweight or obesity)', claim: T('35~70세 과체중(BMI 25) 이상 검사. 아시아계는 23부터 고려', 'Screen 35 to 70 with BMI 25+; consider 23+ for Asian Americans') },
  cms_mdpp: { org: 'CMS', year: 2024, grade: 'program', title: 'Medicare Diabetes Prevention Program eligibility', claim: T('BMI 25 이상(아시아계는 23), 당화혈색소 5.7~6.4% 또는 공복혈당 110~125면 무료', 'Free for BMI 25+ (23+ if Asian) with A1c 5.7 to 6.4% or fasting glucose 110 to 125'), url: 'https://www.cms.gov/priorities/innovation/files/mdpp-bene-elig-fs.pdf' },
  acc_aha_2018: { org: 'ACC/AHA', year: 2018, grade: 'guideline', title: '2018 Guideline on the Management of Blood Cholesterol', claim: T('LDL 190 이상은 바로 고강도 스타틴. 남아시아계, LDL 160 이상, 조기 심혈관질환 가족력은 위험 증가 요인', 'LDL 190+ starts high-intensity statin; South Asian ancestry, LDL 160+, and premature ASCVD in family are risk enhancers'), url: 'https://www.acc.org/~/media/Non-Clinical/Files-PDFs-Excel-MS-Word-etc/Guidelines/2018/Blood-Cholesterol-Overview-Tool-Primary-and-Secondary-Prevention.pdf?la=en' },
  uspstf_statin_2022: { org: 'USPSTF', year: 2022, grade: 'uspstf', title: 'Statin Use for the Primary Prevention of CVD in Adults (B for 10-year risk 10%+)', claim: T('40~75세, 위험요인 1개 이상, 10년 위험 10% 이상이면 스타틴', 'Statin for ages 40 to 75 with 1+ risk factor and 10-year risk of 10%+') },
  goff_pce_2013: { org: 'ACC/AHA (Goff et al.)', year: 2013, grade: 'guideline', title: 'Pooled Cohort Equations for 10-year ASCVD risk', claim: T('아시아계는 백인 식을 쓰며 동아시아계는 위험을 높게, 남아시아계는 낮게 볼 수 있음', 'Asian Americans use the white equations, which may overestimate East Asian and underestimate South Asian risk') },
  kdigo_2024: { org: 'KDIGO', year: 2024, grade: 'guideline', title: 'KDIGO 2024 Clinical Practice Guideline for CKD', claim: T('신장 기능(eGFR)과 소변 알부민을 함께 확인', 'Evaluate CKD with eGFR plus urine albumin-to-creatinine ratio') },
  aga_ida_2020: { org: 'AGA', year: 2020, grade: 'guideline', title: 'AGA Clinical Practice Guidelines on the Gastrointestinal Evaluation of Iron Deficiency Anemia', claim: T('폐경 후 여성과 남성의 철결핍성 빈혈은 위, 대장 내시경과 헬리코박터 검사', 'Bidirectional endoscopy and noninvasive H. pylori testing for IDA in men and postmenopausal women') },
  uspstf_thyroid_2017: { org: 'USPSTF', year: 2017, grade: 'uspstf', title: 'Thyroid Cancer: Screening (D, recommends against)', claim: T('증상 없는 성인의 갑상선암 검진은 권하지 않음', 'Recommends against screening asymptomatic adults for thyroid cancer') },
  acr_tirads_2017: { org: 'ACR', year: 2017, grade: 'guideline', title: 'ACR TI-RADS (Tessler et al.)', claim: T('저위험 결절(TR3)은 2.5cm 이상 세침검사, 1.5cm 이상 추적. 그보다 작으면 추가 검사 없음', 'Low-suspicion (TR3) nodules: FNA at 2.5 cm, follow-up at 1.5 cm; smaller needs nothing further') },
  uspstf_osteo_2025: { org: 'USPSTF', year: 2025, grade: 'uspstf', title: 'Osteoporosis to Prevent Fractures: Screening (B for women 65+ and younger postmenopausal women at risk)', claim: T('65세 이상 여성, 위험이 높은 65세 미만 폐경 여성 골밀도 검사', 'Screen women 65+ and postmenopausal women under 65 at increased risk'), url: 'https://www.uspreventiveservicestaskforce.org/uspstf/recommendation/osteoporosis-screening' },
  uspstf_ltbi_2023: { org: 'USPSTF', year: 2023, grade: 'uspstf', title: 'Latent Tuberculosis Infection in Adults: Screening (B)', claim: T('결핵 유병률이 높은 나라 출생자나 거주 경험자는 잠복결핵 검사', 'Screen people born in or former residents of countries with increased TB prevalence'), url: 'https://www.uspreventiveservicestaskforce.org/uspstf/recommendation/latent-tuberculosis-infection-screening' },
  cdph_tb_ra: { org: 'California Department of Public Health', year: 2018, grade: 'guideline', title: 'California Adult TB Risk Assessment', claim: T('미국, 캐나다, 호주, 뉴질랜드, 서유럽, 북유럽 외 국가 출생은 결핵 고위험. IGRA 혈액검사 권장. 당뇨, 흡연자 우선', 'Birth anywhere except the US, Canada, Australia, New Zealand, western or northern Europe counts as elevated TB risk; IGRA preferred; prioritize diabetes and smoking'), url: 'https://www.cdph.ca.gov/Programs/CID/DCDC/CDPH%20Document%20Library/CA-Adult-TB-Risk-Assessment.pdf' },
  cdc_tb_2024: { org: 'CDC', year: 2024, grade: 'epi', title: 'Provisional TB data, United States, 2024', claim: T('해외 출생자 결핵 발생률 10만 명당 15.5명, 미국 출생자 0.8명', 'TB incidence 15.5 per 100k in non-US-born vs 0.8 in US-born persons'), url: 'https://www.cdc.gov/tb-data/2024-provisional' },
  who_tb: { org: 'WHO / World Bank', year: 2024, grade: 'epi', title: 'Estimated TB incidence by country', claim: T('국가별 결핵 발생률', 'Country TB incidence') },
  forsyth_chagas_2022: { org: 'Forsyth et al., J Infect Dis', year: 2022, grade: 'guideline', title: 'Recommendations for Screening and Diagnosis of Chagas Disease in the United States', claim: T('멕시코, 중남미 출생자는 샤가스병 혈액검사 (가임기 여성 우선)', 'Test people born in Mexico, Central or South America, with priority for women of reproductive age') },
  uspstf_panc_2019: { org: 'USPSTF', year: 2019, grade: 'guideline', title: 'Screening for Pancreatic Cancer: Reaffirmation Recommendation Statement', claim: T('증상 없는 평균 위험 성인의 췌장암 검진은 권하지 않음 (D)', 'Recommends against screening asymptomatic average-risk adults (D)'), url: 'https://doi.org/10.1001/jama.2019.10232' },
  aga_panc_2020: { org: 'Aslanian et al., Gastroenterology (AGA)', year: 2020, grade: 'guideline', title: 'AGA Clinical Practice Update on Pancreas Cancer Screening in High-Risk Individuals', claim: T('가족성 췌장암이나 관련 유전자 변이가 있으면 MRI나 내시경 초음파로 매년 감시 고려', 'Consider annual MRI or EUS surveillance with familial pancreatic cancer or a predisposing variant'), url: 'https://doi.org/10.1053/j.gastro.2020.03.088' },
  caps_2020: { org: 'Goggins et al., Gut (CAPS)', year: 2020, grade: 'guideline', title: 'International CAPS consortium: management of patients with increased risk for familial pancreatic cancer', claim: T('직계 2명 이상 가족력이나 유전자 변이가 있으면 50세(또는 가족 진단 나이보다 10년 일찍)부터 감시', 'Surveillance from 50, or 10 years before the youngest affected relative, for qualifying families or carriers'), url: 'https://doi.org/10.1136/gutjnl-2019-319352' },
  lam_npc_2023: { org: 'Lam et al., Cancer', year: 2023, grade: 'practice', title: 'Recommendations for EBV-based screening for nasopharyngeal cancer in high- and intermediate-risk regions', claim: T('중국 남부 등 고발생 지역은 EBV 기반 비인두암 검진 권고', 'EBV-based NPC screening recommended in high-incidence regions such as southern China'), url: 'https://researchonline.jcu.edu.au/78324/1/78324.pdf' },
  liu_npc_fh: { org: 'Liu et al., Cancer Epidemiol', year: 2017, grade: 'epi', title: 'Quantification of familial risk for NPC in a high-incidence area', claim: T('1촌이 비인두암이면 위험 4.6배', 'First-degree family history raises NPC risk 4.6-fold'), url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC5498222/' },
  acip_adult_2025: { org: 'CDC ACIP', year: 2025, grade: 'guideline', title: 'Adult immunization schedule', claim: T('대상포진 50세부터 2회, 폐렴구균 50세부터', 'Recombinant zoster from 50 (2 doses); pneumococcal conjugate from 50') },
  acg_dyspepsia_2017: { org: 'ACG and CAG', year: 2017, grade: 'guideline', title: 'ACG and CAG Clinical Guideline: Management of Dyspepsia', claim: T('60세 이상 소화불량, 체중 감소, 삼킴 곤란, 출혈 같은 경고 증상은 내시경', 'Endoscopy for dyspepsia at 60+ and for alarm features such as weight loss, dysphagia or bleeding') },
  cdc_ti_igra: { org: 'CDC Technical Instructions', year: 2018, grade: 'program', title: 'TB Technical Instructions for Civil Surgeons', claim: T('2018년 10월부터 영주권 신체검사에서 2세 이상은 IGRA 혈액검사', 'Since October 2018, immigration medical exams use IGRA for applicants aged 2+') },
  who_asia_bmi: { org: 'WHO Expert Consultation', year: 2004, grade: 'guideline', title: 'Appropriate BMI for Asian populations', claim: T('아시아인은 BMI 23부터 위험 증가, 27.5부터 고위험', 'Asian action points at BMI 23 and 27.5') }
};

/* --------------------------------------------------------------- countries */
// hbv: Kowdley 2012 estimated prevalence (%); cohorts give the national infant vaccination timeline used for birth-year adjustment.
// gastric: GLOBOCAN 2022 ASR per 100k (both sexes) where verified; level drives EGD and H. pylori priority.
// tb: incidence per 100k, latest available year.
const COUNTRIES = {
  KR: {
    code: 'KR', name: T('한국', 'South Korea'), adj: T('한국', 'Korean'), lang: 'ko', asian: true, east: true,
    hbv: { prev: 4.33, cohorts: [[1982, 'high', T('1983년 예방접종 도입 전 출생', 'born before HepB vaccine (1983)')], [1994, 'mid', T('국가 예방접종(1995) 전 출생', 'born before the national program (1995)')], [9999, 'low', T('국가 예방접종 이후 출생', 'born after the national program')]] },
    gastric: { asr: 27.0, level: 'high' },
    hp: { level: 'high', note: T('한국 감염률 43.9% (2016~17), 고령일수록 높음', 'Korea 43.9% (2016 to 2017), higher in older cohorts'), ev: 'kr_hp_trend' },
    tb: { rate: 35, year: 2024 },
    fluke: { species: 'Clonorchis sinensis', where: T('낙동강, 섬진강, 영산강 유역', 'Nakdong, Seomjin and Yeongsan river basins') },
    program: 'kr_ncsp', record: true
  },
  CN: {
    code: 'CN', name: T('중국', 'China'), adj: T('중국', 'Chinese'), lang: 'zh', asian: true, east: true,
    hbv: { prev: 10.23, cohorts: [[1991, 'high', T('1992년 예방접종 도입 전 출생', 'born before HepB vaccine (1992)')], [2001, 'mid', T('무료 국가 접종(2002) 전 출생', 'born before free national vaccination (2002)')], [9999, 'low', T('무료 국가 접종 이후 출생', 'born after free national vaccination')]] },
    gastric: { asr: 13.7, level: 'elevated' },
    hp: { level: 'high', note: T('중국 감염률 약 44~47%', 'China about 44 to 47%'), ev: 'hooi_2017' },
    tb: { rate: 51, year: 2023 },
    fluke: { species: 'Clonorchis sinensis', where: T('광둥, 광시, 동북 지역', 'Guangdong, Guangxi and the northeast') },
    npcRegions: ['south']
  },
  TW: {
    code: 'TW', name: T('대만', 'Taiwan'), adj: T('대만', 'Taiwanese'), lang: 'zh', asian: true, east: true,
    hbv: { prev: 10.23, cohorts: [[1983, 'high', T('1984년 예방접종 도입 전 출생 (보유율 15~20%)', 'born before HepB vaccine (1984), carrier rate 15 to 20%')], [1985, 'mid', T('전면 접종(1986) 직전 출생', 'born just before universal vaccination (1986)')], [9999, 'low', T('전면 접종 이후 출생', 'born after universal vaccination')]] },
    gastric: { asr: null, level: 'moderate' },
    hp: { level: 'mid', note: T('대만은 한국, 일본보다 위암이 적음', 'Lower gastric cancer burden than Korea or Japan'), ev: 'hooi_2017' },
    tb: { rate: 28.2, year: 2023 },
    lungNeverSmoker: true
  },
  JP: {
    code: 'JP', name: T('일본', 'Japan'), adj: T('일본', 'Japanese'), lang: 'ja', asian: true, east: true,
    hbv: { prev: 0.63, cohorts: [[9999, 'low', T('일본은 B형간염 유병률이 2% 미만', 'Japan HBV prevalence below 2%')]] },
    gastric: { asr: 27.6, level: 'high' },
    hp: { level: 'cohort', note: T('일본은 젊은 세대 감염률이 크게 낮아짐', 'Prevalence has fallen sharply in younger Japanese cohorts'), ev: 'hooi_2017' },
    tb: { rate: 9.8, year: 2024, lowNow: true }
  },
  VN: {
    code: 'VN', name: T('베트남', 'Vietnam'), adj: T('베트남', 'Vietnamese'), lang: 'vi', asian: true, east: false,
    hbv: { prev: 12.48, cohorts: [[1996, 'high', T('1997년 예방접종 도입 전 출생', 'born before HepB vaccine (1997)')], [2002, 'mid', T('전국 접종(2002~03) 전후 출생', 'born around nationwide rollout (2002 to 2003)')], [9999, 'low', T('출생 직후 접종 도입 이후 출생', 'born after birth-dose introduction')]] },
    gastric: { asr: 13.4, level: 'elevated' },
    hp: { level: 'high', note: T('베트남 감염률 약 66%', 'Vietnam about 66%'), ev: 'hooi_2017' },
    tb: { rate: 182, year: 2023 },
    fluke: { species: 'Clonorchis sinensis or Opisthorchis viverrini', where: T('북부(간흡충), 중남부(태국간흡충)', 'north (Clonorchis), central and south (Opisthorchis)') },
    npcRegions: ['all']
  },
  PH: {
    code: 'PH', name: T('필리핀', 'Philippines'), adj: T('필리핀', 'Filipino'), lang: 'tl', asian: true, east: false,
    hbv: { prev: 7.36, cohorts: [[1991, 'high', T('1992년 예방접종 도입 전 출생', 'born before HepB vaccine (1992)')], [2006, 'mid', T('출생 직후 접종(2007) 전 출생', 'born before birth-dose program (2007)')], [9999, 'low', T('출생 직후 접종 이후 출생', 'born after birth-dose program')]] },
    gastric: { asr: null, level: 'low' },
    hp: { level: 'mid', note: T('필리핀은 위암 발생률이 낮은 편', 'Lower gastric cancer incidence'), ev: 'hooi_2017' },
    tb: { rate: 643, year: 2023 }
  },
  IN: {
    code: 'IN', name: T('인도', 'India'), adj: T('인도', 'Indian'), lang: 'hi', asian: true, east: false, southAsian: true,
    hbv: { prev: 3.23, cohorts: [[2001, 'mid', T('국가 접종(2002 시범, 2011 전국) 전 출생', 'born before national vaccination (2002 pilot, 2011 nationwide)')], [9999, 'low', T('국가 접종 이후 출생', 'born after national vaccination')]] },
    gastric: { asr: 4.5, level: 'low' },
    hp: { level: 'high', note: T('인도 감염률 약 79%', 'India about 79%'), ev: 'hooi_2017' },
    tb: { rate: 187, year: 2023 }
  },
  MX: {
    code: 'MX', name: T('멕시코', 'Mexico'), adj: T('멕시코', 'Mexican'), lang: 'es', asian: false, east: false, latin: true,
    hbv: { prev: 0.49, cohorts: [[9999, 'low', T('멕시코는 B형간염 유병률이 2% 미만', 'Mexico HBV prevalence below 2%')]] },
    gastric: { asr: null, level: 'moderate' },
    hp: { level: 'high', note: T('중남미는 헬리코박터 감염률이 높음', 'High prevalence across Latin America'), ev: 'hooi_2017' },
    tb: { rate: 28, year: 2024 },
    chagas: true
  },
  US_ASIAN: {
    code: 'US_ASIAN', name: T('미국 출생 아시아계', 'US-born Asian American'), adj: T('미국 출생', 'US-born'), lang: 'en', asian: true, east: true, usBorn: true,
    hbv: { prev: null, cohorts: [[9999, 'low', T('미국 출생', 'US-born')]] },
    gastric: { asr: null, level: 'moderate' }, hp: { level: 'mid', note: T('비백인 인종은 미국 지침상 헬리코박터 검사 고려군', 'Non-White groups are considered for H. pylori testing'), ev: 'acg_hp_2024' }, tb: { rate: null, year: null }
  },
  US: {
    code: 'US', name: T('미국 출생 (백인)', 'US-born (White)'), adj: T('미국 출생', 'US-born'), lang: 'en', asian: false, east: false, usBorn: true,
    hbv: { prev: null, cohorts: [[9999, 'low', T('미국 출생', 'US-born')]] },
    gastric: { asr: 4.1, level: 'low' }, hp: { level: 'low', note: T('', ''), ev: 'hooi_2017' }, tb: { rate: null, year: null }
  },
  OTHER: {
    code: 'OTHER', name: T('기타', 'Other'), adj: T('기타', 'Other'), lang: 'en', asian: false, east: false,
    hbv: { prev: null, cohorts: [[9999, 'low', T('출생국 정보 부족', 'insufficient country data')]] },
    gastric: { asr: null, level: 'low' }, hp: { level: 'mid', note: T('', ''), ev: 'hooi_2017' }, tb: { rate: null, year: null }
  }
};
const US_BASE = { gastricAsr: 4.1, tbRate: 2.9 };

/* --------------------------------------------------------------- params */
// kind: guideline values are fixed by the cited source; ansim values are calibration parameters tuned with Bridge outcome data.
const PARAMS = {
  gcColo: { v: 10, kind: 'guideline', label: T('대장내시경 때 위내시경을 함께 권하는 연간 위암 위험 (10만 명당)', 'Annual gastric cancer risk to add EGD to colonoscopy (per 100k)'), basis: ['areia_2018'] },
  gcAlone: { v: 25, kind: 'ansim', label: T('단독 위내시경을 권하는 연간 위암 위험 (10만 명당)', 'Annual gastric cancer risk for stand-alone EGD (per 100k)'), basis: ['areia_2018'], min: 15, max: 60 },
  egdMinAge: { v: 40, kind: 'ansim', label: T('위내시경 검진 상의 최소 나이', 'Minimum age for screening EGD'), basis: ['kr_ncsp'], min: 35, max: 50 },
  egdMaxAge: { v: 75, kind: 'ansim', label: T('위내시경 검진 상의 상한 나이', 'Upper age for screening EGD discussion'), basis: ['aga_gc_2025'], min: 70, max: 85 },
  gimStageWindowMonths: { v: 12, kind: 'ansim', label: T('조직검사 없이 장상피화생 소견 시 재내시경 기한(개월)', 'Months to staging EGD when GIM was not biopsied'), basis: ['aga_gc_2025', 'aga_gim_2020'], min: 6, max: 36 },
  gimSurveilYears: { v: 3, kind: 'guideline', label: T('고위험 장상피화생 추적 간격(년)', 'High-risk GIM surveillance interval (years)'), basis: ['acg_gpmc_2025', 'aga_gc_2025'] },
  hpNextP: { v: 0.35, kind: 'ansim', label: T('다음 진료 때 헬리코박터 검사를 권하는 현재 감염 확률', 'Active H. pylori probability for next-visit testing'), basis: ['acg_hp_2024', 'lee_hp_2018'], min: 0.15, max: 0.6, step: 0.05 },
  hpRoutineP: { v: 0.10, kind: 'ansim', label: T('헬리코박터 검사를 안내하는 최소 확률', 'Minimum active H. pylori probability to offer testing'), basis: ['acg_hp_2024'] },
  hbvNowP: { v: 0.10, kind: 'ansim', label: T('B형간염 검사를 지금 권하는 보균 확률', 'Carrier probability for B testing now'), basis: ['cdc_hbv_2023'], min: 0.05, max: 0.3, step: 0.01 },
  hbvNextP: { v: 0.02, kind: 'guideline', label: T('B형간염 우선 검사 확률 (미국 기준 유병률 2%)', 'Carrier probability for priority testing (USPSTF 2% rule)'), basis: ['uspstf_hbv_2020'] },
  ltbiNextP: { v: 0.25, kind: 'ansim', label: T('다음 진료 때 잠복결핵 검사를 권하는 감염 확률', 'LTBI probability for next-visit IGRA'), basis: ['cdph_tb_ra', 'kr_ari'], min: 0.1, max: 0.5, step: 0.05 },
  ltbiRoutineP: { v: 0.05, kind: 'ansim', label: T('잠복결핵 검사를 안내하는 최소 확률', 'Minimum LTBI probability to offer IGRA'), basis: ['uspstf_ltbi_2023'] },
  hccMaleAge: { v: 40, kind: 'guideline', label: T('간암 감시 시작 나이 (아시아계 남성)', 'HCC surveillance age, Asian men'), basis: ['aasld_hbv_2018'] },
  hccFemaleAge: { v: 50, kind: 'guideline', label: T('간암 감시 시작 나이 (아시아계 여성)', 'HCC surveillance age, Asian women'), basis: ['aasld_hbv_2018'] },
  hbvPrevThreshold: { v: 2, kind: 'guideline', label: T('출생국 B형간염 유병률 기준(%)', 'Birth-country HBsAg prevalence threshold (%)'), basis: ['uspstf_hbv_2020', 'cms_hbv_screen'] },
  chagasPriorityMaxAge: { v: 50, kind: 'ansim', label: T('샤가스 우선 검사 상한 나이 (여성)', 'Upper age for priority Chagas testing (women)'), basis: ['forsyth_chagas_2022'], min: 40, max: 60 },
  bmiAsian: { v: 23, kind: 'guideline', label: T('아시아계 BMI 기준', 'Asian BMI threshold'), basis: ['ada_2025', 'who_asia_bmi', 'cms_mdpp'] },
  fib4Low: { v: 1.3, kind: 'guideline', label: T('FIB-4 저위험 기준', 'FIB-4 low-risk cut-off'), basis: ['aasld_masld_2023'] },
  fib4LowOld: { v: 2.0, kind: 'guideline', label: T('FIB-4 저위험 기준 (65세 이상)', 'FIB-4 low-risk cut-off, age 65+'), basis: ['aasld_masld_2023'] },
  fib4High: { v: 2.67, kind: 'guideline', label: T('FIB-4 고위험 기준', 'FIB-4 high-risk cut-off'), basis: ['aasld_masld_2023'] },
  voiStop: { v: 0.03, kind: 'ansim', label: T('질문을 멈추는 기준 (답이 안내를 바꿀 확률)', 'Stop asking when no answer can change the plan with this probability'), basis: [], min: 0.01, max: 0.1, step: 0.01 }
};
function paramValues(over) {
  const o = {};
  for (const k in PARAMS) o[k] = (over && over[k] != null) ? over[k] : PARAMS[k].v;
  return o;
}

/* --------------------------------------------------------------- probability layer */
// Every person gets a probability per condition, built from (1) the birth cohort's exposure environment in the birth country,
// (2) the years actually lived there, (3) family clustering, and (4) home-country test results weighted by test accuracy.
// q marks data quality: survey (national survey or registry), meta (meta-analysis or meta-regression),
// estimate (regional figure scaled by a documented rule), assumed (Ansim parameter awaiting Bridge calibration).
const Q_LABEL = { survey: T('국가 조사', 'national survey'), meta: T('메타분석', 'meta-analysis'), estimate: T('추정치', 'estimate'), assumed: T('안심 가정', 'Ansim assumption') };

// HBsAg prevalence (%) by birth-year band for people raised in the country.
const HBV_COHORT = {
  KR: { q: 'survey', ev: ['kr_hbv_epi', 'kr_hbv_women'], bands: [[1959, 4.0], [1983, 5.0], [1988, 2.2], [1994, 1.1], [9999, 0.3]] },
  CN: { q: 'estimate', ev: ['kowdley_2012', 'hbv_vax_programs'], bands: [[1991, 10.2], [2001, 4.0], [9999, 1.0]] },
  TW: { q: 'estimate', ev: ['kowdley_2012', 'hbv_vax_programs'], bands: [[1983, 15.0], [1985, 5.0], [9999, 1.0]] },
  VN: { q: 'estimate', ev: ['kowdley_2012', 'hbv_vax_programs'], bands: [[1996, 12.5], [2002, 6.0], [9999, 2.0]] },
  PH: { q: 'estimate', ev: ['kowdley_2012'], bands: [[1991, 7.4], [2006, 4.0], [9999, 1.5]] },
  IN: { q: 'estimate', ev: ['kowdley_2012'], bands: [[2001, 3.2], [9999, 1.5]] },
  JP: { q: 'estimate', ev: ['kowdley_2012'], bands: [[9999, 0.6]] },
  MX: { q: 'estimate', ev: ['kowdley_2012'], bands: [[9999, 0.5]] },
  US_ASIAN: { q: 'assumed', ev: [], bands: [[9999, 0.5]] },
  US: { q: 'assumed', ev: [], bands: [[9999, 0.1]] },
  OTHER: { q: 'assumed', ev: [], bands: [[9999, 1.0]] }
};
// H. pylori ever-infected (%) by birth year. Korea: 2015 to 2016 nationwide survey by age, converted to birth years.
// Japan: meta-regression by birth year (interpolated). Others: national figure with the Korean age gradient.
const HP_COHORT = {
  KR: { q: 'survey', ev: ['lee_hp_2018'], bands: [[1955, 60.0], [1965, 64.3], [1975, 57.7], [1985, 38.1], [1995, 24.2], [9999, 15.0]] },
  JP: { q: 'meta', ev: ['wang_jp_hp_2017'], points: [[1930, 67.4], [1940, 64.1], [1950, 59.1], [1960, 49.1], [1970, 34.9], [1980, 24.6], [1990, 15.6], [2000, 6.6]] },
  CN: { q: 'estimate', ev: ['hooi_2017'], bands: [[1970, 55], [1985, 45], [9999, 30]] },
  TW: { q: 'estimate', ev: ['hooi_2017'], bands: [[1970, 50], [1985, 35], [9999, 20]] },
  VN: { q: 'estimate', ev: ['hooi_2017'], bands: [[1980, 70], [9999, 55]] },
  PH: { q: 'estimate', ev: ['hooi_2017'], bands: [[9999, 34]] },
  IN: { q: 'estimate', ev: ['hooi_2017'], bands: [[9999, 79]] },
  MX: { q: 'estimate', ev: ['hooi_2017'], bands: [[1980, 70], [9999, 55]] },
  US_ASIAN: { q: 'assumed', ev: [], bands: [[9999, 20]] },
  US: { q: 'assumed', ev: [], bands: [[9999, 10]] },
  OTHER: { q: 'assumed', ev: [], bands: [[9999, 35]] }
};
// Non-cardia gastric cancer per 100,000 per year at age 50+, first-generation (men, women).
// Korea: California registry for Korean Americans 50+. Japan, China, Vietnam, India: sex-specific GLOBOCAN 2022 ratio to Korea applied to that rate.
const GC_BASE = {
  KR: { m: 70, f: 33.5, q: 'survey', ev: ['shah_gc_2020'] },
  JP: { m: 74.6, f: 31.5, q: 'estimate', ev: ['shah_gc_2020', 'globocan_2022'] },
  CN: { m: 35.5, f: 16.5, q: 'estimate', ev: ['shah_gc_2020', 'globocan_2022'] },
  VN: { m: 33.9, f: 18.2, q: 'estimate', ev: ['shah_gc_2020', 'globocan_2022'] },
  TW: { m: 24.5, f: 11.7, q: 'assumed', ev: ['shah_gc_2020'] },
  PH: { m: 14.0, f: 6.7, q: 'assumed', ev: ['shah_gc_2020'] },
  IN: { m: 11.7, f: 5.6, q: 'estimate', ev: ['shah_gc_2020', 'globocan_2022'] },
  MX: { m: 14.0, f: 6.7, q: 'assumed', ev: ['shah_gc_2020'] },
  US_ASIAN: { m: 20, f: 10, q: 'assumed', ev: ['shah_gc_2020'] },
  US: { m: 5.4, f: 2.6, q: 'estimate', ev: ['shah_gc_2020'] },
  OTHER: { m: 10, f: 5, q: 'assumed', ev: [] }
};
const HP_POP = { KR: .62, JP: .55, CN: .5, VN: .65, TW: .45, PH: .34, IN: .79, MX: .65, US_ASIAN: .25, US: .1, OTHER: .35 };
// Annual risk of TB infection. Korea: national surveys 5.3% (1965) to 0.5% (1995); earlier years held at 5.3%.
// Others: current incidence scaled by the Korean ARI-to-incidence ratio (1995), extended back at a country decline rate.
const ARI = {
  KR: { q: 'survey', ev: ['kr_ari'], fn: y => y < 1965 ? 5.3 : Math.max(0.03, 5.3 * Math.exp(-0.0787 * (y - 1965))) },
  CN: { q: 'estimate', k: 0.05 }, TW: { q: 'estimate', k: 0.05 }, JP: { q: 'estimate', k: 0.06 }, VN: { q: 'estimate', k: 0.03 },
  PH: { q: 'estimate', k: 0.02 }, IN: { q: 'estimate', k: 0.03 }, MX: { q: 'estimate', k: 0.03 }
};
const REACHB = { risk10: [0, 0.1, 0.1, 0.2, 0.3, 0.5, 0.7, 1.2, 2.0, 3.2, 5.2, 8.4, 13.4, 21.0, 32.0, 46.8, 64.4, 81.6], risk5: [0, 0, 0, 0.1, 0.1, 0.2, 0.3, 0.5, 0.8, 1.2, 2.0, 3.3, 5.3, 8.5, 13.6, 21.3, 32.4, 47.4] };

function band(tbl, by) {
  if (tbl.points) {
    const pts = tbl.points;
    if (by <= pts[0][0]) return pts[0][1];
    for (let i = 1; i < pts.length; i++) if (by <= pts[i][0]) { const [x0, y0] = pts[i - 1], [x1, y1] = pts[i]; return y0 + (y1 - y0) * (by - x0) / (x1 - x0); }
    return pts[pts.length - 1][1];
  }
  const b = tbl.bands.find(z => by <= z[0]) || tbl.bands[tbl.bands.length - 1];
  return b[1];
}
function bandKey(tbl, by) {
  if (tbl.points) { const d = Math.floor(by / 10) * 10; return `${d}s`; }
  const i = tbl.bands.findIndex(z => by <= z[0]);
  const lo = i <= 0 ? null : tbl.bands[i - 1][0] + 1, hi = tbl.bands[i < 0 ? tbl.bands.length - 1 : i][0];
  return (lo ? lo : '') + '-' + (hi === 9999 ? '' : hi);
}
const odds = p => p / (1 - p), unodds = o => o / (1 + o);
const fctr = (tag, ko, en, val, q, ev) => ({ tag, ko, en, val, q, ev: ev || [] });

function ariOf(code, y, C) {
  const a = ARI[code];
  if (!a) return 0.01;
  if (a.fn) return a.fn(y);
  const now = (C.tb.rate || 10) / 300;
  return Math.min(5, Math.max(0.01, now * Math.exp(a.k * ((C.tb.year || 2024) - y))));
}
function ageGC(age) { return age < 40 ? 0.1 : age < 45 ? 0.25 : age < 50 ? 0.4 : age < 60 ? 0.6 : age < 70 ? 1.0 : 1.5; }

function computeRisk(x, calib) {
  const p = x.p, a = x.a, code = x.C.code, C = x.C, by = p.birthYear;
  const out = {};
  if (!by || !p.country) return out;
  const cal = calib || {};
  // ---------- hepatitis B (chronic infection) ----------
  {
    const tbl = HBV_COHORT[code] || HBV_COHORT.OTHER;
    const key = bandKey(tbl, by);
    let p0 = band(tbl, by) / 100;
    const ck = `hbv|${code}|${key}`;
    const calibrated = cal[ck] != null;
    if (calibrated) p0 = cal[ck];
    const f = [fctr('birth', `${C.name.ko} ${key.replace('-', '~')}년생 보유율`, `${C.name.en}, born ${key}: HBsAg prevalence`, (p0 * 100).toFixed(1) + '%', calibrated ? 'survey' : tbl.q, tbl.ev)];
    if (calibrated) f[0].calibrated = true;
    let pr = p0;
    if (!x.childhoodAbroad && !C.usBorn) { pr *= 0.7; f.push(fctr('cohort', '어린 시절 미국으로 이주', 'Moved to US in early childhood', '×0.7', 'assumed')); }
    const preVax = tbl.bands ? by <= tbl.bands[0][0] : true;
    if (a.fhHbvWho === 'mother') { const m = preVax ? 0.23 : 0.05; if (m > pr) { pr = m; f.push(fctr('family', preVax ? '어머니 보균, 예방접종 이전 출생: 출생 시 감염 약 42%, 만성화 약 55%' : '어머니 보균, 예방접종 이후 출생', preVax ? 'Mother carrier, born pre-vaccine: ~42% perinatal infection, ~55% chronicity' : 'Mother carrier, born after vaccine program', (m * 100).toFixed(0) + '%', 'meta', ['perinatal_hbv'])); } }
    if (a.fhHbvWho === 'sibling') { pr = unodds(odds(pr) * 4); f.push(fctr('family', '형제자매 보균 (가족 내 전파)', 'Sibling carrier (household clustering)', 'odds ×4', 'assumed')); }
    if (x.fh.has('liver')) { pr = unodds(odds(pr) * 2); f.push(fctr('family', '가족 간암 (B형간염 가족 군집)', 'Family liver cancer (HBV clustering)', 'odds ×2', 'assumed')); }
    let known = null;
    if (x.hbv.state === 'chronic') known = 1; else if (['immune', 'susceptible', 'hbsag_neg'].includes(x.hbv.state)) known = 0;
    const us = (HBV_COHORT.US.bands[0][1]) / 100;
    out.hbv = { p: known != null ? known : pr, prior: pr, known: known != null, factors: f, vsUS: pr / us, key: ck, q: tbl.q };
  }
  // ---------- H. pylori (active infection now) ----------
  {
    const tbl = HP_COHORT[code] || HP_COHORT.OTHER;
    const key = bandKey(tbl, by);
    let p0 = band(tbl, by) / 100;
    const ck = `hp|${code}|${key}`;
    const calibrated = cal[ck] != null;
    if (calibrated) p0 = cal[ck];
    const f = [fctr('birth', `${C.name.ko} ${by}년생 감염률`, `${C.name.en}, born ${by}: ever infected`, (p0 * 100).toFixed(0) + '%', calibrated ? 'survey' : tbl.q, tbl.ev)];
    let pr = p0;
    if (!x.childhoodAbroad && !C.usBorn) { pr *= 0.5; f.push(fctr('cohort', '5세 전 미국 이주 (감염은 주로 어린 시절)', 'Moved to US before age 5 (infection is acquired in early childhood)', '×0.5', 'assumed', ['wang_jp_hp_2017'])); }
    const r = x.rec && x.rec.hp;
    if (r) {
      if (r.result === 'pos') { const lr = 0.837 / (1 - 0.733); pr = unodds(odds(pr) * lr); f.push(fctr('record', '결과지 헬리코박터 혈청 양성 (민감도 84%, 특이도 73%)', 'Home serology positive (sensitivity 84%, specificity 73%)', 'LR ' + lr.toFixed(1), 'meta', ['hp_dx'])); }
      else { const lr = (1 - 0.837) / 0.733; pr = unodds(odds(pr) * lr); f.push(fctr('record', '결과지 헬리코박터 혈청 음성', 'Home serology negative', 'LR ' + lr.toFixed(2), 'meta', ['hp_dx'])); }
    }
    const h = a.hp;
    let eradicated = 0;
    if (h === 'pos_untreated') { pr = Math.max(pr, 0.95); f.push(fctr('answer', '양성 진단 후 치료 안 함', 'Positive, never treated', '95%', 'assumed')); }
    else if (h === 'pos_treated_unconfirmed') { eradicated = Math.max(pr, 0.9) * 0.75; pr = Math.max(pr, 0.9) * 0.25; f.push(fctr('answer', '치료했지만 확인 검사 안 함 (1차 치료 실패 약 25%)', 'Treated without test of cure (about 25% first-line failure)', '×0.25', 'assumed', ['acg_hp_2024'])); }
    else if (h === 'pos_treated_confirmed') { eradicated = 0.95; pr = 0.03; f.push(fctr('answer', '제균 확인됨', 'Eradication confirmed', '3%', 'assumed')); }
    else if (h === 'neg') { pr = unodds(odds(pr) * 0.15); f.push(fctr('answer', '이전 검사 음성', 'Prior test negative', 'LR 0.15', 'assumed')); }
    const known = h === 'pos_treated_confirmed' || h === 'neg';
    out.hp = { p: pr, ever: Math.max(pr, p0), eradicated, prior: p0, factors: f, known, key: ck, q: tbl.q };
  }
  // ---------- non-cardia gastric cancer (annual per 100k) ----------
  {
    const g = GC_BASE[code] || GC_BASE.OTHER;
    const base = (x.sex === 'M' ? g.m : g.f);
    const af = ageGC(x.age);
    const RR = 5.9, ERAD = 0.53;
    const popHp = HP_POP[code] || 0.35;
    const hp = out.hp;
    const indiv = hp.p * RR + hp.eradicated * RR * ERAD + Math.max(0, 1 - hp.p - hp.eradicated);
    const hpF = indiv / (popHp * RR + (1 - popHp));
    const fhN = x.a.fhGastricDetail === '2plus' ? 2 : (x.fh.has('gastric') ? 1 : 0);
    const fhF = fhN === 2 ? 2.81 : fhN === 1 ? 2.35 : 1;
    const smF = x.smoke === 'current' ? 1.53 : x.smoke === 'former' ? 1.30 : 1;
    let rate = base * af * hpF * fhF * smF;
    const f = [
      fctr('birth', `${C.name.ko} 출생 ${x.sex === 'M' ? '남성' : '여성'} 50세 이상 기준`, `${C.name.en}-born ${x.sex === 'M' ? 'men' : 'women'} 50+ baseline`, base + '/100k', g.q, g.ev),
      fctr('age', `${x.ageY}세 나이 보정`, `Age ${x.ageY} adjustment`, '×' + af, 'assumed'),
      fctr('cohort', `헬리코박터 상태 반영 (현재 감염 ${Math.round(hp.p * 100)}%)`, `H. pylori status (active ${Math.round(hp.p * 100)}%)`, '×' + hpF.toFixed(2), 'meta', ['hcc_hp_2001', 'lee_erad_meta'])
    ];
    if (fhN) f.push(fctr('family', fhN === 2 ? '1촌 위암 2명 이상' : '1촌 위암 1명', fhN === 2 ? 'Two or more first-degree relatives' : 'One first-degree relative', '×' + fhF, 'meta', [fhN === 2 ? 'fh_gc_2024' : 'fh_gc_2017']));
    if (smF > 1) f.push(fctr('answer', x.smoke === 'current' ? '현재 흡연' : '과거 흡연', x.smoke === 'current' ? 'Current smoker' : 'Former smoker', '×' + smF, 'meta', ['rota_smoke_2024']));
    let mode = 'factor', lesionRate = null, lesionTxt = null, range = null;
    const egd = x.rec && x.rec.egd;
    const finding = egd ? (egd.findings.includes('gastric_neoplasia') ? 'neoplasia' : egd.findings.includes('gim') ? 'gim' : egd.findings.includes('atrophic') ? 'atrophic' : 'none') : (a.egdFinding || null);
    if (finding === 'gim') { lesionRate = 124 * fhF; lesionTxt = fctr('record', '장상피화생 (단계 미확인): 연 10만 명당 124명', 'Intestinal metaplasia, unstaged: 124 per 100k per year', '124/100k', 'meta', ['aga_gim_tr']); range = [Math.round(124 * fhF), Math.round(1120)]; }
    else if (finding === 'atrophic') { lesionRate = 124 / 2.655 * fhF; lesionTxt = fctr('record', '위축성 위염만 (장상피화생 없음): 장상피화생 위험의 1/2.7', 'Atrophic gastritis without metaplasia: 1/2.7 of the metaplasia rate', '47/100k', 'meta', ['song_ag_2017', 'aga_gim_tr']); }
    let popRate = null, popFactors = null;
    if (lesionRate != null && lesionRate > rate) {
      // a known lesion replaces the population estimate; keep the population route for comparison
      popRate = rate; popFactors = f.slice(); mode = 'lesion'; rate = lesionRate;
      f.length = 0; f.push(lesionTxt);
      if (fhN) f.push(fctr('family', fhN === 2 ? '1촌 위암 2명 이상' : '1촌 위암 1명', fhN === 2 ? 'Two or more first-degree relatives' : 'One first-degree relative', '×' + fhF, 'meta', [fhN === 2 ? 'fh_gc_2024' : 'fh_gc_2017']));
    }
    const us = (x.sex === 'M' ? GC_BASE.US.m : GC_BASE.US.f) * af;
    const ten = (1 - Math.exp(-rate / 1e5 * 10)) * 100;
    out.gc = { rate, ten, vsUS: rate / us, us, factors: f, mode, range, finding, q: g.q, popRate, popFactors };
  }
  // ---------- latent TB (exposure-years model) ----------
  if (!C.usBorn && C.code !== 'OTHER') {
    const end = Math.min(p.arrivalYear || x.asOf.getUTCFullYear(), x.asOf.getUTCFullYear());
    let H = 0; for (let y = by; y < end; y++) H += ariOf(code, y, C) / 100;
    const ck = `ltbi|${code}`;
    let scale = cal[ck] != null ? cal[ck] : 1;
    const pinf = 1 - Math.exp(-H * scale);
    const pr = 0.85 * pinf;
    const yrs = end - by;
    const A = ARI[code] || {};
    const f = [fctr('birth', `${C.name.ko}에서 산 ${yrs}년 (${by}~${end}) 동안의 연간 감염 위험을 누적`, `Annual infection risk summed over ${yrs} years lived in ${C.name.en} (${by} to ${end})`, 'H=' + H.toFixed(2), A.q || 'estimate', A.ev || ['who_tb']),
      fctr('assumed', '감염 후 혈액검사로 잡히는 비율 85% (한국 연령별 IGRA로 보정)', '85% of infections remain test-positive (fit to Korean IGRA by age)', '×0.85', 'assumed', ['kr_hcw_igra'])];
    if (scale !== 1) f.push(fctr('record', '브릿지 결과로 보정', 'Recalibrated with Bridge results', '×' + scale.toFixed(2), 'survey'));
    const known = ['neg', 'pos_treated', 'pos_untreated'].includes(a.tb);
    out.ltbi = { p: a.tb === 'pos_untreated' ? 1 : known ? (a.tb === 'neg' ? 0.02 : 0) : pr, prior: pr, years: yrs, H, factors: f, known, q: A.q || 'estimate' };
  }
  // ---------- HCC in chronic HBV (REACH-B) ----------
  if (out.hbv && x.hbv.state === 'chronic') {
    const ageY = x.ageY;
    const agePts = ageY < 35 ? 0 : ageY < 40 ? 1 : ageY < 45 ? 2 : ageY < 50 ? 3 : ageY < 55 ? 4 : ageY < 60 ? 5 : 6;
    const sexPts = x.sex === 'M' ? 2 : 0;
    const alt = x.rec && x.rec.labs.alt;
    const altPts = alt == null ? null : alt < 15 ? 0 : alt < 45 ? 1 : 2;
    // HBV DNA in copies/mL (1 IU is about 5.6 copies): under 300: 0, to 9,999: 3, to 99,999: 5, higher: 4
    const dnaIu = x.rec && x.rec.labs.hbvDna, cp = dnaIu != null ? dnaIu * 5.6 : null;
    const dnaPts = cp == null ? null : cp < 300 ? 0 : cp < 1e4 ? 3 : cp < 1e5 ? 5 : 4;
    const eag = x.rec && x.rec.labs.hbeag, eagPts = eag == null ? null : eag === 'pos' ? 2 : 0;
    const min = sexPts + agePts + (altPts == null ? 0 : altPts) + (eagPts == null ? 0 : eagPts) + (dnaPts == null ? 0 : dnaPts);
    const max = sexPts + agePts + (altPts == null ? 2 : altPts) + (eagPts == null ? 2 : eagPts) + (dnaPts == null ? 5 : dnaPts);
    const missing = [].concat(eagPts == null ? ['HBeAg'] : [], dnaPts == null ? ['HBV DNA'] : [], altPts == null ? ['ALT'] : []);
    out.hcc = { min, max, min10: REACHB.risk10[Math.min(17, min)], max10: REACHB.risk10[Math.min(17, max)], missing, outside: ageY > 65 || ageY < 30, annualMin: REACHB.risk10[Math.min(17, min)] / 10 };
  }
  return out;
}

/* --------------------------------------------------------------- record parsing */
// Input: lines from a Korean checkup report as OCR would return them: { label, date?, value }.
// Output: normalized findings with the source text kept for audit.
const RECORD_LEXICON = [
  { k: 'gim', re: /장상피\s*화생|장상피화생|intestinal metaplasia/i, en: 'Gastric intestinal metaplasia', icd: 'K31.A1' },
  { k: 'atrophic', re: /위축성\s*위염|atrophic gastritis/i, en: 'Chronic atrophic gastritis', icd: 'K29.40' },
  { k: 'gastric_neoplasia', re: /선종|이형성|dysplasia|adenoma|위암\s*의심/i, en: 'Gastric adenoma or dysplasia', icd: 'D13.1' },
  { k: 'ulcer', re: /위궤양|gastric ulcer/i, en: 'Gastric ulcer', icd: 'K25.9' },
  { k: 'erosive', re: /미란성|erosive/i, en: 'Erosive gastritis', icd: 'K29.70' },
  { k: 'fatty', re: /지방간|fatty liver|steatosis/i, en: 'Hepatic steatosis', icd: 'K76.0' },
  { k: 'thy_nodule', re: /결절/, en: 'Thyroid nodule', icd: 'E04.1' },
  { k: 'dense', re: /치밀\s*유방|dense/i, en: 'Dense breast tissue', icd: 'R92.30' },
  { k: 'old_tb', re: /결핵\s*(흔적|반흔|후유)|섬유화|old tb|fibro/i, en: 'Fibrotic lesion consistent with prior TB', icd: 'R91.8' }
];
function parseRecord(raw) {
  if (!raw) return null;
  const rec = { source: raw.source, date: raw.date, type: raw.type, lines: [], labs: {}, meas: {} };
  const num = v => { const m = String(v).replace('−', '-').match(/-?\d+(\.\d+)?/); return m ? parseFloat(m[0]) : null; };
  const pos = v => /양성|positive|\+/.test(v) && !/음성/.test(v);
  for (const line of raw.lines) {
    const L = line.label, V = String(line.value), date = line.date || raw.date;
    const out = { label: L, value: V, date, found: [] };
    if (/키/.test(L)) rec.meas.height = num(V);
    else if (/몸무게|체중/.test(L)) rec.meas.weight = num(V);
    else if (/허리/.test(L)) rec.meas.waist = num(V);
    else if (/혈압/.test(L)) { const m = V.match(/(\d+)\s*\/\s*(\d+)/); if (m) { rec.meas.sbp = +m[1]; rec.meas.dbp = +m[2]; out.found.push({ k: 'bp', en: `BP ${m[1]}/${m[2]}` }); } }
    else if (/공복\s*혈당/.test(L)) { rec.labs.fpg = num(V); out.found.push({ k: 'fpg', en: `Fasting glucose ${rec.labs.fpg} mg/dL` }); }
    else if (/당화혈색소|HbA1c/i.test(L)) { rec.labs.a1c = num(V); out.found.push({ k: 'a1c', en: `HbA1c ${rec.labs.a1c}%` }); }
    else if (/총\s*콜레스테롤/.test(L)) rec.labs.tc = num(V);
    else if (/HDL/i.test(L)) rec.labs.hdl = num(V);
    else if (/LDL/i.test(L)) { rec.labs.ldl = num(V); out.found.push({ k: 'ldl', en: `LDL-C ${rec.labs.ldl} mg/dL` }); }
    else if (/중성지방/.test(L)) rec.labs.tg = num(V);
    else if (/AST|SGOT/i.test(L)) rec.labs.ast = num(V);
    else if (/ALT|SGPT/i.test(L)) rec.labs.alt = num(V);
    else if (/감마|GGT/i.test(L)) rec.labs.ggt = num(V);
    else if (/혈소판/.test(L)) rec.labs.plt = num(V);
    else if (/혈색소|헤모글로빈/.test(L)) rec.labs.hb = num(V);
    else if (/크레아티닌/.test(L)) rec.labs.cr = num(V);
    else if (/신사구체|eGFR/i.test(L)) rec.labs.egfr = num(V);
    else if (/요단백/.test(L)) { rec.labs.uprot = /\+|양성/.test(V) ? V : 'neg'; }
    else if (/B형.*항원|HBsAg/i.test(L)) { rec.hbsag = pos(V) ? 'pos' : 'neg'; out.found.push({ k: 'hbsag', en: `HBsAg ${rec.hbsag === 'pos' ? 'positive' : 'negative'}` }); }
    else if (/B형.*항체|anti-?HBs/i.test(L)) { const n = num(V); rec.antiHbs = (n != null ? (n >= 10 ? 'pos' : 'neg') : (pos(V) ? 'pos' : 'neg')); rec.antiHbsValue = n; out.found.push({ k: 'antihbs', en: `Anti-HBs ${n != null ? n + ' mIU/mL' : ''} (${rec.antiHbs === 'pos' ? 'immune' : 'not immune'})` }); }
    else if (/C형|HCV/i.test(L)) { rec.hcv = pos(V) ? 'pos' : 'neg'; out.found.push({ k: 'hcv', en: `Anti-HCV ${rec.hcv === 'pos' ? 'positive' : 'negative'}` }); }
    else if (/헬리코박터|H\.?\s*pylori/i.test(L)) {
      const method = /IgG|혈청|항체/.test(L + V) ? 'serology' : (/CLO|조직|요소/.test(L + V) ? 'direct' : 'serology');
      rec.hp = { result: pos(V) ? 'pos' : 'neg', method, date };
      out.found.push({ k: 'hp', en: `H. pylori ${method === 'serology' ? 'IgG serology' : 'test'} ${rec.hp.result === 'pos' ? 'positive' : 'negative'}` });
    }
    else if (/위내시경|위\s*내시경/.test(L)) {
      const f = [];
      for (const lx of RECORD_LEXICON) if (['gim', 'atrophic', 'gastric_neoplasia', 'ulcer', 'erosive'].includes(lx.k) && lx.re.test(V)) f.push(lx.k);
      const sites = []; if (/전정/.test(V)) sites.push('antrum'); if (/체부/.test(V)) sites.push('body');
      const biopsy = /조직검사\s*(미시행|시행하지|안\s*함|없음)/.test(V) ? false : (/조직검사|생검/.test(V) ? true : false);
      rec.egd = { date, findings: f, gimSites: sites, biopsy, normal: f.length === 0 && /정상|이상\s*없/.test(V), text: V };
      for (const k of f) { const lx = RECORD_LEXICON.find(x => x.k === k); out.found.push({ k, en: lx.en + (k === 'gim' && sites.length ? ` (${sites.join(', ')})` : ''), icd: k === 'gim' ? (sites.length > 1 ? 'K31.A15' : sites[0] === 'antrum' ? 'K31.A11' : sites[0] === 'body' ? 'K31.A12' : 'K31.A19') : lx.icd }); }
      if (!biopsy && f.includes('gim')) out.found.push({ k: 'nobx', en: 'No biopsy taken (not histologically staged)' });
    }
    else if (/대장내시경/.test(L)) {
      const ad = /선종/.test(V);
      const cnt = (V.match(/(\d+)\s*개/) || [])[1];
      const mm = (V.match(/(\d+(\.\d+)?)\s*mm/) || [])[1];
      const cm = (V.match(/(\d+(\.\d+)?)\s*cm/) || [])[1];
      const size = mm ? +mm : (cm ? +cm * 10 : null);
      const adv = /고도\s*이형성|융모|tubulovillous|villous|high.grade/i.test(V) || (size != null && size >= 10);
      rec.colo = { date, normal: /정상|이상\s*없/.test(V) && !ad, adenomas: ad ? (cnt ? +cnt : 1) : 0, sizeMm: size, advanced: adv, sessile: /톱니|sessile|serrated/i.test(V), text: V };
      out.found.push({ k: 'colo', en: ad ? `Colonoscopy: ${rec.colo.adenomas} tubular adenoma${rec.colo.adenomas > 1 ? 's' : ''}${size ? ' ' + size + ' mm' : ''} removed` : 'Colonoscopy normal' });
    }
    else if (/분변\s*잠혈|FIT/i.test(L)) { rec.fit = { date, result: pos(V) ? 'pos' : 'neg' }; out.found.push({ k: 'fit', en: `FIT ${rec.fit.result === 'pos' ? 'positive' : 'negative'}` }); }
    else if (/복부\s*초음파/.test(L)) { if (/지방간/.test(V)) { rec.fatty = { grade: /중증/.test(V) ? 'severe' : /중등도/.test(V) ? 'moderate' : 'mild', date }; out.found.push({ k: 'fatty', en: `Hepatic steatosis (${rec.fatty.grade})`, icd: 'K76.0' }); } }
    else if (/갑상선/.test(L)) {
      const sz = num((V.match(/(\d+(\.\d+)?)\s*cm/) || [])[0] || '');
      const kt = (V.match(/K-?TIRADS\s*(\d)/i) || [])[1];
      if (/결절/.test(V)) { rec.thyroid = { date, sizeCm: sz, ktirads: kt ? +kt : null }; out.found.push({ k: 'thy_nodule', en: `Thyroid nodule ${sz} cm${kt ? ', K-TIRADS ' + kt : ''}`, icd: 'E04.1' }); }
    }
    else if (/유방\s*촬영|유방촬영|맘모/.test(L)) {
      const br = (V.match(/BI-?RADS\s*(\d)/i) || [])[1];
      const dens = (V.match(/치밀유방\s*\(?([A-D])\)?/) || V.match(/density\s*([A-D])/i) || [])[1];
      rec.mammo = { date, birads: br != null ? +br : null, density: dens || null };
      out.found.push({ k: 'mammo', en: `Mammogram BI-RADS ${br}${dens ? ', density ' + dens : ''}` });
    }
    else if (/유방\s*초음파/.test(L)) { rec.breastUs = { date }; out.found.push({ k: 'breast_us', en: 'Breast ultrasound (does not replace mammography in US quality measures)' }); }
    else if (/골밀도/.test(L)) { const t = num((V.match(/T-?score\s*[−-]?\d+(\.\d+)?/i) || [])[0]?.replace(/T-?score\s*/i, '') || ''); rec.dxa = { date, t }; out.found.push({ k: 'dxa', en: `DXA T-score ${t}` }); }
    else if (/자궁경부/.test(L)) { const abn = /ASC|LSIL|HSIL|AGC|이상/.test(V); rec.pap = { date, result: abn ? 'abn' : 'neg', hpv: /HPV/.test(L + V) }; out.found.push({ k: 'pap', en: `Cervical cytology ${abn ? 'abnormal' : 'negative'}` }); }
    else if (/흉부\s*X|흉부\s*방사선|흉부엑스/.test(L)) { const old = RECORD_LEXICON.find(x => x.k === 'old_tb').re.test(V); rec.cxr = { date, oldTb: old }; out.found.push({ k: 'cxr', en: old ? 'Chest X-ray: fibrotic change consistent with prior TB' : 'Chest X-ray normal' }); }
    else if (/저선량/.test(L)) { rec.ldct = { date }; }
    rec.lines.push(out);
  }
  if (rec.meas.height && rec.meas.weight) rec.meas.bmi = round1(rec.meas.weight / ((rec.meas.height / 100) ** 2));
  return rec;
}

/* --------------------------------------------------------------- risk equations */
// Pooled Cohort Equations (white equations, used for Asian Americans per 2013 guidance).
function pce({ age, sex, tc, hdl, sbp, bpTreated, smoker, diabetes }) {
  if ([age, tc, hdl, sbp].some(v => v == null) || age < 40 || age > 79) return null;
  const la = Math.log(age), lt = Math.log(tc), lh = Math.log(hdl), ls = Math.log(sbp);
  let s, mean, s0;
  if (sex === 'F') {
    s = -29.799 * la + 4.884 * la * la + 13.540 * lt - 3.114 * la * lt - 13.578 * lh + 3.149 * la * lh
      + (bpTreated ? 2.019 * ls : 1.957 * ls) + (smoker ? 7.574 - 1.665 * la : 0) + (diabetes ? 0.661 : 0);
    mean = -29.18; s0 = 0.9665;
  } else {
    s = 12.344 * la + 11.853 * lt - 2.664 * la * lt - 7.990 * lh + 1.769 * la * lh
      + (bpTreated ? 1.797 * ls : 1.764 * ls) + (smoker ? 7.837 - 1.795 * la : 0) + (diabetes ? 0.658 : 0);
    mean = 61.18; s0 = 0.9144;
  }
  return 1 - Math.pow(s0, Math.exp(s - mean));
}
function fib4(age, ast, alt, plt) {
  if ([age, ast, alt, plt].some(v => v == null) || alt <= 0 || plt <= 0) return null;
  return (age * ast) / (plt * Math.sqrt(alt));
}

/* --------------------------------------------------------------- questionnaire */
// Each question: when(p) decides if it applies to this person; done(p) if already known (from answers or record).
const FH_OPTIONS = [
  { v: 'gastric', ko: '위암', en: 'Stomach cancer' },
  { v: 'liver', ko: '간암', en: 'Liver cancer' },
  { v: 'hbv', ko: 'B형간염 보균', en: 'Hepatitis B carrier' },
  { v: 'crc', ko: '대장암', en: 'Colorectal cancer' },
  { v: 'breast', ko: '유방암이나 난소암', en: 'Breast or ovarian cancer' },
  { v: 'lung', ko: '폐암', en: 'Lung cancer' },
  { v: 'npc', ko: '비인두암 (코 뒤쪽 암)', en: 'Nasopharyngeal cancer', only: ['CN', 'VN', 'TW'] },
  { v: 'panc', ko: '췌장암', en: 'Pancreatic cancer' },
  { v: 'dm', ko: '당뇨병', en: 'Diabetes' },
  { v: 'cvd', ko: '이른 나이 심장병, 뇌졸중 (남 55세, 여 65세 전)', en: 'Early heart disease or stroke' },
  { v: 'none', ko: '해당 없음', en: 'None of these' }
];

function ageOf(p, asOf) {
  if (!p.birthYear) return null;
  const bm = p.birthMonth || 7;
  return (asOf.getUTCFullYear() - p.birthYear) + ((asOf.getUTCMonth() + 1) - bm) / 12;
}
function has(p, k) { return p.answers && p.answers[k] !== undefined; }
const qAge = p => p.birthYear ? ((p._y || 2026) - p.birthYear) : null;

const QUESTIONS = [
  { id: 'country', type: 'choice', section: 'basic',
    text: T('어느 나라에서 태어나셨어요?', 'Where were you born?'),
    why: () => T('같은 나이라도 태어난 나라에 따라 필요한 검사가 달라요. 출생국은 B형간염, 위암, 결핵 위험을 정하는 가장 큰 단서예요.', 'Birth country is the strongest single clue for hepatitis B, gastric cancer and TB risk.'),
    options: ['KR', 'CN', 'TW', 'JP', 'VN', 'PH', 'IN', 'MX', 'OTHER'].map(c => ({ v: c, ko: COUNTRIES[c].name.ko, en: COUNTRIES[c].name.en })),
    when: () => true, done: p => !!p.country, apply: (p, v) => { p.country = v; } },
  { id: 'birthYear', type: 'year', section: 'basic',
    text: T('몇 년도에 태어나셨어요?', 'What year were you born?'),
    why: p => {
      const c = COUNTRIES[p.country] || COUNTRIES.OTHER;
      const first = c.hbv.cohorts[0];
      return T(`태어난 해로 예방접종을 받았을 세대인지 알 수 있어요. ${c.name.ko}은 ${first[2].ko.replace('출생', '')}에 태어난 분들이 B형간염과 헬리코박터 감염률이 높아요.`, `Birth year tells us whether you grew up before vaccines and sanitation changes. In ${c.name.en}, people ${first[2].en} carry more hepatitis B and H. pylori.`);
    },
    min: 1930, max: 2007, when: () => true, done: p => !!p.birthYear, apply: (p, v) => { p.birthYear = +v; } },
  { id: 'sex', type: 'choice', section: 'basic',
    text: T('성별을 알려주세요.', 'What is your sex?'),
    why: () => T('간암 감시 시작 나이, 유방과 자궁경부 검사가 성별에 따라 달라요.', 'Liver surveillance age and breast and cervical screening depend on sex.'),
    options: [{ v: 'F', ko: '여성', en: 'Female' }, { v: 'M', ko: '남성', en: 'Male' }],
    when: () => true, done: p => !!p.sex, apply: (p, v) => { p.sex = v; } },
  { id: 'arrivalYear', type: 'year', section: 'basic',
    text: T('미국에는 몇 년도에 오셨어요?', 'What year did you move to the US?'),
    why: p => T('어린 시절을 어디서 보내셨는지에 따라 헬리코박터, B형간염, 결핵에 노출됐을 가능성이 달라져요.', 'Where you spent childhood changes exposure to H. pylori, hepatitis B and TB.'),
    min: 1950, max: 2026, when: p => p.country && p.country !== 'US', done: p => !!p.arrivalYear, apply: (p, v) => { p.arrivalYear = +v; } },
  { id: 'cnRegion', type: 'choice', section: 'basic',
    text: T('중국의 어느 지역 출신이세요?', 'Which part of China are you from?'),
    why: () => T('광둥, 광시 같은 남부 지역은 비인두암과 간흡충 위험이 높아요.', 'Southern provinces such as Guangdong and Guangxi have higher nasopharyngeal cancer and liver fluke risk.'),
    options: [{ v: 'south', ko: '광둥, 광시, 홍콩', en: 'Guangdong, Guangxi, Hong Kong' }, { v: 'southother', ko: '그 밖의 남부 (푸젠 등)', en: 'Other south (Fujian etc.)' }, { v: 'north', ko: '북부, 동북부', en: 'North or northeast' }, { v: 'unknown', ko: '잘 모르겠어요', en: 'Not sure' }],
    when: p => p.country === 'CN', done: p => has(p, 'cnRegion'), apply: (p, v) => { p.answers.cnRegion = v; } },
  { id: 'record', type: 'record', section: 'record',
    text: T('한국에서 받은 건강검진 결과지가 있으세요?', 'Do you have a checkup report from Korea?'),
    why: () => T('결과지가 있으면 질문이 절반으로 줄어요. 한국에서 이미 받은 검사는 다시 받지 않도록 미국 진료 기록에 남겨 드려요.', 'A report halves the questions and lets us record tests you already had so they are not repeated.'),
    options: [{ v: 'upload', ko: '결과지 올리기', en: 'Upload report' }, { v: 'none', ko: '없어요, 말로 답할게요', en: 'No, I will answer' }],
    when: p => p.country === 'KR', done: p => has(p, 'recordChoice'), apply: (p, v) => { p.answers.recordChoice = v; } },
  { id: 'fh', type: 'multi', section: 'family',
    text: T('부모님, 형제자매, 자녀 중에 아래 병을 앓으신 분이 있나요?', 'Has a parent, sibling or child had any of these?'),
    why: p => T(`${(COUNTRIES[p.country] || COUNTRIES.OTHER).name.ko}에서 흔한 병 위주로 여쭤봐요. 가족력은 검사 시작 나이를 앞당기는 가장 확실한 이유예요.`, `We ask about conditions common in ${(COUNTRIES[p.country] || COUNTRIES.OTHER).name.en}. Family history is the clearest reason to start earlier.`),
    options: p => FH_OPTIONS.filter(o => !o.only || o.only.includes(p.country)),
    when: p => !!p.country, done: p => has(p, 'fh'), apply: (p, v) => { p.answers.fh = v; } },
  { id: 'fhGastricDetail', type: 'choice', section: 'family',
    text: T('위암을 앓으신 가족은 몇 분이고, 몇 살 때 진단받으셨어요?', 'How many relatives had stomach cancer, and at what age?'),
    why: () => T('두 분 이상이거나 50세 전에 진단되었다면 유전 상담이 필요할 수 있어요.', 'Two or more relatives, or diagnosis before 50, can mean a hereditary pattern.'),
    options: [{ v: '1old', ko: '1명, 50세 이후', en: 'One, at 50 or older' }, { v: '1young', ko: '1명, 50세 전', en: 'One, before 50' }, { v: '2plus', ko: '2명 이상', en: 'Two or more' }],
    when: p => (p.answers.fh || []).includes('gastric'), done: p => has(p, 'fhGastricDetail'), apply: (p, v) => { p.answers.fhGastricDetail = v; } },
  { id: 'fhCrcDetail', type: 'choice', section: 'family',
    text: T('대장암을 앓으신 가족은 몇 살 때 진단받으셨어요?', 'At what age was your relative diagnosed with colorectal cancer?'),
    why: () => T('60세 전에 진단되었다면 대장내시경을 40세부터, 5년마다 받으셔야 해요.', 'Diagnosis before 60 moves colonoscopy to age 40, every 5 years.'),
    options: [{ v: 'lt50', ko: '50세 전', en: 'Before 50' }, { v: '50to59', ko: '50~59세', en: '50 to 59' }, { v: 'ge60', ko: '60세 이후', en: '60 or older' }, { v: '2plus', ko: '2명 이상', en: 'Two or more relatives' }],
    when: p => (p.answers.fh || []).includes('crc'), done: p => has(p, 'fhCrcDetail'), apply: (p, v) => { p.answers.fhCrcDetail = v; } },
  { id: 'fhHbvWho', type: 'choice', section: 'family',
    text: T('B형간염 보균자인 가족은 누구세요?', 'Which relative carries hepatitis B?'),
    why: () => T('어머니가 보균자면 태어날 때 옮았을 가능성이 높아서 검사가 더 급해요.', 'If your mother carries it, infection at birth is likely, so testing is more urgent.'),
    options: [{ v: 'mother', ko: '어머니', en: 'Mother' }, { v: 'sibling', ko: '형제자매', en: 'Sibling' }, { v: 'other', ko: '아버지나 자녀', en: 'Father or child' }],
    when: p => (p.answers.fh || []).includes('hbv'), done: p => has(p, 'fhHbvWho'), apply: (p, v) => { p.answers.fhHbvWho = v; } },
  { id: 'hbv', type: 'choice', section: 'liver',
    text: T('B형간염 검사 결과를 들으신 적 있으세요?', 'Have you been told your hepatitis B result?'),
    why: p => {
      const c = COUNTRIES[p.country] || COUNTRIES.OTHER;
      return c.hbv.prev != null ? T(`${c.name.ko} 출생자의 B형간염 유병률은 약 ${c.hbv.prev}%로 미국 평균보다 훨씬 높아요. 보균자라도 증상이 없는 경우가 대부분이에요.`, `Estimated HBV prevalence for people born in ${c.name.en} is about ${c.hbv.prev}%, far above the US. Most carriers feel fine.`) : T('B형간염은 증상이 없어 검사로만 알 수 있어요.', 'Hepatitis B is usually silent and found only by testing.');
    },
    options: [{ v: 'carrier', ko: '보균자라고 들었어요', en: 'I was told I carry it' }, { v: 'immune', ko: '항체가 있어요 (예방접종 완료)', en: 'I have antibodies (vaccinated)' }, { v: 'negative', ko: '음성인데 항체는 없어요', en: 'Negative, no antibodies' }, { v: 'unknown', ko: '잘 모르겠어요', en: 'Not sure' }],
    when: p => true, done: p => has(p, 'hbv') || (p.record && p.record.hbsag && (p.record.hbsag === 'pos' || p.record.antiHbs)), apply: (p, v) => { p.answers.hbv = v; } },
  { id: 'hbvCare', type: 'choice', section: 'liver',
    text: T('마지막으로 간 초음파나 간 수치 검사를 받으신 게 언제예요?', 'When was your last liver ultrasound or liver blood test?'),
    why: p => T('B형간염 보균자는 간암을 일찍 찾기 위해 6개월마다 간 초음파가 필요해요. 미국에서 진단받은 분의 상당수가 이 검사를 놓치고 있어요.', 'Carriers need a liver ultrasound every 6 months to catch cancer early; many miss it.'),
    options: [{ v: 'lt6', ko: '6개월 안', en: 'Within 6 months' }, { v: '6to12', ko: '6개월~1년 전', en: '6 to 12 months ago' }, { v: '1to3', ko: '1~3년 전', en: '1 to 3 years ago' }, { v: 'gt3', ko: '3년 넘었거나 받은 적 없어요', en: 'Over 3 years or never' }],
    when: p => p.answers.hbv === 'carrier' || (p.record && p.record.hbsag === 'pos'), done: p => has(p, 'hbvCare'), apply: (p, v) => { p.answers.hbvCare = v; } },
  { id: 'hbvInterval', type: 'choice', section: 'liver',
    text: T('간 초음파는 보통 얼마마다 받으세요?', 'How often do you get a liver ultrasound?'),
    why: () => T('1년에 한 번이면 미국 간학회 기준(6개월)보다 길어요.', 'Once a year is longer than the 6-month standard.'),
    options: [{ v: '6m', ko: '6개월마다', en: 'Every 6 months' }, { v: '12m', ko: '1년마다', en: 'Every year' }, { v: 'irregular', ko: '일정하지 않아요', en: 'Irregularly' }],
    when: p => (p.answers.hbv === 'carrier' || (p.record && p.record.hbsag === 'pos')) && ['lt6', '6to12'].includes(p.answers.hbvCare), done: p => has(p, 'hbvInterval'), apply: (p, v) => { p.answers.hbvInterval = v; } },
  { id: 'hp', type: 'choice', section: 'stomach',
    text: p => (p.record && p.record.hp && p.record.hp.result === 'pos') ? T('결과지에 헬리코박터 항체 양성이 있어요. 제균 치료를 받으셨어요?', 'Your report shows a positive H. pylori antibody. Were you treated?') : T('헬리코박터균 검사나 제균 치료를 받으신 적 있어요?', 'Have you been tested or treated for H. pylori?'),
    why: p => {
      const c = COUNTRIES[p.country] || COUNTRIES.OTHER;
      const base = (p.record && p.record.hp && p.record.hp.method === 'serology') ? '혈액 항체 검사는 지금 감염인지 예전 감염인지 구분하지 못해요. ' : '';
      return T(base + `헬리코박터는 위암의 가장 큰 원인이에요. ${c.hp.note.ko}`, (base ? 'Antibody tests cannot tell current from past infection. ' : '') + `H. pylori is the main cause of gastric cancer. ${c.hp.note.en}`);
    },
    options: p => (p.record && p.record.hp && p.record.hp.result === 'pos') ?
      [{ v: 'pos_untreated', ko: '치료받은 적 없어요', en: 'Never treated' }, { v: 'pos_treated_unconfirmed', ko: '약은 먹었는데 확인 검사는 안 했어요', en: 'Treated, no follow-up test' }, { v: 'pos_treated_confirmed', ko: '치료 후 없어진 걸 확인했어요', en: 'Treated and confirmed cured' }, { v: 'unknown', ko: '잘 모르겠어요', en: 'Not sure' }] :
      [{ v: 'never', ko: '받은 적 없어요', en: 'Never tested' }, { v: 'neg', ko: '검사했는데 음성이었어요', en: 'Tested negative' }, { v: 'pos_untreated', ko: '양성인데 치료는 안 했어요', en: 'Positive, not treated' }, { v: 'pos_treated_unconfirmed', ko: '치료했는데 확인 검사는 안 했어요', en: 'Treated, no follow-up test' }, { v: 'pos_treated_confirmed', ko: '치료 후 없어진 걸 확인했어요', en: 'Treated and confirmed cured' }, { v: 'unknown', ko: '잘 모르겠어요', en: 'Not sure' }],
    when: p => p.country && p.country !== 'OTHER', done: p => has(p, 'hp'), apply: (p, v) => { p.answers.hp = v; } },
  { id: 'egd', type: 'choice', section: 'stomach',
    text: T('위내시경을 마지막으로 받으신 게 언제예요?', 'When was your last upper endoscopy?'),
    why: p => {
      const c = COUNTRIES[p.country] || COUNTRIES.OTHER;
      return T(`${c.name.ko}의 위암 발생률은 미국보다 ${c.gastric.asr ? Math.round(c.gastric.asr / US_BASE.gastricAsr) + '배' : '높은 편'}예요. 미국은 위내시경 검진 제도가 없어서 직접 챙기셔야 해요.`, `Gastric cancer in ${c.name.en} is ${c.gastric.asr ? Math.round(c.gastric.asr / US_BASE.gastricAsr) + ' times' : 'more'} common than in the US, which has no routine gastric screening.`);
    },
    options: [{ v: 'lt2', ko: '2년 안', en: 'Within 2 years' }, { v: '2to5', ko: '2~5년 전', en: '2 to 5 years ago' }, { v: 'gt5', ko: '5년 넘었어요', en: 'Over 5 years ago' }, { v: 'never', ko: '받은 적 없어요', en: 'Never' }],
    when: p => { const c = COUNTRIES[p.country] || COUNTRIES.OTHER; return ['high', 'elevated', 'moderate'].includes(c.gastric.level) || (p.answers.fh || []).includes('gastric'); },
    done: p => has(p, 'egd') || !!(p.record && p.record.egd), apply: (p, v) => { p.answers.egd = v; } },
  { id: 'egdFinding', type: 'choice', section: 'stomach',
    text: T('그때 "장상피화생"이나 "위축성 위염"이라는 말을 들으셨어요?', 'Were you told you had "intestinal metaplasia" or "atrophic gastritis"?'),
    why: () => T('이 소견이 있으면 위암 위험이 높아서 3년마다 추적 내시경이 필요할 수 있어요.', 'These findings raise gastric cancer risk and can call for surveillance every 3 years.'),
    options: [{ v: 'gim', ko: '장상피화생', en: 'Intestinal metaplasia' }, { v: 'atrophic', ko: '위축성 위염만', en: 'Atrophic gastritis only' }, { v: 'normal', ko: '정상이라고 들었어요', en: 'Normal' }, { v: 'unknown', ko: '기억이 안 나요', en: 'Do not remember' }],
    when: p => ['lt2', '2to5', 'gt5'].includes(p.answers.egd), done: p => has(p, 'egdFinding'), apply: (p, v) => { p.answers.egdFinding = v; } },
  { id: 'colo', type: 'choice', section: 'colon',
    text: T('대장내시경을 마지막으로 받으신 게 언제예요?', 'When was your last colonoscopy?'),
    why: () => T('한국에서 받은 대장내시경도 날짜와 결과를 미국 기록에 남기면 다시 받지 않아도 돼요.', 'A colonoscopy done in Korea counts in the US once its date and result are recorded.'),
    options: [{ v: 'lt5', ko: '5년 안', en: 'Within 5 years' }, { v: '5to10', ko: '5~10년 전', en: '5 to 10 years ago' }, { v: 'gt10', ko: '10년 넘었거나 받은 적 없어요', en: 'Over 10 years or never' }],
    when: p => { return p.birthYear && qAge(p) >= 40; }, done: p => has(p, 'colo') || !!(p.record && p.record.colo), apply: (p, v) => { p.answers.colo = v; } },
  { id: 'coloPolyp', type: 'choice', section: 'colon',
    text: T('그때 용종을 떼셨어요?', 'Were any polyps removed?'),
    why: () => T('용종의 종류와 개수에 따라 다음 검사 시기가 3년에서 10년까지 달라져요.', 'Polyp type and number set the next exam anywhere from 3 to 10 years.'),
    options: [{ v: 'none', ko: '용종 없었어요', en: 'No polyps' }, { v: 'small', ko: '작은 용종 1~2개', en: '1 to 2 small polyps' }, { v: 'many', ko: '3개 이상이거나 큰 용종', en: '3 or more, or large' }, { v: 'unknown', ko: '잘 모르겠어요', en: 'Not sure' }],
    when: p => ['lt5', '5to10'].includes(p.answers.colo), done: p => has(p, 'coloPolyp'), apply: (p, v) => { p.answers.coloPolyp = v; } },
  { id: 'smoke', type: 'choice', section: 'lifestyle',
    text: T('담배를 피우세요?', 'Do you smoke?'),
    why: () => T('흡연량에 따라 폐 CT 검사 대상이 되고, 결핵과 위암 위험도 달라져요.', 'Smoking history decides lung CT eligibility and also raises TB and gastric cancer risk.'),
    options: [{ v: 'never', ko: '피운 적 없어요', en: 'Never' }, { v: 'former', ko: '끊었어요', en: 'I quit' }, { v: 'current', ko: '지금 피워요', en: 'I smoke now' }],
    when: () => true, done: p => has(p, 'smoke'), apply: (p, v) => { p.answers.smoke = v; } },
  { id: 'packYears', type: 'choice', section: 'lifestyle',
    text: T('하루 한 갑으로 치면 몇 년쯤 피우셨어요?', 'Counting a pack a day, about how many years did you smoke?'),
    why: () => T('20갑년(하루 한 갑씩 20년) 이상이면 매년 저선량 폐 CT 대상이에요.', 'Twenty pack-years or more qualifies for yearly low-dose lung CT.'),
    options: [{ v: 5, ko: '10년 미만', en: 'Under 10' }, { v: 15, ko: '10~19년', en: '10 to 19' }, { v: 25, ko: '20~29년', en: '20 to 29' }, { v: 35, ko: '30년 이상', en: '30 or more' }],
    when: p => ['former', 'current'].includes(p.answers.smoke), done: p => has(p, 'packYears'), apply: (p, v) => { p.answers.packYears = +v; } },
  { id: 'quitYear', type: 'year', section: 'lifestyle',
    text: T('몇 년도에 끊으셨어요?', 'What year did you quit?'),
    why: () => T('끊은 지 15년이 안 됐다면 폐 CT 대상이에요.', 'Quitting within the last 15 years still qualifies for lung CT.'),
    min: 1960, max: 2026, when: p => p.answers.smoke === 'former' && p.answers.packYears >= 20, done: p => has(p, 'quitYear'), apply: (p, v) => { p.answers.quitYear = +v; } },
  { id: 'symptoms', type: 'multi', section: 'safety',
    text: T('요즘 이런 증상이 있으세요?', 'Do you have any of these now?'),
    why: () => T('이런 증상이 있으면 검진이 아니라 바로 진료가 필요해요.', 'These need a doctor visit now, not routine screening.'),
    options: [{ v: 'dysphagia', ko: '음식 삼키기 힘들어요', en: 'Trouble swallowing' }, { v: 'weightloss', ko: '6개월 사이 살이 많이 빠졌어요', en: 'Unplanned weight loss' }, { v: 'gibleed', ko: '검은 변이나 피를 토했어요', en: 'Black stools or vomiting blood' }, { v: 'vomiting', ko: '구토가 계속돼요', en: 'Persistent vomiting' }, { v: 'jaundice', ko: '눈이나 피부가 노래졌어요', en: 'Yellow eyes or skin' }, { v: 'cough', ko: '3주 넘게 기침, 피 섞인 가래', en: 'Cough over 3 weeks or coughing blood' }, { v: 'none', ko: '없어요', en: 'None' }],
    when: () => true, done: p => has(p, 'symptoms'), apply: (p, v) => { p.answers.symptoms = v; } },
  { id: 'rawFish', type: 'choice', section: 'liver',
    text: p => T(`${(COUNTRIES[p.country] || COUNTRIES.OTHER).name.ko}에 사실 때 민물고기 회(붕어, 잉어, 향어 등)를 드신 적 있어요?`, `Did you eat raw freshwater fish while living in ${(COUNTRIES[p.country] || COUNTRIES.OTHER).name.en}?`),
    why: p => { const c = COUNTRIES[p.country]; return T(`${c.fluke.where.ko}에서는 민물고기 회로 간흡충에 감염되는 경우가 많았어요. 오래 두면 담관암 위험이 높아져요.`, `Liver flukes from raw freshwater fish were common in ${c.fluke.where.en} and raise bile duct cancer risk if untreated.`); },
    options: [{ v: 'often', ko: '자주 먹었어요', en: 'Often' }, { v: 'sometimes', ko: '가끔 먹었어요', en: 'Sometimes' }, { v: 'never', ko: '먹은 적 없어요', en: 'Never' }],
    when: p => !!(COUNTRIES[p.country] && COUNTRIES[p.country].fluke), done: p => has(p, 'rawFish'), apply: (p, v) => { p.answers.rawFish = v; } },
  { id: 'tb', type: 'choice', section: 'infection',
    text: p => (p.arrivalYear && p.arrivalYear >= 2019) ? T('영주권 신체검사 때 결핵 혈액검사(IGRA) 결과는 어땠어요?', 'What was your TB blood test (IGRA) result at the immigration exam?') : T('결핵 혈액검사(IGRA)를 받으신 적 있어요?', 'Have you had a TB blood test (IGRA)?'),
    why: p => { const c = COUNTRIES[p.country] || COUNTRIES.OTHER; return T(`${c.name.ko}의 결핵 발생률은 10만 명당 약 ${c.tb.rate}명으로 미국(2.9명)보다 높아요. 몸속에 잠든 결핵은 나이 들거나 당뇨가 생기면 깨어날 수 있어요.`, `TB incidence in ${c.name.en} is about ${c.tb.rate} per 100k vs 2.9 in the US. Dormant TB can wake up with age or diabetes.`); },
    options: [{ v: 'neg', ko: '음성이었어요', en: 'Negative' }, { v: 'pos_treated', ko: '양성이라 약을 먹었어요', en: 'Positive, treated' }, { v: 'pos_untreated', ko: '양성인데 치료는 안 했어요', en: 'Positive, not treated' }, { v: 'unknown', ko: '받은 적 없거나 모르겠어요', en: 'Never or not sure' }],
    when: p => p.country && p.country !== 'OTHER', done: p => has(p, 'tb'), apply: (p, v) => { p.answers.tb = v; } },
  { id: 'bmi', type: 'hw', section: 'metabolic',
    text: T('키와 몸무게를 알려주세요.', 'What are your height and weight?'),
    why: () => T('아시아계는 BMI 23부터 당뇨 위험이 커서, 미국 일반 기준(25)보다 일찍 검사해요.', 'Asian Americans are tested for diabetes from BMI 23, earlier than the usual 25.'),
    when: () => true, done: p => has(p, 'height') || !!(p.record && p.record.meas && p.record.meas.bmi), apply: (p, v) => { p.answers.height = +v.height; p.answers.weight = +v.weight; } },
  { id: 'dm', type: 'choice', section: 'metabolic',
    text: T('당뇨나 당뇨 전단계라는 말을 들으신 적 있어요?', 'Have you been told you have diabetes or prediabetes?'),
    why: () => T('이미 진단받으셨다면 관리 프로그램을, 아니라면 혈당 검사를 안내해요.', 'This decides between a management program and a screening test.'),
    options: [{ v: 'dm', ko: '당뇨예요', en: 'Diabetes' }, { v: 'pre', ko: '당뇨 전단계예요', en: 'Prediabetes' }, { v: 'no', ko: '아니요', en: 'No' }, { v: 'unknown', ko: '잘 모르겠어요', en: 'Not sure' }],
    when: () => true, done: p => has(p, 'dm') || !!(p.record && (p.record.labs.a1c != null || p.record.labs.fpg != null)), apply: (p, v) => { p.answers.dm = v; } },
  { id: 'mammo', type: 'choice', section: 'women',
    text: T('유방촬영(맘모그램)을 마지막으로 받으신 게 언제예요?', 'When was your last mammogram?'),
    why: () => T('미국은 40~74세 여성에게 2년마다 유방촬영을 권해요. 초음파만 받으셨다면 촬영이 따로 필요해요.', 'The US recommends a mammogram every 2 years from 40 to 74; ultrasound alone does not count.'),
    options: [{ v: 'lt2', ko: '2년 안', en: 'Within 2 years' }, { v: 'gt2', ko: '2년 넘었어요', en: 'Over 2 years ago' }, { v: 'never', ko: '받은 적 없어요', en: 'Never' }],
    when: p => p.sex === 'F' && p.birthYear && qAge(p) >= 40 && qAge(p) <= 79, done: p => has(p, 'mammo') || !!(p.record && p.record.mammo), apply: (p, v) => { p.answers.mammo = v; } },
  { id: 'cervix', type: 'choice', section: 'women',
    text: p => qAge(p) > 65 ? T('지난 10년 동안 자궁경부암 검사를 정기적으로 받으셨어요?', 'Did you have regular cervical screening over the past 10 years?') : T('자궁경부암 검사를 마지막으로 받으신 게 언제예요?', 'When was your last cervical screening?'),
    why: p => qAge(p) > 65 ? T('65세가 넘고 그동안 정상이었다면 미국 기준으로는 더 받지 않으셔도 돼요.', 'After 65 with normal past screening, US guidance says you can stop.') : T('30~65세는 HPV 검사로 5년마다 받으면 되고, 집에서 직접 채취하는 방법도 있어요.', 'From 30 to 65, an HPV test every 5 years is enough, and self-collection is allowed.'),
    options: p => qAge(p) > 65 ? [{ v: 'adequate', ko: '네, 정상이었어요', en: 'Yes, normal' }, { v: 'inadequate', ko: '아니요, 띄엄띄엄 받았어요', en: 'No, irregular' }, { v: 'hyst', ko: '자궁 수술(적출)을 받았어요', en: 'I had a hysterectomy' }] : [{ v: 'lt3', ko: '3년 안', en: 'Within 3 years' }, { v: '3to5', ko: '3~5년 전', en: '3 to 5 years ago' }, { v: 'gt5', ko: '5년 넘었거나 받은 적 없어요', en: 'Over 5 years or never' }, { v: 'hyst', ko: '자궁 수술(적출)을 받았어요', en: 'I had a hysterectomy' }],
    when: p => p.sex === 'F' && p.birthYear && qAge(p) >= 21, done: p => has(p, 'cervix') || !!(p.record && p.record.pap && qAge(p) <= 65), apply: (p, v) => { p.answers.cervix = v; } }
];
// a question answered by plan data (claims, pharmacy, lab feed) counts as done
QUESTIONS.forEach(q => { const d0 = q.done; q.done = p => d0(p) || !!(p.planDone && p.planDone[q.id]); });


function nextQuestion(p, asOf) {
  p.answers = p.answers || {};
  p._y = asOf ? D(asOf).getUTCFullYear() : (p._y || 2026);
  for (const q of QUESTIONS) {
    if (q.when(p) && !q.done(p)) return q;
  }
  return null;
}
function remainingCount(p, asOf) {
  p.answers = p.answers || {};
  p._y = asOf ? D(asOf).getUTCFullYear() : (p._y || 2026);
  let n = 0;
  for (const q of QUESTIONS) if (q.when(p) && !q.done(p)) n++;
  return n;
}
function resolveQ(q, p, lang) {
  const pick = v => (typeof v === 'function' ? v(p) : v);
  const text = pick(q.text), why = q.why ? q.why(p) : null;
  const opts = pick(q.options) || [];
  return { id: q.id, type: q.type, section: q.section, text: text[lang], why: why ? why[lang] : '', options: opts.map(o => ({ v: o.v, label: o[lang] })), min: q.min, max: q.max };
}

/* --------------------------------------------------------------- context */
function buildContext(profile, opts) {
  const asOf = D((opts && opts.asOf) || '2026-11-23');
  const P = paramValues(opts && opts.params);
  const p = profile;
  const a = p.answers || {};
  const C = COUNTRIES[p.country] || COUNTRIES.OTHER;
  let rec = p.record || null;
  if (p.usLabs) {
    const U = p.usLabs, labs = {};
    ['a1c', 'tc', 'hdl', 'ldl', 'alt', 'ast', 'plt', 'hbvDna', 'hbeag'].forEach(k => { if (U[k] != null) labs[k] = U[k]; });
    if (!rec) rec = { origin: 'us', source: U.lab + ' lab feed', date: U.date, type: 'lab feed', lines: [], labs, meas: {} };
    else { rec = Object.assign({}, rec, { labs: Object.assign({}, labs, rec.labs) }); }
  }
  const age = ageOf(p, asOf);
  const ageY = Math.floor(age);
  const fh = new Set(a.fh || []);
  fh.delete('none');
  const height = (rec && rec.meas.height) || a.height || null;
  const weight = (rec && rec.meas.weight) || a.weight || null;
  const bmi = (rec && rec.meas.bmi) || (height && weight ? round1(weight / ((height / 100) ** 2)) : (p.claims && p.claims.bmi) || null);
  const arrivalAge = p.arrivalYear ? p.arrivalYear - p.birthYear : null;
  const childhoodAbroad = C.usBorn ? false : (arrivalAge == null ? true : arrivalAge >= 5);
  const smoke = a.smoke || (p.claims && p.claims.smoke) || 'unknown';
  const packYears = a.packYears || (p.claims && p.claims.packYears) || 0;
  const quitYears = smoke === 'former' && a.quitYear ? asOf.getUTCFullYear() - a.quitYear : (smoke === 'current' ? 0 : null);

  // HBV state
  let hbv = { state: 'unknown', source: 'none' };
  if (rec && rec.hbsag === 'pos') hbv = { state: 'chronic', source: 'record' };
  else if (a.hbv === 'carrier') hbv = { state: 'chronic', source: 'answer' };
  else if (rec && rec.hbsag === 'neg' && rec.antiHbs === 'pos') hbv = { state: 'immune', source: 'record' };
  else if (rec && rec.hbsag === 'neg' && rec.antiHbs === 'neg') hbv = { state: 'susceptible', source: 'record' };
  else if (a.hbv === 'immune') hbv = { state: 'immune', source: 'answer' };
  else if (a.hbv === 'negative') hbv = { state: 'susceptible', source: 'answer' };
  else if (rec && rec.hbsag === 'neg') hbv = { state: 'hbsag_neg', source: 'record' };
  if (p.claims && p.claims.hbvDx && hbv.state === 'unknown') hbv = { state: 'chronic', source: 'claims' };
  const careMap = { lt6: 3, '6to12': 9, '1to3': 24, gt3: 48 };
  hbv.lastCareMonths = a.hbvCare ? careMap[a.hbvCare] : (p.claims && p.claims.lastLiverTestMonths != null ? p.claims.lastLiverTestMonths : null);
  hbv.interval = a.hbvInterval || null;

  // HBV cohort for birth country
  let cohort = C.hbv.cohorts.find(c => p.birthYear <= c[0]) || C.hbv.cohorts[C.hbv.cohorts.length - 1];
  if (!childhoodAbroad && cohort[1] === 'high') cohort = [cohort[0], 'mid', T(cohort[2].ko + ', 다만 어린 나이에 미국으로 이주', cohort[2].en + ', but moved to the US in early childhood')];

  // H. pylori cohort
  let hpLevel = C.hp.level;
  if (hpLevel === 'cohort') hpLevel = p.birthYear <= 1960 ? 'high' : (p.birthYear <= 1980 ? 'mid' : 'low');
  if (!childhoodAbroad && hpLevel === 'high') hpLevel = 'mid';

  const plan = p.plan || 'MA';
  const x = { p, a, C, rec, asOf, P, age, ageY, sex: p.sex, fh, bmi, height, weight, arrivalAge, childhoodAbroad, smoke, packYears, quitYears, hbv, cohort, hpLevel, plan, items: [], trace: [] };
  x.risk = computeRisk(x, opts && opts.calib);
  return x;
}

/* --------------------------------------------------------------- item helpers */
const TIER_RANK = { urgent: 0, now: 1, next: 2, routine: 3, info: 4, done: 5 };
const TIER_BASE = { urgent: 1000, now: 600, next: 320, routine: 120, info: 30, done: 0 };
const COVER = {
  prev0: { ma: T('메디케어 예방 서비스, 본인부담 없음', 'Medicare preventive, $0'), emp: T('ACA 예방 서비스, 본인부담 없음', 'ACA preventive, $0') },
  hbvScreen: { ma: T('출생국 유병률 2% 이상이면 메디케어 본인부담 없음', 'Medicare $0 when birth-country prevalence is 2%+'), emp: T('ACA 예방 서비스, 본인부담 없음', 'ACA preventive, $0') },
  lab: { ma: T('검사실 검사로 보장 (소액 본인부담 가능)', 'Covered lab test; small cost-share possible'), emp: T('보장되나 공제액이 적용될 수 있음', 'Covered; deductible may apply') },
  ltbi: { ma: T('필요성이 기록되면 검사 보장 (본인부담 가능)', 'Covered when medically necessary; cost-share possible'), emp: T('ACA 예방 서비스, 본인부담 없음', 'ACA preventive, $0') },
  diag: { ma: T('진단 검사로 보장, 플랜 본인부담 적용', 'Covered as diagnostic; plan cost-share applies'), emp: T('진단 검사, 공제액과 공동부담 적용', 'Diagnostic; deductible and coinsurance apply') },
  egd: { ma: T('위암 검진 목적만으로는 보장이 안 될 수 있음. 장상피화생, 가족력 같은 사유가 기록되면 진단 내시경으로 보장', 'Not covered as pure screening; covered as diagnostic with a documented indication (GIM, family history)'), emp: T('사유가 기록되면 진단 내시경, 공제액 적용', 'Diagnostic with documented indication; deductible applies') },
  colo: { ma: T('검진 대장내시경 본인부담 없음. 용종 제거 시 2026년 15% 공동부담', 'Screening $0; 15% coinsurance in 2026 if a polyp is removed'), emp: T('검진은 본인부담 없음', 'Screening $0') },
  coloFollow: { ma: T('대변검사 양성 후 대장내시경도 본인부담 없음', 'Follow-on colonoscopy after positive stool test is $0'), emp: T('대부분 플랜에서 본인부담 없음', 'Usually $0') },
  vax0: { ma: T('Part B 백신, 본인부담 없음 (2025 확대)', 'Part B vaccine, $0 (2025 expansion)'), emp: T('ACIP 권고 백신, 본인부담 없음', 'ACIP vaccine, $0') },
  vaxD: { ma: T('Part D 백신, 본인부담 없음', 'Part D vaccine, $0'), emp: T('ACIP 권고 백신, 본인부담 없음', 'ACIP vaccine, $0') },
  ldct: { ma: T('50~77세 기준 충족 시 본인부담 없음', '$0 at 50 to 77 when criteria met'), emp: T('50~80세 기준 충족 시 본인부담 없음', '$0 at 50 to 80 when criteria met') },
  mdpp: { ma: T('메디케어 당뇨 예방 프로그램, 무료', 'Medicare Diabetes Prevention Program, $0'), emp: T('플랜에 따라 무료 프로그램 제공', 'Many plans offer a free program') },
  rx: { ma: T('Part D 약값 적용', 'Part D drug cost-share'), emp: T('약제 공동부담 적용', 'Pharmacy cost-share') },
  notcov: { ma: T('미국 지침 밖이라 보통 보장 안 됨', 'Usually not covered; outside US guidelines'), emp: T('보통 보장 안 됨', 'Usually not covered') },
  none: { ma: T('비용 없음', 'No cost'), emp: T('비용 없음', 'No cost') },
  visit: { ma: T('일반 진료 본인부담', 'Office visit cost-share'), emp: T('일반 진료 본인부담', 'Office visit cost-share') }
};

function add(x, it) {
  const item = Object.assign({ tier: 'next', why: [], evidence: [], tests: [], icd: [], hedis: null, std: null, due: null, score: 0, source: 'answers', cov: 'visit', diff: null, rule: x._rule }, it);
  item.score = Math.round((TIER_BASE[item.tier] || 0) + (it.weight || 0));
  x.items.push(item);
  return item;
}
function why(tag, ko, en) { return { tag, ko, en }; }
function log(x, rule, fired, note) { x.trace.push({ rule, fired, note }); }
function fmtDate(dt, lang) {
  if (!dt) return '';
  const y = dt.getUTCFullYear(), m = dt.getUTCMonth() + 1;
  return lang === 'ko' ? `${y}년 ${m}월` : dt.toLocaleString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' });
}

/* --------------------------------------------------------------- rules */
const RULES = [];
function rule(id, meta, fn) { RULES.push(Object.assign({ id, fn }, meta)); }

rule('alarm', { domain: 'safety', name: T('경고 증상', 'Alarm symptoms'), evidence: ['acg_dyspepsia_2017', 'cdph_tb_ra'] }, x => {
  const s = new Set(x.a.symptoms || []);
  const gi = ['dysphagia', 'weightloss', 'gibleed', 'vomiting'].filter(k => s.has(k));
  const GIL = { dysphagia: 'trouble swallowing', weightloss: 'unintended weight loss', gibleed: 'melena or hematemesis', vomiting: 'persistent vomiting' };
  if (gi.length) {
    add(x, { id: 'gi_alarm', rule: 'alarm', domain: 'stomach', tier: 'urgent', weight: 300,
      title: T('위장 경고 증상: 이번 주 안에 진료', 'GI alarm features: see a doctor this week'),
      plain: T('삼킴 곤란, 체중 감소, 검은 변 같은 증상은 검진을 기다리지 말고 바로 진료를 받으셔야 해요. 위내시경이 필요할 수 있어요.', 'Swallowing trouble, weight loss or black stools need prompt evaluation, likely including upper endoscopy.'),
      why: [why('answer', '경고 증상이 있다고 답하셨어요', 'Member reported: ' + gi.map(k => GIL[k]).join(', '))],
      pcp: 'Urgent evaluation for alarm features (' + gi.map(k => GIL[k]).join(', ') + '); consider expedited EGD.', tests: [{ n: 'EGD', cpt: '43239' }], icd: ['R13.10', 'R63.4', 'K92.1'].slice(0, gi.length || 1), evidence: ['acg_dyspepsia_2017'], cov: 'diag', grade: 'guideline' });
  }
  if (s.has('jaundice')) add(x, { id: 'jaundice', rule: 'alarm', domain: 'liver', tier: 'urgent', weight: 300, title: T('황달: 바로 진료', 'Jaundice: same-week visit'), plain: T('눈이나 피부가 노래지면 간이나 담도 문제일 수 있어 바로 진료가 필요해요.', 'Yellowing of eyes or skin needs prompt liver evaluation.'), why: [why('answer', '황달 증상이 있다고 답하셨어요', 'Member reported jaundice')], pcp: 'Prompt evaluation for jaundice: hepatic panel, CBC, abdominal ultrasound.', tests: [{ n: 'Hepatic panel', cpt: '80076' }, { n: 'Abdominal US', cpt: '76700' }], icd: ['R17'], evidence: [], cov: 'diag', grade: 'guideline' });
  if (s.has('cough')) add(x, { id: 'tb_symptoms', rule: 'alarm', domain: 'infection', tier: 'urgent', weight: 280, title: T('3주 넘은 기침: 결핵 확인 진료', 'Cough over 3 weeks: evaluate for TB'), plain: T('기침이 3주 넘게 가거나 피가 섞이면 결핵일 수 있어요. 진료받을 때까지 마스크를 써 주세요.', 'A cough beyond 3 weeks or blood in sputum can be TB. Wear a mask until seen.'), why: [why('answer', '3주 넘은 기침이 있다고 답하셨어요', 'Member reported cough over 3 weeks'), why('birth', `${x.C.name.ko}은 결핵 발생률이 높은 나라예요`, `Born in ${x.C.name.en}, elevated TB incidence`)], pcp: 'Evaluate for active TB: chest X-ray, sputum AFB smear and NAAT x3.', tests: [{ n: 'Chest X-ray', cpt: '71046' }, { n: 'Sputum AFB/NAAT', cpt: '87116' }], icd: ['R05.3'], evidence: ['cdph_tb_ra'], cov: 'diag', grade: 'guideline' });
  log(x, 'alarm', gi.length > 0 || s.has('jaundice') || s.has('cough'), gi.length ? 'GI alarm' : 'no alarm symptoms');
});

rule('hbv', { domain: 'liver', name: T('B형간염', 'Hepatitis B'), evidence: ['cdc_hbv_2023', 'uspstf_hbv_2020', 'aasld_hbv_2018', 'acip_hepb_2022', 'kowdley_2012'] }, x => {
  const { C, hbv, P } = x;
  const prev = C.hbv.prev;
  const prevHigh = prev != null && prev >= P.hbvPrevThreshold;
  const fhMother = x.a.fhHbvWho === 'mother', fhSib = x.a.fhHbvWho === 'sibling';
  const fhLiver = x.fh.has('liver');
  const birthWhy = prev != null ? why('birth', `${C.name.ko} 출생자 B형간염 추정 유병률 ${prev}% (미국 기준 2% 이상이면 고위험)`, `Born in ${C.name.en}: estimated HBsAg prevalence ${prev}% (2%+ is high risk)`) : null;
  const cohortWhy = why('cohort', `${x.p.birthYear}년생: ${x.cohort[2].ko}`, `Born ${x.p.birthYear}: ${x.cohort[2].en}`);

  if (hbv.state === 'chronic') {
    const m = hbv.lastCareMonths;
    const inCare = m != null && m <= 12;
    const asianOld = C.asian && ((x.sex === 'M' && x.age > P.hccMaleAge) || (x.sex === 'F' && x.age > P.hccFemaleAge));
    const survMet = asianOld || fhLiver;
    const src = hbv.source === 'record' ? why('record', '검진 결과지에 B형간염 항원 양성', 'Home record: HBsAg positive') : hbv.source === 'claims' ? why('record', '보험 청구 기록에 B형간염 진단 코드', 'Claims: chronic HBV diagnosis code') : why('answer', 'B형간염 보균자라고 답하셨어요', 'Member reports chronic HBV');
    add(x, { id: 'hbv_relink', rule: 'hbv', domain: 'liver', tier: inCare ? 'routine' : 'now', weight: inCare ? 40 : 260,
      title: inCare ? T('B형간염 정기 진료 유지', 'Keep chronic hepatitis B care') : T('B형간염 정기 진료 다시 시작', 'Reconnect to hepatitis B care'),
      plain: T('바이러스 수치(HBV DNA)와 간 수치를 확인해 치료가 필요한지 정해요. 약이 필요 없는 단계라도 정기 진료는 꼭 필요해요.', 'HBV DNA and ALT decide whether antiviral treatment is needed. Monitoring is needed either way.'),
      why: [src, m != null ? why('answer', m > 12 ? `마지막 간 검사가 ${m >= 48 ? '3년 넘게' : '1년 넘게'} 전이에요` : '최근 1년 안에 간 검사를 받으셨어요', m > 12 ? `Last liver test over ${m >= 48 ? '3 years' : '12 months'} ago` : 'Liver test within 12 months') : why('answer', '최근 간 검사 시기를 알 수 없어요', 'Date of last liver test unknown')],
      pcp: 'Chronic HBV: please check HBV DNA (quantitative), ALT, HBeAg/anti-HBe, and anti-HDV once; assess for antiviral therapy per AASLD.',
      tests: [{ n: 'HBV DNA quant', cpt: '87517' }, { n: 'ALT', cpt: '84460' }, { n: 'HBeAg', cpt: '87350' }, { n: 'Anti-HDV', cpt: '86692' }], icd: ['B18.1'], evidence: ['aasld_hbv_2018'], std: null, cov: 'lab', grade: 'guideline', program: 'hbv_relink' });
    if (survMet) {
      let tier = 'now', due = x.asOf, weight = 240, title = T('간 초음파 6개월마다 (간암 조기 발견)', 'Liver ultrasound every 6 months'), extraWhy = [];
      if (m != null && m <= 6 && hbv.interval === '6m') { tier = 'routine'; due = addMonths(x.asOf, 6 - m); weight = 60; }
      if (hbv.interval === '12m') { title = T('간 초음파 간격을 1년에서 6개월로', 'Shorten liver ultrasound from yearly to every 6 months'); extraWhy.push(why('answer', '지금은 1년마다 받고 계세요', 'Currently yearly')); tier = (m != null && m >= 6) ? 'now' : 'next'; }
      add(x, { id: 'hcc_surv', rule: 'hbv', domain: 'liver', tier, weight, due: iso(due), title,
        plain: T('B형간염이 있는 아시아계 ' + (x.sex === 'M' ? '남성은 40세' : '여성은 50세') + '가 넘으면 간암을 일찍 찾기 위해 6개월마다 간 초음파(AFP 혈액검사 함께)를 받아요.', 'HBsAg-positive Asian ' + (x.sex === 'M' ? 'men over 40' : 'women over 50') + ' need ultrasound with or without AFP every 6 months.'),
        risk: x.risk.hcc ? { k: 'hcc', lo: x.risk.hcc.min10, hi: x.risk.hcc.max10 } : null,
        why: [src].concat(x.risk.hcc ? [why('model', `REACH-B 10년 간암 위험 ${x.risk.hcc.min10}~${x.risk.hcc.max10}% (${x.risk.hcc.missing.join(', ')} 검사 전)`, `REACH-B 10-year HCC risk ${x.risk.hcc.min10} to ${x.risk.hcc.max10}% before ${x.risk.hcc.missing.join(', ')}`)] : []).concat(asianOld ? [why('age', `${x.ageY}세 아시아계 ${x.sex === 'M' ? '남성' : '여성'}`, `Asian ${x.sex === 'M' ? 'man' : 'woman'}, age ${x.ageY}`)] : []).concat(fhLiver ? [why('family', '가족 중 간암 환자가 있어요', 'First-degree relative with liver cancer')] : []).concat(extraWhy),
        pcp: 'HCC surveillance: abdominal ultrasound with AFP every 6 months (AASLD).', tests: [{ n: 'Abdominal US', cpt: '76705' }, { n: 'AFP', cpt: '82105' }], icd: ['B18.1', fhLiver ? 'Z80.0' : null].filter(Boolean), evidence: ['aasld_hbv_2018', 'reachb_2011', 'kr_ncsp'], std: null, cov: 'diag', grade: 'guideline', program: 'hbv_relink' });
    }
    add(x, { id: 'hbv_family', rule: 'hbv', domain: 'liver', tier: 'next', weight: 80,
      title: T('가족 B형간염 검사와 예방접종', 'Test and vaccinate household and family'),
      plain: T('배우자, 자녀, 형제자매, 함께 사는 가족도 B형간염 검사를 받고 항체가 없으면 예방접종을 해요.', 'Spouse, children, siblings and household contacts should be tested and vaccinated if not immune.'),
      why: [src], pcp: 'Recommend HBV testing and vaccination for household and sexual contacts and first-degree relatives.', tests: [], icd: [], evidence: ['aasld_hbv_2018', 'cdc_hbv_2023'], cov: 'none', grade: 'guideline' });
    log(x, 'hbv', true, `chronic (${hbv.source}); surveillance ${survMet ? 'indicated' : 'not yet'}; in care ${inCare}`);
    return;
  }
  if (hbv.state === 'immune') {
    add(x, { id: 'hbv_immune', rule: 'hbv', domain: 'liver', tier: 'done', title: T('B형간염 항체 있음', 'Immune to hepatitis B'), plain: T('항체가 있어서 추가 접종이나 검사는 필요 없어요.', 'Protective antibodies present; no further testing or vaccine needed.'), why: [hbv.source === 'record' ? why('record', `결과지 B형간염 항체 양성${x.rec && x.rec.antiHbsValue ? ' (' + x.rec.antiHbsValue + ' mIU/mL)' : ''}`, 'Home record: anti-HBs positive') : why('answer', '항체가 있다고 답하셨어요', 'Member reports immunity')], pcp: 'HBV immune per ' + (hbv.source === 'record' ? 'Korean checkup report (anti-HBs positive)' : 'member report') + '; please document.', evidence: ['cdc_hbv_2023'], std: 'hbv_once', source: hbv.source, grade: 'guideline' });
    log(x, 'hbv', true, 'immune'); return;
  }
  if (hbv.state === 'susceptible') {
    const src = hbv.source === 'record' ? why('record', `결과지: B형간염 항원 음성, 항체 음성${x.rec && x.rec.antiHbsValue != null ? ' (' + x.rec.antiHbsValue + ' mIU/mL)' : ''}`, 'Home record: HBsAg negative, anti-HBs negative') : why('answer', '음성인데 항체가 없다고 답하셨어요', 'Member reports negative without immunity');
    const ageTxt = x.age < 60 ? T('59세 이하는 모두 접종 대상이에요.', 'All adults 19 to 59 should be vaccinated.') : T('60세 이상도 원하면 접종할 수 있고, 2025년부터 메디케어가 비용을 내요.', 'Adults 60+ may be vaccinated; Medicare Part B covers it from 2025.');
    add(x, { id: 'hbv_vaccine', rule: 'hbv', domain: 'liver', tier: 'next', weight: prevHigh ? 120 : 70,
      title: T('B형간염 예방접종 (2회)', 'Hepatitis B vaccine (2-dose)'),
      plain: T('항체가 없어서 감염될 수 있어요. ' + ageTxt.ko + ' 한국 검진에는 코어항체(anti-HBc)가 빠져 있어 접종 전에 한 번 같이 확인해요.', 'Not immune. ' + ageTxt.en + ' Korean checkups omit anti-HBc, so check it once before vaccinating.'),
      why: [src].concat(birthWhy ? [birthWhy] : []), pcp: 'HBsAg negative and anti-HBs negative on Korean checkup. Please draw total anti-HBc once (completes CDC triple panel), then HepB vaccine series (e.g., Heplisav-B 2 doses).',
      tests: [{ n: 'Anti-HBc total', cpt: '86704' }, { n: 'HepB vaccine', cpt: '90739' }], icd: ['Z23'], evidence: ['acip_hepb_2022', 'cdc_hbv_2023', 'cms_hepb_vax_2025'], std: 'hbv_once', stdNote: 'added', cov: 'vax0', grade: 'guideline' });
    log(x, 'hbv', true, 'susceptible: vaccinate'); return;
  }
  if (hbv.state === 'hbsag_neg') {
    add(x, { id: 'hbv_complete', rule: 'hbv', domain: 'liver', tier: 'routine', weight: 40, title: T('B형간염 항체 확인', 'Complete hepatitis B panel'), plain: T('항원은 음성이에요. 항체가 있는지 확인해서 없으면 접종해요.', 'HBsAg negative; check anti-HBs and anti-HBc, vaccinate if not immune.'), why: [why('record', '결과지: 항원 음성, 항체 결과 없음', 'Home record: HBsAg negative, anti-HBs not reported')], pcp: 'Complete HBV panel: anti-HBs and total anti-HBc; vaccinate if non-immune.', tests: [{ n: 'Anti-HBs', cpt: '86706' }, { n: 'Anti-HBc', cpt: '86704' }], icd: ['Z11.59'], evidence: ['cdc_hbv_2023'], std: 'hbv_once', cov: 'lab', grade: 'guideline' });
    log(x, 'hbv', true, 'HBsAg negative only'); return;
  }
  // unknown status: tier follows the person's carrier probability
  const R = x.risk.hbv;
  const pp = R ? R.prior : ((prev || 1) / 100);
  let tier = 'routine';
  if (pp >= P.hbvNowP) tier = 'now'; else if (pp >= P.hbvNextP) tier = 'next';
  const weight = Math.min(300, 40 + Math.round(pp * 1200));
  const pct = (pp * 100).toFixed(1);
  const reasons = [why('model', `보균 가능성 ${pct}% (미국 출생 백인 약 0.1%의 ${Math.max(1, Math.round(R ? R.vsUS : 1))}배)`, `Carrier probability ${pct}% (about ${Math.max(1, Math.round(R ? R.vsUS : 1))} times a US-born White adult)`), birthWhy, prevHigh ? cohortWhy : null,
    fhMother ? why('family', '어머니가 B형간염 보균자예요 (출생 시 전파 위험)', 'Mother is HBsAg positive (perinatal risk)') : null,
    fhSib ? why('family', '형제자매가 B형간염 보균자예요', 'Sibling is HBsAg positive') : null,
    fhLiver ? why('family', '가족 중 간암 환자가 있어요', 'First-degree relative with liver cancer') : null].filter(Boolean);
  add(x, { id: 'hbv_screen', rule: 'hbv', domain: 'liver', tier, weight, risk: { k: 'hbv', p: pp },
    title: T('B형간염 3종 혈액검사', 'Hepatitis B triple-panel test'),
    plain: T('항원, 항체, 코어항체를 한 번에 검사해서 보균 여부와 면역을 함께 확인해요. 결과에 따라 정기 진료나 예방접종으로 이어져요.', 'One blood draw checks infection, immunity and past exposure, and decides between care and vaccination.'),
    why: reasons,
    pcp: `HBV screening (CDC 2023 triple panel: HBsAg, anti-HBs, total anti-HBc). Estimated carrier probability ${pct}%.${prevHigh ? ` Born in ${C.name.en} (HBsAg prevalence ${prev}%), meets USPSTF and Medicare high-risk criteria.` : ''}`,
    tests: [{ n: 'HBsAg', cpt: '87340' }, { n: 'Anti-HBs', cpt: '86706' }, { n: 'Anti-HBc total', cpt: '86704' }], icd: ['Z11.59'].concat(fhMother || fhSib ? ['Z20.5'] : []), evidence: ['cdc_hbv_2023', 'uspstf_hbv_2020'].concat(R ? (HBV_COHORT[C.code] || HBV_COHORT.OTHER).ev : []).concat(fhMother ? ['perinatal_hbv'] : []).concat(prevHigh ? ['cms_hbv_screen'] : []),
    std: 'hbv_once', cov: prevHigh ? 'hbvScreen' : 'lab', grade: prevHigh ? 'uspstf' : 'guideline', program: 'hbv_screen' });
  log(x, 'hbv', true, `status unknown; P(carrier) ${pct}%; tier ${tier}`);
});

rule('hcv', { domain: 'liver', name: T('C형간염', 'Hepatitis C'), evidence: ['uspstf_hcv_2020'] }, x => {
  if (x.rec && x.rec.hcv) {
    if (x.rec.hcv === 'neg') add(x, { id: 'hcv_done', rule: 'hcv', domain: 'liver', tier: 'done', title: T('C형간염 음성', 'Hepatitis C negative'), plain: T('한국 검진에서 음성이라 다시 받을 필요 없어요.', 'Negative on Korean checkup; no repeat needed.'), why: [why('record', '결과지 C형간염 항체 음성', 'Home record: anti-HCV negative')], pcp: 'Anti-HCV negative (Korea); please document to avoid repeat.', evidence: ['uspstf_hcv_2020'], std: 'hcv_once', source: 'record', grade: 'uspstf' });
    else add(x, { id: 'hcv_rna', rule: 'hcv', domain: 'liver', tier: 'now', weight: 200, title: T('C형간염 바이러스 확인 검사', 'Confirm hepatitis C with RNA test'), plain: T('항체 양성이면 바이러스가 지금 있는지 확인하고, 있으면 8~12주 약으로 완치돼요.', 'Antibody positive: check HCV RNA; current treatment cures most in 8 to 12 weeks.'), why: [why('record', '결과지 C형간염 항체 양성', 'Home record: anti-HCV positive')], pcp: 'Anti-HCV positive abroad: HCV RNA quantitative.', tests: [{ n: 'HCV RNA', cpt: '87522' }], icd: ['R76.8'], evidence: ['uspstf_hcv_2020'], std: 'hcv_once', cov: 'lab', grade: 'uspstf' });
    log(x, 'hcv', true, 'from record'); return;
  }
  if (x.age >= 18 && x.age < 80 && !(x.p.claims && x.p.claims.hcvTested)) {
    add(x, { id: 'hcv_screen', rule: 'hcv', domain: 'liver', tier: 'routine', weight: 30, title: T('C형간염 1회 검사', 'One-time hepatitis C test'), plain: T('미국은 18~79세 모두에게 평생 한 번 권해요.', 'Recommended once for all adults 18 to 79.'), why: [why('age', `${x.ageY}세`, `Age ${x.ageY}`)], pcp: 'One-time HCV antibody with reflex RNA.', tests: [{ n: 'Anti-HCV', cpt: '86803' }], icd: ['Z11.59'], evidence: ['uspstf_hcv_2020'], std: 'hcv_once', cov: 'prev0', grade: 'uspstf' });
    log(x, 'hcv', true, 'age-based');
  } else log(x, 'hcv', false, 'already tested or outside 18 to 79');
});

rule('masld', { domain: 'liver', name: T('지방간 섬유화', 'Fatty liver fibrosis risk'), evidence: ['aasld_masld_2023'] }, x => {
  const r = x.rec;
  const steatosis = r && r.fatty;
  const metabolic = (r && r.labs.a1c >= 5.7) || x.a.dm === 'dm' || x.a.dm === 'pre';
  if (!steatosis && !(metabolic && x.bmi >= 25)) { log(x, 'masld', false, 'no steatosis on record or metabolic trigger'); return; }
  const f = r ? fib4(x.ageY, r.labs.ast, r.labs.alt, r.labs.plt) : null;
  const low = x.age >= 65 ? x.P.fib4LowOld : x.P.fib4Low;
  const base = { rule: 'masld', domain: 'liver', evidence: ['aasld_masld_2023'], icd: ['K76.0'], std: null, grade: 'guideline' };
  const w = [steatosis ? why('record', `결과지 복부초음파: ${steatosis.grade === 'mild' ? '경도' : steatosis.grade === 'moderate' ? '중등도' : '중증'} 지방간`, `Home ultrasound: ${steatosis.grade} hepatic steatosis`) : null, metabolic ? why('record', '혈당이 당뇨 전단계 범위예요', 'Glycemia in prediabetes range') : null].filter(Boolean);
  if (f == null) {
    add(x, Object.assign({ id: 'fib4_calc', tier: 'next', weight: 60, title: T('간 섬유화 위험 계산 (FIB-4)', 'Calculate FIB-4 for fibrosis risk'), plain: T('지방간이 있으면 간 수치와 혈소판으로 간이 굳어가는지 계산해요.', 'With steatosis, AST, ALT and platelets estimate fibrosis risk.'), why: w, pcp: 'Hepatic steatosis abroad; please calculate FIB-4 (AST, ALT, platelets).', tests: [{ n: 'Hepatic panel', cpt: '80076' }, { n: 'CBC', cpt: '85027' }], cov: 'lab' }, base));
    log(x, 'masld', true, 'labs missing'); return;
  }
  const v = round2(f);
  w.push(why('record', `한국 검진 수치로 계산한 FIB-4 ${v} (AST ${r.labs.ast}, ALT ${r.labs.alt}, 혈소판 ${r.labs.plt})`, `FIB-4 ${v} from Korean labs (AST ${r.labs.ast}, ALT ${r.labs.alt}, platelets ${r.labs.plt})`));
  if (v < low) add(x, Object.assign({ id: 'fib4_low', tier: 'routine', weight: 20, title: T(`지방간: 섬유화 위험 낮음 (FIB-4 ${v})`, `Fatty liver: low fibrosis risk (FIB-4 ${v})`), plain: T('간이 굳을 위험은 낮아요. 체중과 혈당을 관리하고 1~2년 뒤 혈액검사로 다시 계산해요. 추가 영상 검사는 필요 없어요.', 'Low risk. Manage weight and glucose; recalculate in 1 to 2 years. No elastography needed.'), why: w, pcp: `Hepatic steatosis on Korean ultrasound; FIB-4 ${v} (low risk, cut-off ${low}). Repeat FIB-4 in 1 to 2 years.`, cov: 'none' }, base));
  else if (v <= x.P.fib4High) add(x, Object.assign({ id: 'fib4_mid', tier: 'next', weight: 110, title: T(`간 탄력도 검사 (FIB-4 ${v})`, `Liver elastography (FIB-4 ${v})`), plain: T('중간 위험이라 간 탄력도 초음파(파이브로스캔)로 확인해요.', 'Indeterminate; confirm with transient elastography.'), why: w, pcp: `FIB-4 ${v} indeterminate; please order VCTE (FibroScan).`, tests: [{ n: 'VCTE', cpt: '91200' }], cov: 'diag' }, base));
  else add(x, Object.assign({ id: 'fib4_high', tier: 'now', weight: 220, title: T(`간 전문의 진료 (FIB-4 ${v})`, `Hepatology referral (FIB-4 ${v})`), plain: T('간이 굳어가고 있을 수 있어 간 전문의 진료가 필요해요.', 'High fibrosis risk; refer to hepatology.'), why: w, pcp: `FIB-4 ${v} high risk; hepatology referral.`, cov: 'diag' }, base));
  log(x, 'masld', true, `FIB-4 ${v}`);
});

rule('fluke', { domain: 'liver', name: T('간흡충', 'Liver fluke'), evidence: ['iarc_fluke', 'kdca_fluke'] }, x => {
  const f = x.C.fluke;
  if (!f) { log(x, 'fluke', false, 'country not fluke-endemic'); return; }
  if (!['often', 'sometimes'].includes(x.a.rawFish)) { log(x, 'fluke', false, 'no raw freshwater fish history'); return; }
  add(x, { id: 'fluke', rule: 'fluke', domain: 'liver', tier: 'next', weight: x.a.rawFish === 'often' ? 70 : 40,
    title: T('간흡충 대변검사 상의', 'Ask about a stool test for liver fluke'),
    plain: T('민물고기 회를 드셨던 분은 간흡충이 남아 있을 수 있어요. 대변검사로 확인하고, 나오면 하루 약으로 치료해요. 미국 의사는 잘 묻지 않는 부분이라 먼저 말씀해 주세요.', 'Raw freshwater fish can leave liver flukes. A stool exam checks; treatment is a one-day course. US doctors rarely ask, so mention it.'),
    why: [why('birth', `${x.C.name.ko} ${f.where.ko}은 간흡충 유행 지역이에요`, `${f.where.en} of ${x.C.name.en} are endemic`), why('answer', `민물고기 회를 ${x.a.rawFish === 'often' ? '자주' : '가끔'} 드셨어요`, `Ate raw freshwater fish ${x.a.rawFish}`)],
    pcp: `Prior raw freshwater fish intake in ${x.C.name.en} (${f.species} endemic). Consider stool O&P; treat with praziquantel if positive.`,
    tests: [{ n: 'Stool O&P', cpt: '87177' }], icd: ['Z11.6'], evidence: ['iarc_fluke', 'kdca_fluke'], std: null, cov: 'lab', grade: 'practice' });
  log(x, 'fluke', true, 'raw fish + endemic');
});

rule('hpylori', { domain: 'stomach', name: T('헬리코박터', 'H. pylori'), evidence: ['acg_hp_2024', 'aga_gc_2025', 'hooi_2017'] }, x => {
  const r = x.rec, a = x.a;
  let state = a.hp || 'unknown';
  if (r && r.hp && r.hp.result === 'neg' && !a.hp) state = 'neg';
  const serologyPos = r && r.hp && r.hp.result === 'pos' && r.hp.method === 'serology';
  const gimOrAtrophy = (r && r.egd && (r.egd.findings.includes('gim') || r.egd.findings.includes('atrophic'))) || ['gim', 'atrophic'].includes(a.egdFinding);
  const fhG = x.fh.has('gastric');
  const rs = [];
  if (serologyPos) rs.push(why('record', '결과지 헬리코박터 항체(IgG) 양성', 'Home record: H. pylori IgG positive'));
  if (gimOrAtrophy) rs.push(why('record', '위내시경에서 위축성 위염이나 장상피화생', 'Atrophic gastritis or GIM on prior EGD'));
  if (fhG) rs.push(why('family', '가족 중 위암 환자가 있어요', 'First-degree relative with gastric cancer'));
  const HR = x.risk.hp;
  const hpP = HR ? HR.p : 0.3;
  const hw = HR ? why('model', `지금 감염되어 있을 가능성 ${Math.round(hpP * 100)}% (${x.C.name.ko} ${x.p.birthYear}년생 감염률 ${Math.round(HR.prior * 100)}%${r && r.hp ? ', 결과지 혈청 결과 반영' : ''})`, `Probability of active infection ${Math.round(hpP * 100)}% (born ${x.p.birthYear} in ${x.C.name.en}: ${Math.round(HR.prior * 100)}% ever infected${r && r.hp ? ', home serology applied' : ''})`) : why('birth', `${x.C.name.ko} 출생`, `Born in ${x.C.name.en}`);
  const common = { rule: 'hpylori', domain: 'stomach', std: null, icd: ['B96.81'], grade: 'guideline' };
  const testPrep = T(' 검사 2주 전부터 위산억제제(PPI)를, 4주 전부터 항생제를 쉬어야 정확해요.', ' Hold PPIs 2 weeks and antibiotics 4 weeks before testing.');
  if (state === 'pos_treated_confirmed') { add(x, Object.assign({ id: 'hp_cured', tier: 'done', title: T('헬리코박터 제균 확인 완료', 'H. pylori eradication confirmed'), plain: T('제균이 확인됐어요. 다시 검사할 필요는 없어요.', 'Eradication documented; no retest.'), why: [why('answer', '치료 후 확인 검사를 받으셨어요', 'Member reports confirmed eradication')], pcp: 'H. pylori treated with documented eradication (per member); please record.', evidence: ['acg_hp_2024'] }, common)); log(x, 'hpylori', true, 'cured'); return; }
  if (state === 'pos_treated_unconfirmed') { add(x, Object.assign({ id: 'hp_confirm', tier: (gimOrAtrophy || fhG) ? 'now' : 'next', weight: 160, title: T('제균 확인 검사 (호기 또는 대변)', 'Test of cure (breath or stool antigen)'), plain: T('약을 먹은 뒤 균이 정말 없어졌는지 확인해야 해요. 한국과 미국 모두 치료 실패가 15~20% 정도 있어요.' + testPrep.ko, 'Every treatment needs proof of eradication; failures are common.' + testPrep.en), why: rs.concat([why('answer', '치료는 받았지만 확인 검사를 안 하셨어요', 'Treated without test of cure')]), pcp: 'H. pylori treated abroad without test of cure: urea breath test or stool antigen at least 4 weeks after therapy, off PPI 2 weeks.', tests: [{ n: 'Urea breath test', cpt: '83013' }, { n: 'Stool antigen', cpt: '87338' }], evidence: ['acg_hp_2024'], cov: 'lab' }, common)); log(x, 'hpylori', true, 'needs test of cure'); return; }
  if (state === 'pos_untreated' || (serologyPos && state === 'unknown')) {
    add(x, Object.assign({ id: 'hp_treat', tier: (gimOrAtrophy || fhG || state === 'pos_untreated') ? 'now' : 'next', weight: 200 + (gimOrAtrophy ? 40 : 0) + (fhG ? 40 : 0),
      title: serologyPos ? T('헬리코박터 현재 감염 확인 후 제균 치료', 'Confirm active H. pylori, then treat') : T('헬리코박터 제균 치료', 'Treat H. pylori'),
      plain: T((serologyPos ? '혈액 항체는 예전 감염도 양성으로 나와요. 호기검사나 대변검사로 지금 감염인지 확인하고, 양성이면 2주 약으로 치료해요. ' : '2주 약으로 치료하고 4주 뒤 없어졌는지 확인해요. ') + '함께 사는 가족도 검사받으면 좋아요.' + testPrep.ko, (serologyPos ? 'Serology cannot separate past from current infection. Confirm with breath or stool test, then treat (bismuth quadruple, 14 days). ' : 'Treat for 14 days and confirm cure. ') + 'Adult household members should be tested.' + testPrep.en),
      risk: { k: 'hp', p: hpP }, why: rs.concat([hw]), pcp: (serologyPos ? 'H. pylori IgG positive on Korean checkup (serology only, never treated). Please confirm active infection with urea breath test or stool antigen; if positive, treat (ACG 2024: bismuth quadruple first-line) and confirm eradication.' : 'H. pylori positive, untreated: treat per ACG 2024 and confirm eradication.') + (gimOrAtrophy ? ' Eradication is an essential adjunct given GIM/atrophy.' : ''),
      tests: [{ n: 'Urea breath test', cpt: '83013' }, { n: 'Stool antigen', cpt: '87338' }], evidence: ['acg_hp_2024', 'aga_gim_2020'], cov: 'lab' }, common));
    log(x, 'hpylori', true, 'active or presumed infection'); return;
  }
  if (state === 'neg') { add(x, Object.assign({ id: 'hp_neg', tier: 'done', title: T('헬리코박터 음성', 'H. pylori negative'), plain: T('검사에서 음성이었어요.', 'Prior test negative.'), why: [r && r.hp ? why('record', '결과지 헬리코박터 음성', 'Home record: H. pylori negative') : why('answer', '음성이었다고 답하셨어요', 'Member reports negative test')], pcp: 'Prior H. pylori test negative; please document.', evidence: ['acg_hp_2024'], source: r && r.hp ? 'record' : 'answers' }, common)); log(x, 'hpylori', true, 'negative'); return; }
  // never or unknown: decide whether to test
  const eligible = (x.C.code !== 'OTHER' && x.C.code !== 'US') || fhG || gimOrAtrophy;
  if (!eligible) { log(x, 'hpylori', false, 'not in a higher-risk group'); return; }
  const gl = x.C.gastric.level;
  if (!(fhG || gimOrAtrophy) && hpP < x.P.hpRoutineP) { log(x, 'hpylori', false, `P(active) ${Math.round(hpP * 100)}% below ${x.P.hpRoutineP * 100}%`); return; }
  let tier = 'routine', weight = 30 + Math.round(hpP * 100);
  if (fhG || gimOrAtrophy) { tier = 'now'; weight = 190; }
  else if (hpP >= x.P.hpNextP && x.risk.gc && x.risk.gc.rate >= x.P.gcColo) { tier = 'next'; weight = 60 + Math.round(hpP * 150); }
  add(x, Object.assign({ id: 'hp_test', tier, weight,
    title: T('헬리코박터 검사 (호기 또는 대변)', 'H. pylori test (breath or stool antigen)'),
    plain: T('위암의 가장 큰 원인을 찾아 없애는 검사예요. 피검사(항체)보다 호기검사나 대변검사가 정확해요. 양성이면 2주 약으로 치료해요.' + testPrep.ko, 'Finds and removes the main cause of gastric cancer. Breath or stool tests beat serology. Positive means a 14-day course.' + testPrep.en),
    why: rs.concat([hw]).filter(w => w.ko),
    pcp: `Opportunistic H. pylori testing (non-serologic) given ${fhG ? 'first-degree family history of gastric cancer and ' : ''}birth in ${x.C.name.en} (${x.p.birthYear} cohort). ACG 2024; AGA 2025.`,
    tests: [{ n: 'Urea breath test', cpt: '83013' }, { n: 'Stool antigen', cpt: '87338' }], evidence: ['acg_hp_2024', 'aga_gc_2025'].concat(HR ? (HP_COHORT[x.C.code] || HP_COHORT.OTHER).ev : [x.C.hp.ev]), cov: 'lab', program: 'hp', risk: { k: 'hp', p: hpP } }, common));
  log(x, 'hpylori', true, `test; P(active) ${Math.round(hpP * 100)}%; tier ${tier}`);
});

rule('gastric', { domain: 'stomach', name: T('위내시경', 'Upper endoscopy'), evidence: ['aga_gc_2025', 'acg_gpmc_2025', 'aga_gim_2020', 'saumoy_2018'] }, x => {
  const r = x.rec, a = x.a, P = x.P, C = x.C;
  const fhG = x.fh.has('gastric');
  const egd = r && r.egd ? r.egd : null;
  const ansEgd = a.egd; // lt2, 2to5, gt5, never
  // findings other than GIM, atrophy or neoplasia (erosive gastritis, ulcer scar) set the clock like a normal exam
  const finding = egd ? (egd.findings.includes('gastric_neoplasia') ? 'neoplasia' : egd.findings.includes('gim') ? 'gim' : egd.findings.includes('atrophic') ? 'atrophic' : 'normal') : (a.egdFinding || null);
  const lastDate = egd ? D(egd.date) : (ansEgd === 'lt2' ? addMonths(x.asOf, -12) : ansEgd === '2to5' ? addMonths(x.asOf, -42) : ansEgd === 'gt5' ? addMonths(x.asOf, -84) : null);
  const highIncidence = ['high', 'elevated'].includes(C.gastric.level);
  const riskWhy = [];
  if (highIncidence) riskWhy.push(why('birth', `${C.name.ko} 위암 발생률 ${C.gastric.asr ? C.gastric.asr + '명 (10만 명당, 미국 ' + US_BASE.gastricAsr + '명)' : '높음'}`, `${C.name.en} gastric cancer ASR ${C.gastric.asr || 'high'} per 100k vs US ${US_BASE.gastricAsr}`));
  if (fhG) riskWhy.push(why('family', '1촌 가족 위암', 'First-degree relative with gastric cancer'));
  const recWhy = egd ? why('record', `${fmtDate(lastDate, 'ko')} 위내시경: ${egd.text.replace(/\.$/, '')}`, `${fmtDate(lastDate, 'en')} EGD (Korea): ${egd.findings.map(k => RECORD_LEXICON.find(l => l.k === k).en).join(', ') || 'normal'}${egd.biopsy ? '' : ', no biopsy'}`) : (finding ? why('answer', `예전 위내시경 소견: ${{ gim: '장상피화생', atrophic: '위축성 위염', normal: '정상', unknown: '기억 안 남' }[finding]}`, `Prior EGD finding (member recall): ${finding}`) : null);
  const base = { rule: 'gastric', domain: 'stomach', std: null, grade: 'practice', cov: 'egd', tests: [{ n: 'EGD with biopsy', cpt: '43239' }] };
  const icdF = egd && egd.findings.includes('gim') ? [(egd.gimSites.length > 1 ? 'K31.A15' : egd.gimSites[0] === 'antrum' ? 'K31.A11' : egd.gimSites[0] === 'body' ? 'K31.A12' : 'K31.A19')] : (finding === 'gim' ? ['K31.A19'] : []);
  if (finding === 'neoplasia') {
    add(x, Object.assign({ id: 'gi_neoplasia', tier: 'now', weight: 320, title: T('소화기내과 진료: 위 선종 또는 이형성', 'GI referral: gastric adenoma or dysplasia'), plain: T('선종이나 이형성은 내시경으로 제거하거나 가까이 추적해야 해요. 결과지와 조직 슬라이드를 가져가세요.', 'Dysplasia needs endoscopic resection or close follow-up; bring the pathology.'), why: [recWhy], pcp: 'Gastric adenoma/dysplasia reported abroad: refer to endoscopist with gastric neoplasia expertise.', icd: ['D13.1'], evidence: ['aga_gc_2025'] }, base));
    log(x, 'gastric', true, 'neoplasia'); return;
  }
  if (finding === 'gim' || finding === 'atrophic') {
    const staged = egd ? egd.biopsy : false;
    const highRiskGim = finding === 'gim' && (fhG || highIncidence);
    let due, tier, title, plain, pcp;
    if (!staged && finding === 'atrophic' && !fhG) {
      due = lastDate ? addMonths(lastDate, P.gimSurveilYears * 12) : x.asOf;
      tier = due <= x.asOf ? 'next' : 'routine';
      title = T('위축성 위염: 다음 내시경 때 조직검사로 단계 확인', 'Atrophic gastritis: biopsy-staged EGD at next exam');
      plain = T('위축성 위염은 한국 고령층에서 흔해요. 헬리코박터를 치료하고, 다음 내시경(약 3년 뒤) 때 조직검사로 진행 정도를 확인하면 돼요.', 'Common in older Korean adults. Treat H. pylori; at the next EGD (about 3 years), take biopsies to stage atrophy.');
      pcp = `Chronic atrophic gastritis on EGD in Korea (${iso(lastDate)}), not biopsied. Suggest H. pylori status and a biopsy-staged EGD around ${iso(due)} (AGA 2021).`;
    } else if (!staged) {
      due = lastDate ? addMonths(lastDate, P.gimStageWindowMonths) : x.asOf;
      tier = due <= x.asOf ? 'now' : 'next';
      title = finding === 'gim' ? T('장상피화생 단계 확인 위내시경 (조직검사 포함)', 'Staging EGD with mapping biopsies for intestinal metaplasia') : T('위축성 위염 단계 확인 위내시경', 'Staging EGD for atrophic gastritis');
      plain = T('한국 내시경에서 장상피화생이 보였지만 조직검사가 없어 위험 단계를 알 수 없어요. 미국 소화기내과에서 위 여러 곳(5곳 이상)을 조직검사해서 단계를 정하면, 다음 추적 간격(보통 3년)이 정해져요.', 'GIM was seen without biopsy, so risk is unstaged. A high-quality EGD with at least 5 mapping biopsies (Sydney protocol) sets the surveillance interval, usually 3 years.');
      pcp = `${finding === 'gim' ? 'Gastric intestinal metaplasia' : 'Atrophic gastritis'} on EGD in Korea (${iso(lastDate)}), no biopsies. ${highRiskGim ? 'High-risk features: ' + [highIncidence ? 'birth in high-incidence country' : null, fhG ? 'first-degree family history' : null].filter(Boolean).join(', ') + '. ' : ''}Please refer to GI for high-quality EGD with Sydney-protocol biopsies (5+) to stage (OLGA/OLGIM), and H. pylori status.`;
    } else {
      due = addMonths(lastDate, P.gimSurveilYears * 12);
      tier = due <= x.asOf ? 'now' : 'routine';
      title = T(`장상피화생 추적 위내시경 (${P.gimSurveilYears}년마다)`, `GIM surveillance EGD every ${P.gimSurveilYears} years`);
      plain = T('조직검사로 위험 단계가 확인됐어요. 3년마다 내시경으로 추적해요.', 'Staged high-risk GIM: surveillance every 3 years.');
      pcp = `Staged GIM; surveillance EGD due ${iso(due)}.`;
    }
    const G = x.risk.gc;
    const lw = G ? [why('model', G.range ? `연간 위암 위험 10만 명당 약 ${Math.round(G.rate)}명 (단계에 따라 최대 ${G.range[1]}명). 조직검사가 이 범위를 좁혀요` : `연간 위암 위험 10만 명당 약 ${Math.round(G.rate)}명`, G.range ? `Annual gastric cancer risk about ${Math.round(G.rate)} per 100k (up to ${G.range[1]} depending on stage); staging biopsies narrow this` : `Annual gastric cancer risk about ${Math.round(G.rate)} per 100k`)] : [];
    add(x, Object.assign({ id: finding === 'gim' ? 'gim_egd' : 'atrophy_egd', tier, weight: (finding === 'gim' ? 230 : (fhG ? 160 : 60)) + (fhG ? 60 : 0), due: iso(due), title, plain, risk: G ? { k: 'gc', rate: G.rate } : null, why: [recWhy].concat(lw).concat(riskWhy), pcp, icd: icdF.length ? icdF.concat(fhG ? ['Z80.0'] : []) : ['K29.40'].concat(fhG ? ['Z80.0'] : []), evidence: finding === 'gim' ? ['aga_gc_2025', 'acg_gpmc_2025', 'aga_gim_tr', 'olgim_meta'] : ['aga_atrophic_2021', 'song_ag_2017', 'aga_gc_2025'], program: 'gastric' }, base));
    log(x, 'gastric', true, `${finding}; staged ${staged}; due ${iso(due)}`);
  } else if ((finding === 'unknown' || finding == null) && lastDate && monthsBetween(lastDate, x.asOf) < 36) {
    add(x, Object.assign({ id: 'egd_report', tier: 'next', weight: 50, title: T('지난 위내시경 결과지 받아 두기', 'Obtain the last endoscopy report'), plain: T('결과를 모르시면 그 병원에서 결과지를 받아 올려 주세요. 장상피화생이 있었다면 추적 간격이 달라져요.', 'Results unknown; obtain the report, since GIM would change the interval.'), why: [why('answer', '최근 위내시경을 받았지만 결과를 기억하지 못하세요', 'Recent EGD, findings unknown')], pcp: 'EGD abroad within 3 years, findings unknown; obtain report.', tests: [], evidence: ['aga_gc_2025'], cov: 'none' }, base));
    log(x, 'gastric', true, 'recent EGD, findings unknown');
  } else if (finding === 'normal' && lastDate && monthsBetween(lastDate, x.asOf) < 36) {
    add(x, Object.assign({ id: 'egd_done', tier: 'done', title: T('최근 위내시경 정상', 'Recent normal upper endoscopy'), plain: T(fhG ? '정상이었어요. 가족력이 있어 3년쯤 뒤 다시 상의해요.' : '정상이었어요. 미국 기준으로 다음 내시경은 증상이나 위험 변화가 있을 때 상의해요.', fhG ? 'Normal. With family history, revisit in about 3 years.' : 'Normal. No fixed US repeat interval; revisit if risk changes.'), why: [recWhy || why('answer', '2년 안에 정상', 'Normal within 2 years')], pcp: `Normal EGD abroad ${lastDate ? iso(lastDate) : ''}; please document.`, evidence: ['aga_gc_2025'], due: iso(addMonths(lastDate, 36)) }, base));
    log(x, 'gastric', true, 'recent normal');
  } else {
    const G = x.risk.gc;
    const rate = G ? G.rate : 0;
    const ageOk = x.age >= P.egdMinAge && x.age <= P.egdMaxAge;
    const eligible = ageOk && rate >= P.gcColo;
    if (!eligible) { log(x, 'gastric', false, `annual risk ${rate.toFixed(1)}/100k (threshold ${P.gcColo}), age ${x.ageY}`); }
    else {
      const alone = rate >= P.gcAlone;
      const r1 = Math.round(rate), ten = G.ten.toFixed(1), vs = Math.round(G.vsUS);
      add(x, Object.assign({ id: 'egd_screen', tier: alone ? 'next' : 'routine', weight: alone ? 90 + Math.min(150, Math.round(rate)) : 60, pairColo: !alone, risk: { k: 'gc', rate },
        title: alone ? T('위내시경 검진 (위암 위험이 단독 검진 기준 이상)', 'Screening upper endoscopy (risk above stand-alone threshold)') : T('대장내시경 받을 때 위내시경도 함께', 'Add upper endoscopy to your next colonoscopy'),
        plain: alone ? T(`회원님의 위암 위험은 연간 10만 명당 약 ${r1}명으로, 위내시경 단독 검진도 비용 대비 효과가 있는 수준(25명)을 넘어요. 대장내시경과 같은 날 받으면 마취를 한 번만 해요.`, `Your estimated risk, about ${r1} per 100k a year, is above the level (25) where stand-alone endoscopy is cost-effective. Same-day with colonoscopy means one sedation.`) : T(`회원님의 위암 위험은 연간 10만 명당 약 ${r1}명이에요. 단독 검진 기준(25명)보다는 낮지만, 대장내시경 때 함께 받으면 효과가 있는 수준(10명)을 넘어요.`, `About ${r1} per 100k a year: below the stand-alone threshold (25) but above the level (10) where adding it to a colonoscopy pays off.`),
        why: [why('model', `연간 위암 위험 10만 명당 ${r1}명, 10년 누적 ${ten}% (같은 나이 미국 출생 백인의 ${vs}배)`, `Annual gastric cancer risk ${r1} per 100k, 10-year ${ten}% (${vs} times a US-born White peer)`)].concat(riskWhy).concat(ansEgd ? [why('answer', ansEgd === 'never' ? '위내시경을 받은 적이 없어요' : '마지막 위내시경이 5년 넘었어요', ansEgd === 'never' ? 'Never had EGD' : 'Last EGD over 5 years ago')] : []),
        pcp: `Estimated non-cardia gastric cancer risk ${r1} per 100,000 per year (birth country, birth cohort, H. pylori probability${fhG ? ', first-degree family history' : ''}${x.smoke !== 'never' && x.smoke !== 'unknown' ? ', smoking' : ''}). ${alone ? 'Above stand-alone EGD threshold (25/100k).' : 'Above EGD-with-colonoscopy threshold (10/100k).'} Consider screening EGD (AGA 2025 CPU)${alone ? '' : ' at the next colonoscopy'}. ${fhG ? 'Indication: Z80.0.' : ''}`,
        icd: fhG ? ['Z80.0'] : [], evidence: ['areia_2018', 'aga_gc_2025', 'shah_gc_2020', 'hcc_hp_2001'].concat(fhG ? ['fh_gc_2017'] : []), program: 'gastric' }, base));
      log(x, 'gastric', true, `screening: ${r1}/100k (${alone ? 'stand-alone' : 'with colonoscopy'})`);
    }

  }
  // hereditary gastric cancer
  const gd = a.fhGastricDetail;
  if (fhG && (gd === '2plus' || gd === '1young')) add(x, { id: 'gc_genetics', rule: 'gastric', domain: 'stomach', tier: 'next', weight: 140, title: T('유전 상담 (위암 가족력)', 'Genetic counseling for gastric cancer family history'), plain: T('위암 가족이 여럿이거나 젊은 나이에 진단됐다면 유전성 위암(CDH1)이나 린치 증후군 검사를 상의해요.', 'Multiple or early-onset gastric cancers warrant evaluation for CDH1 and Lynch syndrome.'), why: [why('family', gd === '2plus' ? '위암 가족 2명 이상' : '50세 전에 위암 진단받은 가족', gd === '2plus' ? 'Two or more relatives with gastric cancer' : 'Relative diagnosed before 50')], pcp: 'Family history meets criteria for genetics referral (IGCLC 2020; consider Lynch).', icd: ['Z80.0'], evidence: ['igclc_2020'], std: null, cov: 'diag', grade: 'guideline' });
});

rule('crc', { domain: 'colon', name: T('대장암 검진', 'Colorectal screening'), evidence: ['uspstf_crc_2021', 'usmstf_2020', 'usmstf_2017_fh', 'hedis_col_e'] }, x => {
  const r = x.rec, a = x.a;
  const fhC = x.fh.has('crc');
  const det = a.fhCrcDetail;
  const fhHigh = fhC && ['lt50', '50to59', '2plus'].includes(det);
  const startAge = fhHigh ? Math.min(40, det === 'lt50' ? 40 : 40) : (fhC ? 40 : 45);
  const base = { rule: 'crc', domain: 'colon', std: 'crc', grade: 'uspstf', tests: [{ n: 'Colonoscopy', cpt: fhC ? 'G0105' : 'G0121' }], icd: [fhC ? 'Z80.0' : 'Z12.11'] };
  if (r && r.fit && r.fit.result === 'pos' && !(r.colo && D(r.colo.date) >= D(r.fit.date))) {
    add(x, Object.assign({}, base, { id: 'colo_followon', tier: 'now', weight: 300, title: T('대변잠혈 양성 후 대장내시경', 'Colonoscopy after positive stool test'), plain: T('한국 대변검사에서 양성이 나왔는데 대장내시경을 아직 안 받으셨어요. 메디케어는 이 경우 대장내시경 비용을 내지 않아요.', 'Positive FIT abroad without follow-up colonoscopy; Medicare covers follow-on colonoscopy at $0.'), why: [why('record', `${fmtDate(D(r.fit.date), 'ko')} 분변잠혈 양성`, `FIT positive ${iso(D(r.fit.date))} (Korea)`)], pcp: `Positive FIT in Korea (${r.fit.date}) without colonoscopy: please refer for follow-on colonoscopy.`, tests: [{ n: 'Colonoscopy', cpt: '45378' }], icd: ['R19.5'], evidence: ['cms_crc_followon', 'uspstf_crc_2021'], cov: 'coloFollow', program: 'crc' }));
    log(x, 'crc', true, 'FIT positive'); return;
  }
  if (x.age < startAge) { log(x, 'crc', false, `under start age ${startAge}`); return; }
  // last exam
  let last = null, interval = fhHigh ? 60 : 120, src = null, findingTxt = null, intervalTxt = null;
  if (r && r.colo) {
    last = D(r.colo.date); src = 'record';
    const c = r.colo;
    if (c.normal) { interval = fhHigh ? 60 : 120; intervalTxt = T('정상: 10년 뒤', 'Normal: 10 years'); }
    else if (c.adenomas >= 1 && c.adenomas <= 2 && !c.advanced) { interval = fhHigh ? 60 : 84; intervalTxt = T('작은 관상선종 1~2개: 7~10년 뒤', '1 to 2 small tubular adenomas: 7 to 10 years'); }
    else if (c.adenomas <= 4 && !c.advanced) { interval = 36; intervalTxt = T('선종 3~4개: 3~5년 뒤', '3 to 4 adenomas: 3 to 5 years'); }
    else { interval = 36; intervalTxt = T('고위험 선종: 3년 뒤', 'High-risk adenoma: 3 years'); }
    findingTxt = c.text;
  } else if (a.colo) {
    const m = { lt5: -30, '5to10': -90, gt10: null }[a.colo];
    if (m != null) {
      last = addMonths(x.asOf, m); src = 'answers';
      if (a.coloPolyp === 'none') { interval = fhHigh ? 60 : 120; intervalTxt = T('용종 없음: 10년 뒤', 'No polyps: 10 years'); }
      else if (a.coloPolyp === 'small') { interval = fhHigh ? 60 : 84; intervalTxt = T('작은 용종 1~2개: 7~10년 뒤', '1 to 2 small polyps: 7 to 10 years'); }
      else if (a.coloPolyp === 'many') { interval = 36; intervalTxt = T('용종 여러 개 또는 큰 용종: 3년 뒤', 'Multiple or large: 3 years'); }
      else { interval = 60; intervalTxt = T('용종 결과를 모르면 5년 뒤로 보수적으로', 'Polyp details unknown: 5 years (conservative)'); }
    }
  } else if (x.p.claims && x.p.claims.colonoscopy) { last = D(x.p.claims.colonoscopy); src = 'claims'; }
  const due = last ? addMonths(last, interval) : x.asOf;
  const fhWhy = fhC ? why('family', fhHigh ? '1촌 가족이 60세 전 대장암 (또는 2명 이상)' : '1촌 가족 대장암 (60세 이후)', fhHigh ? 'FDR with CRC before 60 or 2+ FDRs' : 'FDR with CRC at 60+') : null;
  if (x.age > 75) {
    if (!last) add(x, Object.assign({}, base, { id: 'crc_76', tier: 'info', title: T('76세 이후 대장암 검진은 의사와 상의', 'CRC screening after 75: individual decision'), plain: T('한 번도 받지 않으셨다면 건강 상태에 따라 받을 수 있어요.', 'If never screened, discuss based on health.'), why: [why('age', `${x.ageY}세`, `Age ${x.ageY}`)], pcp: 'Age 76 to 85 never screened: shared decision on CRC screening (USPSTF C).', evidence: ['uspstf_crc_2021'], cov: 'colo' }));
    log(x, 'crc', !last, 'age over 75'); return;
  }
  const homeCounts = src === 'record' || src === 'answers';
  if (due > x.asOf) {
    add(x, Object.assign({}, base, { id: 'crc_done', tier: 'done', due: iso(due), source: src,
      title: T(`대장내시경 완료 (다음 ${fmtDate(due, 'ko')})`, `Colonoscopy up to date (next ${fmtDate(due, 'en')})`),
      plain: T(`${homeCounts ? '한국에서 받은 대장내시경이 미국 기준으로도 인정돼요. ' : ''}${intervalTxt ? intervalTxt.ko + '. ' : ''}주치의께 날짜와 결과를 기록해 달라고 요청하면 같은 검사를 다시 받지 않아요.`, `${homeCounts ? 'Your Korean colonoscopy counts in the US. ' : ''}${intervalTxt ? intervalTxt.en + '. ' : ''}Ask your doctor to record the date and result so it is not repeated.`),
      why: [src === 'record' ? why('record', `${fmtDate(last, 'ko')} 대장내시경: ${findingTxt}`, `${iso(last)} colonoscopy (Korea): ${findingTxt}`) : src === 'answers' ? why('answer', '최근 대장내시경을 받으셨어요', 'Member-reported recent colonoscopy') : why('record', '미국 청구 기록에 대장내시경', 'US claims colonoscopy')].concat(fhWhy ? [fhWhy] : []),
      pcp: homeCounts ? `Colonoscopy performed in Korea ${iso(last)}${findingTxt ? ' (' + findingTxt + ')' : ''}. Per USMSTF${fhHigh ? ' and family history' : ''}, next due ${iso(due)}. Please document date and type in medical history (counts toward HEDIS COL-E).` : `Colonoscopy ${iso(last)}; next ${iso(due)}.`,
      hedis: homeCounts ? 'COL-E' : null, evidence: ['usmstf_2020', 'hedis_col_e'].concat(fhC ? ['usmstf_2017_fh'] : []), cov: 'none', program: 'crc' }));
    log(x, 'crc', true, `up to date until ${iso(due)} (${src})`);
  } else {
    add(x, Object.assign({}, base, { id: 'crc_due', tier: fhHigh ? 'now' : 'next', weight: fhHigh ? 170 : 100, due: iso(due),
      title: fhHigh ? T('대장내시경 (가족력: 5년마다)', 'Colonoscopy, every 5 years for family history') : T('대장암 검진 (대장내시경 또는 대변검사)', 'Colorectal cancer screening'),
      plain: fhHigh ? T('가족력이 있어 40세부터 5년마다 대장내시경이 필요해요. 대변검사로는 대신할 수 없어요.', 'Family history calls for colonoscopy every 5 years from 40; stool tests are not a substitute.') : T('대장내시경(10년마다)이나 집에서 하는 대변검사(매년) 중 고르실 수 있어요.', 'Choose colonoscopy every 10 years or a yearly home stool test.'),
      why: [why('age', `${x.ageY}세`, `Age ${x.ageY}`)].concat(fhWhy ? [fhWhy] : []).concat(last ? [why(src === 'record' ? 'record' : 'answer', `마지막 검사 ${fmtDate(last, 'ko')}`, `Last exam ${iso(last)}`)] : []),
      pcp: fhHigh ? 'First-degree family history (CRC before 60 or 2+ FDRs): colonoscopy every 5 years from age 40 (USMSTF 2017).' : 'Average-risk CRC screening (colonoscopy or FIT).',
      evidence: ['uspstf_crc_2021'].concat(fhC ? ['usmstf_2017_fh'] : []), cov: 'colo', program: 'crc', stdNote: fhHigh ? 'earlier' : null }));
    log(x, 'crc', true, `due ${iso(due)}`);
  }
  if (fhC && (det === 'lt50' || det === '2plus')) add(x, { id: 'lynch', rule: 'crc', domain: 'colon', tier: 'next', weight: 90, title: T('유전 상담 (대장암 가족력)', 'Genetic counseling for colorectal cancer history'), plain: T('젊은 나이 대장암이나 여러 명의 가족력은 린치 증후군일 수 있어요. 한국계는 린치 증후군에서 위암도 많아요.', 'Early or multiple CRC in family can mean Lynch syndrome, which in East Asian families also raises gastric cancer risk.'), why: [fhWhy], pcp: 'Family history suggests evaluation for Lynch syndrome (genetics referral).', icd: ['Z80.0'], evidence: ['usmstf_2017_fh'], std: null, cov: 'diag', grade: 'guideline' });
});

rule('breast', { domain: 'women', name: T('유방암 검진', 'Breast screening'), evidence: ['uspstf_breast_2024', 'acr_birads', 'uspstf_brca_2019'] }, x => {
  if (x.sex !== 'F') { log(x, 'breast', false, 'male'); return; }
  const r = x.rec, a = x.a;
  const base = { rule: 'breast', domain: 'women', std: 'mammo', grade: 'uspstf', tests: [{ n: 'Screening mammogram', cpt: '77067' }], icd: ['Z12.31'], hedis: 'BCS-E' };
  if (x.fh.has('breast')) add(x, { id: 'brca', rule: 'breast', domain: 'women', tier: 'next', weight: 90, title: T('유방암, 난소암 가족력 유전 위험 평가', 'BRCA risk assessment for family history'), plain: T('간단한 설문 도구로 위험을 계산하고, 높으면 유전 상담을 받아요.', 'A brief risk tool decides on genetic counseling.'), why: [why('family', '가족 중 유방암이나 난소암', 'Family history of breast or ovarian cancer')], pcp: 'Family history of breast/ovarian cancer: BRCA risk assessment tool, genetics referral if positive (USPSTF B).', icd: ['Z80.3'], evidence: ['uspstf_brca_2019'], std: null, cov: 'prev0', grade: 'uspstf' });
  if (x.age < 40) { log(x, 'breast', false, 'under 40'); return; }
  if (x.age >= 75) { add(x, Object.assign({}, base, { id: 'mammo_75', tier: 'info', title: T('75세 이후 유방촬영은 의사와 상의', 'Mammography after 75: individual decision'), plain: T('건강 상태에 따라 계속할지 정해요.', 'Decide with your doctor.'), why: [why('age', `${x.ageY}세`, `Age ${x.ageY}`)], pcp: 'Age 75+: individualized decision.', evidence: ['uspstf_breast_2024'], cov: 'prev0' })); log(x, 'breast', true, '75+'); return; }
  const m = r && r.mammo;
  if (m) {
    const dt = D(m.date);
    const recW = why('record', `${fmtDate(dt, 'ko')} 유방촬영 BI-RADS ${m.birads}${m.density ? ', 치밀유방 ' + m.density : ''}`, `${iso(dt)} mammogram (Korea) BI-RADS ${m.birads}${m.density ? ', density ' + m.density : ''}`);
    if (m.birads >= 4) add(x, Object.assign({}, base, { id: 'mammo_biopsy', tier: 'urgent', weight: 300, title: T('유방 조직검사 진료', 'Breast biopsy evaluation'), plain: T('BI-RADS 4 이상은 조직검사가 필요해요. 영상 파일을 가지고 바로 진료받으세요.', 'BI-RADS 4 or 5 needs tissue diagnosis; bring images.'), why: [recW], pcp: `BI-RADS ${m.birads} mammogram in Korea ${m.date}: urgent breast imaging/biopsy referral.`, tests: [{ n: 'Diagnostic mammogram', cpt: '77066' }, { n: 'Breast US', cpt: '76641' }], icd: ['R92.8'], evidence: ['acr_birads'], cov: 'diag', hedis: null }));
    else if (m.birads === 0) add(x, Object.assign({}, base, { id: 'mammo_add', tier: 'now', weight: 220, title: T('유방 추가 영상 검사', 'Additional breast imaging'), plain: T('판독이 끝나지 않은 결과(BI-RADS 0)예요. 추가 촬영이나 초음파가 필요해요.', 'Incomplete read (BI-RADS 0) needs further imaging.'), why: [recW], pcp: 'BI-RADS 0 abroad: diagnostic mammogram and ultrasound.', tests: [{ n: 'Diagnostic mammogram', cpt: '77066' }, { n: 'Breast US', cpt: '76641' }], icd: ['R92.8'], evidence: ['acr_birads'], cov: 'diag', hedis: null }));
    else if (m.birads === 3) { const due = addMonths(dt, 6); add(x, Object.assign({}, base, { id: 'mammo_short', tier: due <= x.asOf ? 'now' : 'next', weight: 200, due: iso(due), title: T('유방 6개월 추적 검사', '6-month follow-up breast imaging'), plain: T('양성일 가능성이 높지만 6개월 뒤 다시 확인해야 하는 소견(BI-RADS 3)이에요.', 'Probably benign (BI-RADS 3); short-interval follow-up.'), why: [recW], pcp: `BI-RADS 3 in Korea ${m.date}: diagnostic follow-up imaging due ${iso(due)}.`, tests: [{ n: 'Diagnostic mammogram', cpt: '77065' }], icd: ['R92.8'], evidence: ['acr_birads'], cov: 'diag', hedis: null })); }
    else {
      const due = addMonths(dt, 24);
      add(x, Object.assign({}, base, due > x.asOf ? { id: 'mammo_done', tier: 'done', due: iso(due), source: 'record', title: T(`유방촬영 완료 (다음 ${fmtDate(due, 'ko')})`, `Mammogram up to date (next ${fmtDate(due, 'en')})`), plain: T('한국 결과가 정상이라 2년 뒤에 받으시면 돼요. 주치의께 기록을 요청하세요.', 'Normal in Korea; next in 2 years. Ask to have it recorded.'), why: [recW], pcp: `Screening mammogram in Korea ${m.date}, BI-RADS ${m.birads}. Please document (HEDIS BCS-E). Next due ${iso(due)}.`, evidence: ['uspstf_breast_2024'], cov: 'none' } : { id: 'mammo_due', tier: 'next', weight: 90, due: iso(due), title: T('유방촬영', 'Screening mammogram'), plain: T('2년이 지났어요.', 'Over 2 years since last.'), why: [recW], pcp: 'Screening mammogram due.', evidence: ['uspstf_breast_2024'], cov: 'prev0' }));
    }
    if (m.density === 'C' || m.density === 'D') add(x, { id: 'dense', rule: 'breast', domain: 'women', tier: 'info', title: T('치밀유방: 추가 검사는 의사와 상의', 'Dense breasts: discuss supplemental imaging'), plain: T('아시아계 여성은 치밀유방이 많아요. 미국은 추가 초음파나 MRI의 근거가 아직 부족하다고 보고, 개인 위험에 따라 정해요.', 'Common in Asian women. US evidence for supplemental imaging is insufficient; decide by personal risk.'), why: [recW], pcp: `Dense breasts (category ${m.density}) on Korean mammogram; discuss supplemental imaging per risk.`, evidence: ['uspstf_breast_2024', 'fda_density_2024'], std: null, cov: 'diag', grade: 'uspstf', icd: [] });
    log(x, 'breast', true, `record BI-RADS ${m.birads}`); return;
  }
  if (r && r.breastUs) add(x, Object.assign({}, base, { id: 'mammo_us_only', tier: 'next', weight: 110, title: T('유방촬영 필요 (초음파만 받으셨어요)', 'Mammogram needed (ultrasound only on record)'), plain: T('한국 검진의 유방 초음파는 미국에서 유방촬영을 대신하지 못해요.', 'Breast ultrasound abroad does not replace mammography.'), why: [why('record', '결과지에 유방 초음파만 있어요', 'Home record has breast ultrasound only')], pcp: 'Breast ultrasound only abroad; screening mammogram due.', evidence: ['uspstf_breast_2024'], cov: 'prev0' }));
  else {
    const ans = a.mammo;
    if (ans === 'lt2') add(x, Object.assign({}, base, { id: 'mammo_done', tier: 'done', title: T('유방촬영 최근 2년 안', 'Mammogram within 2 years'), plain: T('기록을 남겨 두면 다시 받지 않아도 돼요.', 'Record it to avoid repeat.'), why: [why('answer', '2년 안에 받으셨어요', 'Member reports within 2 years')], pcp: 'Mammogram within 2 years per member; obtain report.', evidence: ['uspstf_breast_2024'], cov: 'none', source: 'answers' }));
    else add(x, Object.assign({}, base, { id: 'mammo_due', tier: 'next', weight: 90, title: T('유방촬영', 'Screening mammogram'), plain: T('40~74세는 2년마다 받아요.', 'Every 2 years from 40 to 74.'), why: [why('age', `${x.ageY}세 여성`, `Woman, age ${x.ageY}`)], pcp: 'Screening mammogram due.', evidence: ['uspstf_breast_2024'], cov: 'prev0' }));
  }
  log(x, 'breast', true, 'age-based');
});

rule('cervix', { domain: 'women', name: T('자궁경부암 검진', 'Cervical screening'), evidence: ['uspstf_cervix_2024'] }, x => {
  if (x.sex !== 'F' || x.age < 21) { log(x, 'cervix', false, 'not applicable'); return; }
  const r = x.rec, a = x.a;
  const base = { rule: 'cervix', domain: 'women', std: 'cervix', grade: 'uspstf', icd: ['Z12.4'], hedis: 'CCS-E', evidence: ['uspstf_cervix_2024'] };
  if (a.cervix === 'hyst') { add(x, Object.assign({}, base, { id: 'cervix_stop', tier: 'done', title: T('자궁경부암 검사 필요 없음 (자궁 적출)', 'No cervical screening needed (hysterectomy)'), plain: T('자궁경부가 없으면 검사가 필요 없어요.', 'No cervix, no screening.'), why: [why('answer', '자궁 적출술을 받으셨어요', 'Hysterectomy')], pcp: 'Hysterectomy per member; confirm cervix removed and document (CCS-E exclusion).', cov: 'none' })); log(x, 'cervix', true, 'hysterectomy'); return; }
  if (x.age > 65) {
    if (a.cervix === 'adequate' || (r && r.pap && r.pap.result === 'neg' && a.cervix !== 'inadequate')) add(x, Object.assign({}, base, { id: 'cervix_stop', tier: 'done', title: T('자궁경부암 검사 이제 그만 받으셔도 돼요', 'Cervical screening can stop'), plain: T('65세가 넘고 그동안 정상이었다면 미국 기준으로 더 받지 않아요. 한국에서 2년마다 받던 검사를 계속할 필요는 없어요.', 'After 65 with adequate normal screening, stop. No need to continue the Korean 2-year schedule.'), why: [r && r.pap ? why('record', `${fmtDate(D(r.pap.date), 'ko')} 자궁경부 세포검사 음성`, `Cervical cytology negative ${r.pap.date} (Korea)`) : why('answer', '지난 10년 정기 검사 정상', 'Regular normal screening past 10 years'), why('age', `${x.ageY}세`, `Age ${x.ageY}`)], pcp: 'Age over 65 with adequate prior negative screening (Korean NCSP every 2 years); screening may stop. Please document results.', cov: 'none', diffNote: 'deescalate' }));
    else add(x, Object.assign({}, base, { id: 'cervix_catchup', tier: 'next', weight: 60, title: T('자궁경부암 검사 (마무리 검사)', 'Cervical screening to complete history'), plain: T('65세가 넘었지만 이전 검사가 충분하지 않으면 정상 결과가 확인될 때까지 받아요.', 'Without adequate prior screening, continue until criteria are met.'), why: [why('answer', '그동안 검사가 띄엄띄엄했어요', 'Irregular prior screening')], pcp: 'Over 65 without adequate prior screening: HPV-based screening until exit criteria met.', tests: [{ n: 'HPV test', cpt: '87624' }], cov: 'prev0' }));
    log(x, 'cervix', true, 'over 65'); return;
  }
  let last = null, hpv = false, src = null;
  if (r && r.pap) { last = D(r.pap.date); hpv = r.pap.hpv; src = 'record'; }
  else if (a.cervix) { const mm = { lt3: -24, '3to5': -48, gt5: null }[a.cervix]; if (mm != null) { last = addMonths(x.asOf, mm); src = 'answers'; } }
  const interval = x.age >= 30 ? (hpv ? 60 : 36) : 36;
  const due = last ? addMonths(last, interval) : x.asOf;
  if (r && r.pap && r.pap.result === 'abn') { add(x, Object.assign({}, base, { id: 'cervix_abn', tier: 'now', weight: 200, title: T('자궁경부 이상 소견 추적', 'Follow up abnormal cervical result'), plain: T('이상 소견은 HPV 검사나 질확대경 검사로 확인해요.', 'Needs HPV testing or colposcopy per ASCCP.'), why: [why('record', '결과지 자궁경부 세포검사 이상', 'Abnormal cytology abroad')], pcp: 'Abnormal cervical cytology abroad: manage per ASCCP risk-based guidelines.', cov: 'diag' })); return; }
  if (due > x.asOf) add(x, Object.assign({}, base, { id: 'cervix_done', tier: 'done', due: iso(due), source: src, title: T(`자궁경부암 검사 완료 (다음 ${fmtDate(due, 'ko')})`, `Cervical screening up to date (next ${fmtDate(due, 'en')})`), plain: T(x.age >= 30 ? '다음부터는 HPV 검사로 5년마다 받으면 돼요. 집에서 직접 채취하는 방법도 있어요.' : '3년마다 세포검사를 받아요.', x.age >= 30 ? 'Switch to HPV testing every 5 years; self-collection is an option.' : 'Cytology every 3 years.'), why: [src === 'record' ? why('record', `${fmtDate(last, 'ko')} 세포검사 음성`, `Cytology negative ${iso(last)} (Korea)`) : why('answer', '최근 검사를 받으셨어요', 'Recent screening')], pcp: `Cervical cytology ${iso(last)} negative${src === 'record' ? ' (Korea)' : ''}; please document. Next due ${iso(due)}${x.age >= 30 ? ' (primary HPV preferred)' : ''}.`, cov: 'none' }));
  else add(x, Object.assign({}, base, { id: 'cervix_due', tier: 'next', weight: 70, title: x.age >= 30 ? T('자궁경부암 HPV 검사', 'Cervical HPV test') : T('자궁경부 세포검사', 'Cervical cytology'), plain: x.age >= 30 ? T('HPV 검사는 5년마다면 충분하고, 병원에서 직접 채취하는 키트도 있어요.', 'HPV every 5 years; self-collection available.') : T('3년마다 받아요.', 'Every 3 years.'), why: [why('age', `${x.ageY}세 여성`, `Woman, age ${x.ageY}`)], pcp: 'Cervical screening due.', tests: [{ n: x.age >= 30 ? 'HPV test' : 'Pap', cpt: x.age >= 30 ? '87624' : '88175' }], cov: 'prev0' }));
  log(x, 'cervix', true, 'due ' + iso(due));
});

rule('lung', { domain: 'lung', name: T('폐암 검진', 'Lung screening'), evidence: ['uspstf_lung_2021', 'tw_lung_2022', 'uspstf_tobacco_2021'] }, x => {
  const sm = x.smoke;
  if (sm === 'current') add(x, { id: 'quit', rule: 'lung', domain: 'lung', tier: 'next', weight: 120, title: T('금연 지원 (상담과 약)', 'Quit-smoking support'), plain: T('금연 상담과 약은 보험으로 지원돼요. 한국어 금연 상담 전화(1-800-556-5564)도 있어요.', 'Counseling and medication are covered. Asian Smokers Quitline offers Korean, Chinese and Vietnamese (1-800-556-5564).'), why: [why('answer', '지금 담배를 피우세요', 'Current smoker')], pcp: 'Current smoker: cessation counseling and pharmacotherapy (USPSTF A).', tests: [], icd: ['F17.210'], evidence: ['uspstf_tobacco_2021'], std: 'quit', cov: 'prev0', grade: 'uspstf' });
  const eligible = ['current', 'former'].includes(sm) && x.packYears >= 20 && x.age >= 50 && x.age < 81 && (sm === 'current' || x.quitYears == null || x.quitYears <= 15);
  if (eligible) {
    const ldct = x.rec && x.rec.ldct;
    add(x, { id: 'ldct', rule: 'lung', domain: 'lung', tier: 'next', weight: 160, title: T('저선량 폐 CT (매년)', 'Annual low-dose lung CT'), plain: T(x.age >= 78 ? '미국 지침상 대상이지만 메디케어는 77세까지만 보장해요.' : '흡연량이 기준을 넘어 매년 저선량 CT를 받아요.', x.age >= 78 ? 'Eligible by USPSTF, but Medicare covers only to 77.' : 'Meets criteria for yearly LDCT.'), why: [why('answer', `약 ${x.packYears}갑년${sm === 'former' ? ', 끊은 지 ' + x.quitYears + '년' : ''}`, `About ${x.packYears} pack-years${sm === 'former' ? ', quit ' + x.quitYears + ' years ago' : ''}`), why('age', `${x.ageY}세`, `Age ${x.ageY}`)], pcp: `LDCT lung screening: ${x.packYears} pack-years, ${sm === 'current' ? 'current smoker' : 'quit ' + x.quitYears + ' years ago'}; shared decision-making visit.`, tests: [{ n: 'LDCT', cpt: '71271' }], icd: [sm === 'current' ? 'F17.210' : 'Z87.891'], evidence: ['uspstf_lung_2021'], std: 'ldct', cov: x.age >= 78 && x.plan === 'MA' ? 'notcov' : 'ldct', grade: 'uspstf' });
    log(x, 'lung', true, 'USPSTF eligible');
  }
  if (x.C.lungNeverSmoker && sm === 'never' && x.fh.has('lung')) {
    const ok = (x.sex === 'F' && x.age >= 40 && x.age < 75) || (x.sex === 'M' && x.age >= 45 && x.age < 75);
    if (ok) { add(x, { id: 'ldct_tw', rule: 'lung', domain: 'lung', tier: 'info', title: T('비흡연 폐암 가족력: 저선량 CT 상의', 'Never-smoker with family lung cancer: discuss LDCT'), plain: T('대만은 폐암 가족력이 있으면 담배를 안 피워도 저선량 CT를 해 줘요. 미국 지침에는 없어서 보험 적용이 어렵지만, 동아시아 비흡연 여성의 폐암은 실제로 많아 의사와 상의해 볼 만해요.', 'Taiwan screens never-smokers with family history; US guidelines do not, so coverage is unlikely. Worth discussing.'), why: [why('birth', '대만 국가 검진 기준에 해당', 'Meets Taiwan national program criteria'), why('family', '가족 중 폐암', 'First-degree relative with lung cancer')], pcp: 'Never-smoker with first-degree family history of lung cancer; meets Taiwan national LDCT criteria. Not USPSTF-eligible; discuss.', tests: [{ n: 'LDCT', cpt: '71271' }], icd: ['Z80.1'], evidence: ['tw_lung_2022'], std: null, cov: 'notcov', grade: 'program' }); log(x, 'lung', true, 'Taiwan criteria'); }
  }
  if (x.sex === 'M' && x.age >= 65 && x.age < 76 && ['current', 'former'].includes(sm)) add(x, { id: 'aaa', rule: 'lung', domain: 'heart', tier: 'next', weight: 70, title: T('복부 대동맥류 초음파 (평생 1회)', 'One-time abdominal aortic aneurysm ultrasound'), plain: T('담배를 피운 적 있는 65~75세 남성은 한 번 받아요.', 'Once for men 65 to 75 who ever smoked.'), why: [why('answer', '흡연 경험', 'Ever smoked'), why('age', `${x.ageY}세 남성`, `Man, age ${x.ageY}`)], pcp: 'One-time AAA ultrasound (USPSTF B).', tests: [{ n: 'AAA US', cpt: '76706' }], icd: ['Z13.6'], evidence: ['uspstf_aaa_2019'], std: 'aaa', cov: 'prev0', grade: 'uspstf' });
  if (!eligible) log(x, 'lung', false, `not USPSTF eligible (smoke ${sm}, ${x.packYears} PY)`);
});

rule('diabetes', { domain: 'metabolic', name: T('당뇨', 'Diabetes'), evidence: ['ada_2025', 'uspstf_dm_2021', 'cms_mdpp'] }, x => {
  const r = x.rec, a = x.a;
  const a1c = r ? r.labs.a1c : null, fpg = r ? r.labs.fpg : null;
  const asianCut = x.C.asian ? x.P.bmiAsian : 25;
  const bmiW = x.bmi ? why(x.rec ? 'record' : 'answer', `BMI ${x.bmi}${x.C.asian ? ' (아시아계 기준 23 이상이면 과체중)' : ''}`, `BMI ${x.bmi}${x.C.asian ? ' (Asian cut-off 23)' : ''}`) : null;
  const base = { rule: 'diabetes', domain: 'metabolic', std: 'dm', grade: 'guideline', evidence: ['ada_2025', 'uspstf_dm_2021'] };
  if (a.dm === 'dm') { add(x, Object.assign({}, base, { id: 'dm_known', tier: 'info', title: T('당뇨 관리 프로그램 연결', 'Diabetes management'), plain: T('당화혈색소, 눈, 콩팥, 발 검사를 정기적으로 챙겨요.', 'Track A1c, eye, kidney and foot exams.'), why: [why('answer', '당뇨 진단', 'Known diabetes')], pcp: 'Known diabetes; confirm care gaps (A1c, retinal exam, UACR).', cov: 'visit', std: null })); log(x, 'diabetes', true, 'known'); return; }
  if ((a1c != null && a1c >= 6.5) || (fpg != null && fpg >= 126)) { add(x, Object.assign({}, base, { id: 'dm_confirm', tier: 'now', weight: 220, title: T('당뇨 확진 검사', 'Confirm diabetes'), plain: T('한국 검진 수치가 당뇨 범위예요. 한 번 더 검사해 확진하고 치료를 시작해요.', 'Korean values in diabetes range; repeat to confirm and start care.'), why: [why('record', `당화혈색소 ${a1c ?? '-'}%, 공복혈당 ${fpg ?? '-'}`, `A1c ${a1c ?? '-'}%, FPG ${fpg ?? '-'} (Korea)`)], pcp: `Diabetes-range values on Korean checkup (A1c ${a1c}, FPG ${fpg}): confirm with repeat A1c.`, tests: [{ n: 'HbA1c', cpt: '83036' }], icd: ['R73.9'], cov: 'lab' })); log(x, 'diabetes', true, 'diabetes range'); return; }
  const pre = (a1c != null && a1c >= 5.7) || (fpg != null && fpg >= 100) || a.dm === 'pre';
  if (pre) {
    const mdpp = x.plan === 'MA' && x.bmi != null && x.bmi >= (x.C.asian ? 23 : 25) && ((a1c != null && a1c >= 5.7 && a1c <= 6.4) || (fpg != null && fpg >= 110 && fpg <= 125));
    const stdMiss = x.bmi != null && x.bmi < 25 && x.C.asian;
    add(x, Object.assign({}, base, { id: 'predm', tier: 'next', weight: 140 + (stdMiss ? 30 : 0),
      title: mdpp ? T('당뇨 전단계: 무료 예방 프로그램과 매년 재검', 'Prediabetes: free prevention program and yearly A1c') : T('당뇨 전단계: 매년 재검', 'Prediabetes: yearly A1c'),
      plain: T((mdpp ? '메디케어 당뇨 예방 프로그램(1년, 무료)에 들어가실 수 있어요. 아시아계는 BMI 23부터 대상이에요. ' : '') + '1년마다 당화혈색소를 다시 재요. 체중 5~7%만 줄여도 당뇨로 가는 위험이 절반 가까이 줄어요.', (mdpp ? 'Eligible for the free Medicare Diabetes Prevention Program (Asian BMI cut-off 23). ' : '') + 'Recheck A1c yearly; 5 to 7% weight loss cuts progression substantially.'),
      why: [r ? why('record', `당화혈색소 ${a1c ?? '-'}%, 공복혈당 ${fpg ?? '-'} (당뇨 전단계)`, `A1c ${a1c ?? '-'}%, FPG ${fpg ?? '-'} on Korean checkup`) : why('answer', '당뇨 전단계라고 들으셨어요', 'Member-reported prediabetes')].concat(bmiW ? [bmiW] : []),
      pcp: `Prediabetes on Korean checkup (A1c ${a1c ?? 'n/a'}%, FPG ${fpg ?? 'n/a'}).${mdpp ? ` Eligible for MDPP (BMI ${x.bmi}, Asian threshold 23).` : ''} Repeat A1c annually.`,
      tests: [{ n: 'HbA1c', cpt: '83036' }].concat(mdpp ? [{ n: 'MDPP', cpt: 'G9873' }] : []), icd: ['R73.03'], evidence: ['ada_2025'].concat(mdpp ? ['cms_mdpp'] : []), cov: mdpp ? 'mdpp' : 'lab' }));
    log(x, 'diabetes', true, `prediabetes; MDPP ${mdpp}`); return;
  }
  if (a1c != null || fpg != null) { const due = addMonths(D(r.date), 36); add(x, Object.assign({}, base, { id: 'dm_done', tier: 'done', due: iso(due), source: 'record', title: T('혈당 정상', 'Glucose normal'), plain: T('3년 뒤 다시 재요.', 'Recheck in 3 years.'), why: [why('record', `당화혈색소 ${a1c ?? '-'}%, 공복혈당 ${fpg ?? '-'}`, `A1c ${a1c ?? '-'}%, FPG ${fpg ?? '-'}`)], pcp: `Normal glucose on Korean checkup ${r.date}.`, cov: 'none' })); log(x, 'diabetes', true, 'normal'); return; }
  const adaEligible = x.age >= 35 || (x.bmi != null && x.bmi >= asianCut);
  if (!adaEligible) { log(x, 'diabetes', false, 'under 35 and BMI below threshold'); return; }
  const stdMiss = x.C.asian && x.bmi != null && x.bmi >= 23 && x.bmi < 25 && x.age >= 35 && x.age <= 70;
  add(x, Object.assign({}, base, { id: 'dm_screen', tier: 'next', weight: 90 + (stdMiss ? 40 : 0) + (x.fh.has('dm') ? 20 : 0), title: T('당뇨 검사 (당화혈색소)', 'Diabetes screening (A1c)'), plain: (x.C.asian && x.bmi != null && x.bmi < 23) ? T('35세가 넘으면 체중과 관계없이 3년마다 검사해요. 아시아계는 마른 체형이어도 당뇨가 잘 생겨요.', 'From 35, test every 3 years regardless of weight; Asian Americans develop diabetes at lower weight.') : T(x.C.asian ? '아시아계는 마른 체형이어도 당뇨가 잘 생겨요. 미국 일반 기준(BMI 25)보다 낮은 BMI 23부터 검사해요.' : '3년마다 검사해요.', x.C.asian ? 'Asian Americans develop diabetes at lower weight; test from BMI 23, not 25.' : 'Every 3 years.'), why: [bmiW, x.fh.has('dm') ? why('family', '가족 중 당뇨', 'Family history of diabetes') : null, why('age', `${x.ageY}세`, `Age ${x.ageY}`)].filter(Boolean), pcp: `Diabetes screening (ADA: Asian American BMI threshold 23${x.bmi ? ', BMI ' + x.bmi : ''}).`, tests: [{ n: 'HbA1c', cpt: '83036' }], icd: ['Z13.1'], cov: 'prev0' }));
  log(x, 'diabetes', true, 'screen');
});

rule('lipids', { domain: 'heart', name: T('콜레스테롤', 'Cholesterol'), evidence: ['acc_aha_2018', 'uspstf_statin_2022', 'goff_pce_2013'] }, x => {
  const r = x.rec;
  const base = { rule: 'lipids', domain: 'heart', std: 'statin', grade: 'guideline' };
  if (x.C.southAsian) add(x, { id: 'lpa', rule: 'lipids', domain: 'heart', tier: 'next', weight: 70, title: T('지단백(a) 평생 1회 검사', 'Lipoprotein(a), once'), plain: T('남아시아계는 심장병 위험이 높아 지단백(a)를 한 번 재서 위험을 더 정확히 봐요.', 'South Asian ancestry is a risk enhancer; a one-time Lp(a) refines risk.'), why: [why('birth', '남아시아계는 미국 콜레스테롤 지침의 위험 증가 요인', 'South Asian ancestry is an ACC/AHA risk enhancer')], pcp: 'South Asian ancestry (risk enhancer): one-time Lp(a).', tests: [{ n: 'Lp(a)', cpt: '83695' }], icd: ['Z13.220'], evidence: ['acc_aha_2018'], std: null, cov: 'lab', grade: 'guideline' });
  if (!r || r.labs.ldl == null) {
    if (x.age >= 40 && x.age <= 75) add(x, Object.assign({}, base, { id: 'lipid_panel', tier: 'routine', weight: 40, title: T('콜레스테롤 검사', 'Lipid panel'), plain: T('10년 심혈관 위험을 계산하는 데 필요해요.', 'Needed to calculate 10-year risk.'), why: [why('age', `${x.ageY}세`, `Age ${x.ageY}`)], pcp: 'Lipid panel and 10-year ASCVD risk.', tests: [{ n: 'Lipid panel', cpt: '80061' }], icd: ['Z13.220'], evidence: ['uspstf_statin_2022'], cov: 'prev0' }));
    log(x, 'lipids', false, 'no lab values'); return;
  }
  const L = r.labs, M = r.meas;
  if (L.ldl >= 190) { add(x, Object.assign({}, base, { id: 'ldl190', tier: 'now', weight: 230, title: T('LDL 190 이상: 고강도 스타틴 상의', 'LDL 190+: high-intensity statin'), plain: T('위험 계산 없이 바로 치료를 시작하는 수치예요. 가족성 고콜레스테롤혈증도 확인해요.', 'Treat without risk calculation; evaluate for familial hypercholesterolemia.'), why: [why('record', `LDL ${L.ldl}`, `LDL ${L.ldl} (Korea)`)], pcp: `LDL ${L.ldl} on Korean checkup: high-intensity statin, evaluate FH.`, icd: ['E78.01'], evidence: ['acc_aha_2018'], cov: 'rx' })); log(x, 'lipids', true, 'LDL190'); return; }
  if (x.age < 40 || x.age > 75) { log(x, 'lipids', false, 'outside 40 to 75'); return; }
  const diabetes = x.a.dm === 'dm' || (L.a1c >= 6.5);
  const risk = pce({ age: x.ageY, sex: x.sex, tc: L.tc, hdl: L.hdl, sbp: M.sbp, bpTreated: false, smoker: x.smoke === 'current', diabetes });
  if (risk == null) { log(x, 'lipids', false, 'insufficient values'); return; }
  const pct = (Math.round(risk * 1000) / 10).toFixed(1);
  const rf = [L.ldl >= 130 || L.hdl < 40 ? 'dyslipidemia' : null, diabetes ? 'diabetes' : null, M.sbp >= 130 ? 'hypertension' : null, x.smoke === 'current' ? 'smoking' : null].filter(Boolean);
  const enh = [L.ldl >= 160 ? T('LDL 160 이상', 'LDL 160+') : null, x.fh.has('cvd') ? T('조기 심혈관질환 가족력', 'premature ASCVD in family') : null, x.C.southAsian ? T('남아시아계', 'South Asian ancestry') : null].filter(Boolean);
  const rw = why('record', `한국 검진 수치로 계산한 10년 심혈관 위험 ${pct}% (총콜레스테롤 ${L.tc}, HDL ${L.hdl}, LDL ${L.ldl}, 수축기 혈압 ${M.sbp})`, `10-year ASCVD risk ${pct}% from Korean values (TC ${L.tc}, HDL ${L.hdl}, LDL ${L.ldl}, SBP ${M.sbp})`);
  const east = why('birth', '동아시아계는 이 계산식이 위험을 약간 높게 볼 수 있어요', 'PCE may overestimate risk in East Asian adults');
  if (risk >= 0.10 && rf.length) add(x, Object.assign({}, base, { id: 'statin', tier: 'next', weight: 150, title: T(`스타틴 상의 (10년 위험 ${pct}%)`, `Discuss statin (10-year risk ${pct}%)`), plain: T('심장병, 뇌졸중을 예방하는 콜레스테롤 약을 의사와 상의해요. 미국 기준(10% 이상)에 해당해요.', 'Meets the USPSTF threshold for a preventive statin.'), why: [rw].concat(x.C.east ? [east] : []), pcp: `10-year ASCVD risk ${pct}% (PCE, Korean labs) with ${rf.join(', ')}: discuss moderate-intensity statin (USPSTF B).`, icd: ['E78.00'], evidence: ['uspstf_statin_2022', 'goff_pce_2013'], cov: 'rx' }));
  else if (risk >= 0.075) add(x, Object.assign({}, base, { id: 'statin_discuss', tier: 'next', weight: 90, title: T(`스타틴 여부 상의 (10년 위험 ${pct}%)`, `Statin discussion (10-year risk ${pct}%)`), plain: T('중간 위험이에요. 위험 증가 요인을 함께 보고 결정해요.', 'Intermediate risk; decide with risk enhancers.'), why: [rw].concat(enh.map(e => why('record', e.ko, e.en))), pcp: `Intermediate risk ${pct}%${enh.length ? '; enhancers: ' + enh.map(e => e.en).join(', ') : ''}. Consider CAC if uncertain.`, icd: ['E78.00'], evidence: ['acc_aha_2018', 'goff_pce_2013'], cov: 'rx' }));
  else add(x, Object.assign({}, base, { id: 'lipid_ok', tier: 'done', title: T(`심혈관 위험 낮음 (${pct}%)`, `Low cardiovascular risk (${pct}%)`), plain: T('지금은 약이 필요 없어요. 4~6년마다 다시 계산해요.', 'No statin now; reassess every 4 to 6 years.'), why: [rw], pcp: `10-year risk ${pct}%.`, evidence: ['goff_pce_2013'], cov: 'none', source: 'record' }));
  log(x, 'lipids', true, `PCE ${pct}%`);
});

rule('bp_kidney_blood', { domain: 'heart', name: T('혈압, 신장, 빈혈', 'BP, kidney, anemia'), evidence: ['kdigo_2024', 'aga_ida_2020'] }, x => {
  const r = x.rec; if (!r) { log(x, 'bp_kidney_blood', false, 'no record'); return; }
  const M = r.meas, L = r.labs;
  if (M.sbp >= 160 || M.dbp >= 100) add(x, { id: 'bp_high', rule: 'bp_kidney_blood', domain: 'heart', tier: 'now', weight: 200, title: T('혈압이 많이 높아요: 빠른 진료', 'Severely elevated BP: prompt visit'), plain: T('미국 진료에서 다시 재고 치료를 시작해요.', 'Recheck and treat.'), why: [why('record', `혈압 ${M.sbp}/${M.dbp}`, `BP ${M.sbp}/${M.dbp}`)], pcp: `BP ${M.sbp}/${M.dbp} abroad.`, icd: ['R03.0'], evidence: [], std: 'bp', cov: 'visit', grade: 'guideline' });
  else if (M.sbp >= 140 || M.dbp >= 90) add(x, { id: 'bp_confirm', rule: 'bp_kidney_blood', domain: 'heart', tier: 'next', weight: 90, title: T('고혈압 확인 (가정 혈압)', 'Confirm hypertension with home BP'), plain: T('집에서 1주일 아침저녁으로 재서 가져가세요.', 'Bring a week of home readings.'), why: [why('record', `혈압 ${M.sbp}/${M.dbp}`, `BP ${M.sbp}/${M.dbp}`)], pcp: `BP ${M.sbp}/${M.dbp} abroad; confirm with HBPM/ABPM.`, icd: ['R03.0'], evidence: [], std: 'bp', cov: 'visit', grade: 'guideline' });
  if ((L.egfr != null && L.egfr < 60) || (L.uprot && L.uprot !== 'neg')) add(x, { id: 'ckd', rule: 'bp_kidney_blood', domain: 'metabolic', tier: 'next', weight: 110, title: T('신장 기능 재검 (소변 알부민 포함)', 'Kidney recheck with urine albumin'), plain: T('신장 수치를 다시 확인하고 소변 알부민을 함께 재요.', 'Repeat eGFR and add urine albumin-to-creatinine ratio.'), why: [why('record', `eGFR ${L.egfr ?? '-'}, 요단백 ${L.uprot ?? '-'}`, `eGFR ${L.egfr ?? '-'}, urine protein ${L.uprot ?? '-'}`)], pcp: 'Reduced eGFR or proteinuria abroad: repeat eGFR and UACR (KDIGO).', tests: [{ n: 'Creatinine', cpt: '82565' }, { n: 'UACR', cpt: '82043' }], icd: ['R80.9'], evidence: ['kdigo_2024'], std: null, cov: 'lab', grade: 'guideline' });
  const low = x.sex === 'F' ? 12 : 13;
  if (L.hb != null && L.hb < low) add(x, { id: 'anemia', rule: 'bp_kidney_blood', domain: 'stomach', tier: 'next', weight: 130, title: T('빈혈 원인 검사', 'Evaluate anemia'), plain: T('철분 부족이면 위, 대장 출혈이나 헬리코박터가 원인일 수 있어 확인해요.', 'If iron deficient, look for GI blood loss and H. pylori.'), why: [why('record', `혈색소 ${L.hb}`, `Hemoglobin ${L.hb}`)], pcp: `Hb ${L.hb} abroad: CBC, ferritin; if IDA, bidirectional endoscopy and H. pylori testing (AGA 2020).`, tests: [{ n: 'CBC', cpt: '85027' }, { n: 'Ferritin', cpt: '82728' }], icd: ['D64.9'], evidence: ['aga_ida_2020'], std: null, cov: 'lab', grade: 'guideline' });
  log(x, 'bp_kidney_blood', true, 'record values reviewed');
});

rule('thyroid', { domain: 'thyroid', name: T('갑상선 결절', 'Thyroid nodule'), evidence: ['uspstf_thyroid_2017', 'acr_tirads_2017'] }, x => {
  const t = x.rec && x.rec.thyroid;
  if (!t) { log(x, 'thyroid', false, 'no thyroid finding'); return; }
  const low = (t.ktirads == null || t.ktirads <= 3) && t.sizeCm != null && t.sizeCm < 1.5;
  const w = why('record', `${fmtDate(D(t.date || x.rec.date), 'ko')} 갑상선 결절 ${t.sizeCm}cm${t.ktirads ? ', K-TIRADS ' + t.ktirads : ''}`, `Thyroid nodule ${t.sizeCm} cm${t.ktirads ? ', K-TIRADS ' + t.ktirads : ''} (Korea)`);
  if (low) add(x, { id: 'thyroid_ok', rule: 'thyroid', domain: 'thyroid', tier: 'done', title: T('갑상선 결절: 추가 검사 필요 없음', 'Thyroid nodule: no further workup'), plain: T('크기와 모양이 저위험이라 미국 기준으로 조직검사나 추적 초음파가 필요 없어요. 미국은 증상 없는 갑상선 초음파 검진 자체를 권하지 않아요.', 'Low-suspicion and under 1.5 cm: no FNA or follow-up by ACR TI-RADS. The US recommends against thyroid ultrasound screening.'), why: [w], pcp: `Incidental thyroid nodule on Korean screening US (${t.sizeCm} cm, K-TIRADS ${t.ktirads}): below ACR TI-RADS follow-up thresholds; no further imaging suggested.`, icd: ['E04.1'], evidence: ['acr_tirads_2017', 'uspstf_thyroid_2017'], std: null, cov: 'none', grade: 'guideline', diffNote: 'deescalate', source: 'record' });
  else add(x, { id: 'thyroid_review', rule: 'thyroid', domain: 'thyroid', tier: 'next', weight: 100, title: T('갑상선 결절: 미국 기준으로 재평가', 'Thyroid nodule: re-evaluate by ACR TI-RADS'), plain: T('초음파 판독지를 가져가 미국 기준으로 다시 평가받으세요.', 'Bring the report for ACR TI-RADS review.'), why: [w], pcp: `Thyroid nodule ${t.sizeCm} cm, K-TIRADS ${t.ktirads}: review per ACR TI-RADS.`, tests: [{ n: 'Thyroid US', cpt: '76536' }], icd: ['E04.1'], evidence: ['acr_tirads_2017'], std: null, cov: 'diag', grade: 'guideline' });
  log(x, 'thyroid', true, low ? 'de-escalate' : 'review');
});

rule('bone', { domain: 'women', name: T('골밀도', 'Bone density'), evidence: ['uspstf_osteo_2025'] }, x => {
  if (x.sex !== 'F' || x.age < 65) { log(x, 'bone', false, 'not in USPSTF B group'); return; }
  const d = x.rec && x.rec.dxa;
  const base = { rule: 'bone', domain: 'women', std: 'dxa', grade: 'uspstf', tests: [{ n: 'DXA', cpt: '77080' }], icd: ['Z13.820'], evidence: ['uspstf_osteo_2025'] };
  if (d && d.t != null) {
    const w = why('record', `${fmtDate(D(d.date), 'ko')} 골밀도 T-score ${d.t}`, `DXA T-score ${d.t} (${d.date}, Korea)`);
    if (d.t <= -2.5) add(x, Object.assign({}, base, { id: 'osteo_tx', tier: 'next', weight: 150, title: T('골다공증 치료 상의', 'Discuss osteoporosis treatment'), plain: T('골다공증 범위예요. 골절 예방 약을 상의해요.', 'Osteoporosis range; discuss treatment.'), why: [w], pcp: `T-score ${d.t} on Korean DXA: osteoporosis; discuss pharmacotherapy.`, icd: ['M81.0'], cov: 'rx' }));
    else if (d.t < -1) { const due = addMonths(D(d.date), 24); add(x, Object.assign({}, base, { id: 'osteo_frax', tier: due <= x.asOf ? 'next' : 'routine', weight: 80, due: iso(due), title: T('골감소증: 골절 위험(FRAX) 계산', 'Osteopenia: calculate FRAX'), plain: T('골감소증이에요. 10년 골절 위험을 계산해 약이 필요한지 정하고, 2년 뒤 다시 재요.', 'Osteopenia: FRAX decides on treatment; repeat DXA in about 2 years.'), why: [w], pcp: `Osteopenia (T ${d.t}) on Korean DXA ${d.date}: FRAX; repeat DXA ${iso(due)}.`, icd: ['M85.80'], cov: 'prev0', source: 'record' })); }
    else add(x, Object.assign({}, base, { id: 'dxa_done', tier: 'done', title: T('골밀도 정상', 'Bone density normal'), plain: T('정상이에요.', 'Normal.'), why: [w], pcp: 'Normal DXA abroad.', cov: 'none', source: 'record' }));
    log(x, 'bone', true, `T ${d.t}`); return;
  }
  add(x, Object.assign({}, base, { id: 'dxa', tier: 'next', weight: 80, title: T('골밀도 검사', 'Bone density scan'), plain: T('65세 이상 여성은 골밀도 검사를 받아요. 아시아계 여성은 체구가 작아 골다공증이 흔해요.', 'Women 65+; Asian women have higher osteoporosis risk.'), why: [why('age', `${x.ageY}세 여성`, `Woman, age ${x.ageY}`)], pcp: 'DXA screening (USPSTF B).', cov: 'prev0' }));
  log(x, 'bone', true, 'screen');
});

rule('tb', { domain: 'infection', name: T('잠복결핵', 'Latent TB'), evidence: ['uspstf_ltbi_2023', 'cdph_tb_ra', 'cdc_tb_2024'] }, x => {
  const C = x.C, a = x.a;
  if (C.code === 'OTHER' || C.tb.rate == null) { log(x, 'tb', false, 'no country data'); return; }
  const base = { rule: 'tb', domain: 'infection', std: null, grade: 'uspstf', icd: ['Z11.7'], evidence: ['uspstf_ltbi_2023', 'cdph_tb_ra', 'cdc_tb_2024', 'kr_ari', 'kr_hcw_igra'] };
  if (a.tb === 'neg' || a.tb === 'pos_treated') { add(x, Object.assign({}, base, { id: 'tb_done', tier: 'done', title: a.tb === 'neg' ? T('결핵 혈액검사 음성', 'TB blood test negative') : T('잠복결핵 치료 완료', 'Latent TB treated'), plain: T('새로운 노출이 없으면 다시 받을 필요 없어요.', 'No repeat unless new exposure.'), why: [why('answer', a.tb === 'neg' ? '음성이었어요' : '치료를 받으셨어요', a.tb === 'neg' ? 'Prior IGRA negative' : 'Prior LTBI treatment')], pcp: a.tb === 'neg' ? 'Prior IGRA negative (immigration exam); please document.' : 'Prior LTBI treatment; document.', cov: 'none' })); log(x, 'tb', true, 'done'); return; }
  const prog = [x.a.dm === 'dm' || (x.rec && x.rec.labs.a1c >= 6.5) ? T('당뇨', 'diabetes') : null, x.smoke === 'current' ? T('흡연', 'smoking') : null, x.rec && x.rec.cxr && x.rec.cxr.oldTb ? T('흉부 X선 결핵 흔적', 'fibrotic CXR') : null].filter(Boolean);
  const cw = why('birth', `${C.name.ko} 결핵 발생률 10만 명당 ${C.tb.rate}명 (${C.tb.year}), 미국 ${US_BASE.tbRate}명`, `${C.name.en} TB incidence ${C.tb.rate} per 100k (${C.tb.year}) vs US ${US_BASE.tbRate}`);
  if (a.tb === 'pos_untreated') { add(x, Object.assign({}, base, { id: 'ltbi_tx', tier: 'now', weight: 210, title: T('잠복결핵 치료', 'Treat latent TB'), plain: T('양성인데 치료를 안 하셨다면, 흉부 X선으로 활동성이 아닌지 확인하고 3~4개월 약으로 치료해요.', 'Rule out active TB with chest X-ray, then a 3 to 4 month regimen.'), why: [why('answer', '양성인데 치료를 안 하셨어요', 'Positive, untreated'), cw].concat(prog.map(p => why('answer', p.ko, p.en))), pcp: 'Positive IGRA without treatment: chest X-ray, then short-course LTBI regimen (3HP or 4R).', tests: [{ n: 'Chest X-ray', cpt: '71046' }], icd: ['R76.11'], cov: 'diag' })); log(x, 'tb', true, 'untreated LTBI'); return; }
  const lowNow = C.tb.lowNow;
  const recent = x.p.arrivalYear && (x.asOf.getUTCFullYear() - x.p.arrivalYear) <= 5;
  const L = x.risk.ltbi;
  const pp = L ? L.prior : 0.2;
  // USPSTF floor: everyone born in an elevated-rate country is offered a test; probability sets the priority
  let tier = (prog.length || recent || pp >= x.P.ltbiNextP) ? 'next' : 'routine';
  let weight = 40 + Math.round(pp * 200) + prog.length * 40 + (recent ? 30 : 0);
  if (recent) prog.push(T('미국 이주 5년 이내', 'arrived within 5 years'));
  const progTag = p => (p.en === 'fibrotic CXR' ? 'record' : 'answer');
  if (x.rec && x.rec.cxr && x.rec.cxr.oldTb) { tier = 'now'; weight = 200; }
  const extra = lowNow ? [why('cohort', `일본은 2021년부터 결핵 저발생국이지만, ${x.p.birthYear}년생은 발생률이 높던 시기를 일본에서 보냈어요`, `Japan is low-incidence since 2021, but a ${x.p.birthYear} birth cohort lived through high-incidence decades`)] : [];
  add(x, Object.assign({}, base, { id: 'igra', tier, weight,
    title: T('잠복결핵 혈액검사 (IGRA)', 'Latent TB blood test (IGRA)'),
    plain: T('몸속에 잠든 결핵균이 있는지 보는 혈액검사예요. 양성이면 3~4개월 약으로 나중에 결핵이 되는 것을 막아요. 미국 결핵 환자의 4분의 3이 해외 출생자예요.', 'A blood test for dormant TB. Treating it prevents future disease. About three quarters of US TB cases are in people born abroad.'),
    risk: { k: 'ltbi', p: pp },
    why: (L ? [why('model', `잠복결핵 가능성 ${Math.round(pp * 100)}% (${C.name.ko}에서 산 ${L.years}년 동안의 연간 감염 위험 누적)`, `Latent TB probability ${Math.round(pp * 100)}% (annual infection risk summed over ${L.years} years in ${C.name.en})`)] : []).concat([cw]).concat(extra).concat(prog.map(p => why(progTag(p), `결핵 활성화 위험 요인: ${p.ko}`, `Progression risk: ${p.en}`))).concat(x.p.arrivalYear && x.p.arrivalYear < 2019 ? [why('answer', `${x.p.arrivalYear}년 이민 당시에는 혈액검사(IGRA)가 표준이 아니었어요`, `Arrived ${x.p.arrivalYear}, before IGRA became standard at immigration exams (2018)`)] : []),
    pcp: `LTBI screening with IGRA: born in ${C.name.en}, ${L ? L.years + ' years of exposure, estimated LTBI probability ' + Math.round(pp * 100) + '%' : 'TB incidence ' + C.tb.rate + '/100k'}${prog.length ? '; progression risk: ' + prog.map(p => p.en).join(', ') : ''}. USPSTF B.`,
    tests: [{ n: 'IGRA', cpt: '86480' }], cov: 'ltbi', program: 'ltbi' }));
  log(x, 'tb', true, `IGRA ${tier}; P(LTBI) ${Math.round(pp * 100)}%`);
});

rule('chagas', { domain: 'infection', name: T('샤가스병', 'Chagas disease'), evidence: ['forsyth_chagas_2022'] }, x => {
  if (!x.C.chagas) { log(x, 'chagas', false, 'not endemic'); return; }
  const pri = x.sex === 'F' && x.age < x.P.chagasPriorityMaxAge;
  add(x, { id: 'chagas', rule: 'chagas', domain: 'infection', tier: pri ? 'next' : 'routine', weight: pri ? 110 : 40, title: T('샤가스병 혈액검사 (평생 1회)', 'Chagas disease blood test (once)'), plain: T('멕시코, 중남미 출생자는 증상 없이 심장에 영향을 주는 샤가스병을 한 번 확인해요.', 'People born in Mexico and Latin America should be tested once; it can silently affect the heart.'), why: [why('birth', `${x.C.name.ko} 출생`, `Born in ${x.C.name.en}`)].concat(pri ? [why('age', '가임기 여성은 아기에게 옮길 수 있어 우선 검사', 'Reproductive-age women prioritized (congenital transmission)')] : []), pcp: 'Born in an endemic country: T. cruzi IgG serology (two assays) per 2022 US recommendations.', tests: [{ n: 'T. cruzi IgG', cpt: '86753' }], icd: ['Z11.6'], evidence: ['forsyth_chagas_2022'], std: null, cov: 'lab', grade: 'guideline' });
  log(x, 'chagas', true, pri ? 'priority' : 'routine');
});

rule('panc', { domain: 'pancreas', name: T('췌장암', 'Pancreatic cancer'), evidence: ['uspstf_panc_2019', 'aga_panc_2020', 'caps_2020'] }, x => {
  if (!x.fh.has('panc')) { log(x, 'panc', false, 'no pancreatic cancer family history: average risk, USPSTF D'); return; }
  add(x, { id: 'panc_hr', rule: 'panc', domain: 'pancreas', tier: 'info', title: T('췌장암 가족력: 유전 상담과 고위험 검진 상의', 'Pancreatic cancer in the family: genetic counseling and high-risk surveillance'), plain: T('직계 가족 중 췌장암이 있으면 먼저 유전 상담과 유전자 검사를 권해요. 직계 가족 2명 이상이거나 유전자 변이가 있으면 50세(또는 가족이 진단받은 나이보다 10년 일찍)부터 매년 MRI나 내시경 초음파로 감시해요.', 'With a first-degree relative, genetic counseling and germline testing come first. With two or more relatives or a predisposing variant, yearly MRI or EUS from 50 (or 10 years before the youngest diagnosis).'), why: [why('family', '직계 가족 췌장암', 'First-degree relative with pancreatic cancer')], pcp: 'First-degree family history of pancreatic cancer: refer for genetic counseling and germline testing; if criteria met (2+ FDR or pathogenic variant), enroll in high-risk surveillance (annual MRI/MRCP or EUS) per AGA 2020 and CAPS 2020.', tests: [{ n: 'Genetic counseling', cpt: '96040' }], icd: ['Z80.0'], evidence: ['aga_panc_2020', 'caps_2020', 'uspstf_panc_2019'], std: null, cov: 'visit', grade: 'guideline' });
  log(x, 'panc', true, 'family history');
});

rule('npc', { domain: 'ent', name: T('비인두암', 'Nasopharyngeal cancer'), evidence: ['lam_npc_2023', 'liu_npc_fh'] }, x => {
  const south = (x.C.code === 'CN' && ['south'].includes(x.a.cnRegion)) || x.C.code === 'VN' || x.C.code === 'TW';
  if (!x.fh.has('npc') || !south) { log(x, 'npc', false, 'no NPC family history in endemic group'); return; }
  add(x, { id: 'npc', rule: 'npc', domain: 'ent', tier: 'info', title: T('비인두암 가족력: 이비인후과 진찰과 EBV 혈액검사 상의', 'NPC family history: discuss ENT exam and EBV serology'), plain: T('중국 남부 출신이고 가족 중 비인두암이 있으면 위험이 4배 이상 높아요. 미국 지침은 없지만 코피, 한쪽 귀 먹먹함, 목 멍울이 있으면 바로 이비인후과에 가세요.', 'Risk is over 4-fold with an affected relative from an endemic region. No US guideline; report nosebleeds, one-sided ear fullness or neck lumps promptly.'), why: [why('birth', '비인두암 고발생 지역 출신', 'From an NPC-endemic region'), why('family', '1촌 가족 비인두암 (위험 4.6배)', 'First-degree relative with NPC (OR 4.6)')], pcp: 'Endemic-region origin with first-degree family history of NPC: consider ENT nasal endoscopy and EBV serology; not covered as screening in US.', tests: [{ n: 'EBV VCA IgA', cpt: '86665' }], icd: ['Z80.8'], evidence: ['lam_npc_2023', 'liu_npc_fh'], std: null, cov: 'notcov', grade: 'practice' });
  log(x, 'npc', true, 'discuss');
});

rule('vaccines', { domain: 'vaccine', name: T('예방접종', 'Vaccines'), evidence: ['acip_adult_2025'] }, x => {
  if (x.age < 50) { log(x, 'vaccines', false, 'under 50'); return; }
  add(x, { id: 'vax_routine', rule: 'vaccines', domain: 'vaccine', tier: 'routine', weight: 30, title: T('대상포진, 폐렴구균 접종 확인', 'Check shingles and pneumococcal vaccines'), plain: T('50세 이상은 대상포진(2회)과 폐렴구균 접종 대상이에요. 한국에서 맞으셨다면 날짜를 알려 주세요.', 'From 50: recombinant zoster (2 doses) and pneumococcal conjugate. Share dates if given in Korea.'), why: [why('age', `${x.ageY}세`, `Age ${x.ageY}`)], pcp: 'Review RZV and PCV status; record doses given abroad.', tests: [{ n: 'RZV', cpt: '90750' }], icd: ['Z23'], evidence: ['acip_adult_2025'], std: 'vax', cov: 'vaxD', grade: 'guideline' });
  log(x, 'vaccines', true, '50+');
});

/* --------------------------------------------------------------- standard US plan (age, sex, US claims only) */
// What a typical age/sex gap-closure program would send: USPSTF A/B by age and sex plus CDC universal HBV/HCV once,
// with no birth country, no family history, and no records from abroad.
function standardPlan(profile, opts) {
  const asOf = D((opts && opts.asOf) || '2026-11-23');
  const age = ageOf(profile, asOf), sex = profile.sex, cl = profile.claims || {};
  const bmi = cl.bmi != null ? cl.bmi : null;
  const out = [];
  const s = (key, title, tier, note) => out.push({ key, title, tier, note });
  if (age >= 45 && age <= 75) s('crc', T('대장암 검진', 'Colorectal screening'), cl.colonoscopy && monthsBetween(D(cl.colonoscopy), asOf) < 120 ? 'done' : 'next', T('미국 청구 기록 기준', 'Based on US claims only'));
  if (sex === 'F' && age >= 40 && age < 75) s('mammo', T('유방촬영', 'Mammogram'), cl.mammogram && monthsBetween(D(cl.mammogram), asOf) < 24 ? 'done' : 'next', null);
  if (sex === 'F' && age >= 21 && age <= 64) s('cervix', T('자궁경부암 검사', 'Cervical screening'), 'next', null);
  if (['current', 'former'].includes(cl.smoke) && (cl.packYears || 0) >= 20 && age >= 50 && age <= 80) s('ldct', T('폐 CT', 'Lung CT'), 'next', null);
  if (cl.smoke === 'current') s('quit', T('금연', 'Quit smoking'), 'next', null);
  if (sex === 'M' && age >= 65 && age <= 75 && ['current', 'former'].includes(cl.smoke)) s('aaa', T('대동맥류 초음파', 'AAA ultrasound'), 'next', null);
  if (sex === 'F' && age >= 65) s('dxa', T('골밀도', 'Bone density'), cl.dxa ? 'done' : 'next', null);
  if (age >= 35 && age <= 70 && (bmi == null || bmi >= 25)) s('dm', T('당뇨 검사', 'Diabetes test'), 'next', T('BMI 25 이상 기준', 'BMI 25+ rule'));
  if (age >= 40 && age <= 75) s('statin', T('콜레스테롤과 스타틴', 'Cholesterol and statin'), 'routine', null);
  if (age >= 18 && age < 80 && !cl.hcvTested) s('hcv_once', T('C형간염 1회', 'Hepatitis C once'), 'routine', null);
  s('hbv_once', T('B형간염 1회 (CDC 일반 권고)', 'Hepatitis B once (CDC universal)'), cl.hbvDx ? 'done' : 'routine', T('우선순위 없이 일괄 안내', 'Generic, no prioritization'));
  if (age >= 50) s('vax', T('예방접종', 'Vaccines'), 'routine', null);
  return out;
}

/* --------------------------------------------------------------- diff vs standard */
const DIFF = {
  added: T('미국 표준 안내에 없음', 'Not in standard outreach'),
  raised: T('우선순위 높임', 'Priority raised'),
  earlier: T('더 일찍 또는 더 자주', 'Earlier or more often'),
  avoided: T('중복 검사 방지', 'Duplicate avoided'),
  deescalate: T('불필요한 검사 줄임', 'Unneeded care avoided'),
  same: T('미국 표준과 같음', 'Same as standard')
};
function computeDiff(items, std) {
  const byKey = {}; for (const s of std) byKey[s.key] = s;
  for (const it of items) {
    const s = it.std ? byKey[it.std] : null;
    if (it.diffNote === 'deescalate') it.diff = 'deescalate';
    else if (!s) it.diff = it.tier === 'done' ? 'same' : 'added';
    else if (it.tier === 'done' && s.tier !== 'done') it.diff = 'avoided';
    else if (s.tier === 'done' && it.tier !== 'done') it.diff = 'earlier';
    else if (it.stdNote === 'added') it.diff = 'added';
    else if (it.stdNote === 'earlier') it.diff = 'earlier';
    else if (TIER_RANK[it.tier] < TIER_RANK[s.tier]) it.diff = 'raised';
    else it.diff = 'same';
  }
  const byStd = {}; for (const i of items) if (i.std && !byStd[i.std]) byStd[i.std] = i;
  return std.map(s => ({ ...s, ansimId: byStd[s.key] ? byStd[s.key].id : null, ansimTier: byStd[s.key] ? byStd[s.key].tier : null }));
}

/* --------------------------------------------------------------- evaluate */
// Rewrite reasons so that facts taken from plan data say so, instead of "you told us" or "your report".
const RULE_Q = { hbv: ['hbv', 'hbvCare', 'hbvInterval'], hpylori: ['hp'], gastric: ['egd', 'egdFinding'], crc: ['colo', 'coloPolyp'], lung: ['smoke', 'packYears', 'quitYear'], breast: ['mammo'], cervix: ['cervix'], diabetes: ['dm', 'bmi'], tb: ['tb'] };
const US_SWAP = [[/한국 검진 수치로/g, '검사 결과 피드 수치로'], [/한국 검진/g, '검사 결과 피드'], [/결과지/g, '검사 결과 피드'], [/\(Korea\)/g, '(US lab feed)'], [/Home record/g, 'Lab feed'], [/Korean checkup/g, 'US lab feed'], [/on Korean report/g, 'on lab feed']];
function planProvenance(x, p) {
  const S = p.ansSrc || {};
  for (const it of x.items) {
    const qs = (RULE_Q[it.rule] || []).filter(q => p.answers && p.answers[q] !== undefined);
    const fromPlan = qs.filter(q => S[q]);
    if (fromPlan.length) {
      const lines = fromPlan.map(q => why('plan', S[q].ko, S[q].en));
      const allPlan = fromPlan.length === qs.length;
      it.why = (allPlan ? it.why.filter(w => w.tag !== 'answer') : it.why).concat(lines.filter(l => !it.why.some(w => w.ko === l.ko)));
    }
    it.why.forEach(w => { if (w.tag === 'record' && /청구/.test(w.ko)) w.tag = 'plan'; });
    if (x.rec && x.rec.origin === 'us') {
      it.why.forEach(w => { if (w.tag === 'record') { w.tag = 'plan'; US_SWAP.forEach(([a, b]) => { w.ko = w.ko.replace(a, b); w.en = w.en.replace(a, b); }); } });
      US_SWAP.forEach(([a, b]) => { if (it.pcp) it.pcp = it.pcp.replace(a, b); });
    }
  }
  const ppi = p.rxFlags && p.rxFlags.ppi;
  if (ppi) for (const it of x.items) if (['hp_test', 'hp_treat', 'hp_confirm'].includes(it.id)) {
    const drugKo = { omeprazole: '오메프라졸', esomeprazole: '에소메프라졸', pantoprazole: '판토프라졸', lansoprazole: '란소프라졸', rabeprazole: '라베프라졸' }[ppi.drug] || ppi.drug;
    it.plain = { ko: it.plain.ko + ` 약국 기록을 보면 지금 ${drugKo}을 드시고 있어서 검사 전에 끊는 게 특히 중요해요. 끊어도 되는지는 주치의와 상의하세요.`, en: it.plain.en + ` Pharmacy records show you take ${ppi.drug}, so stopping it before the test matters here; check with your doctor first.` };
    it.why.push(why('plan', `약국 청구: ${ppi.drug} 마지막 조제 ${ppi.date}`, `Pharmacy claims: ${ppi.drug}, last filled ${ppi.date}`));
    it.pcp = (it.pcp || '') + ` Pharmacy claims show ${ppi.drug} (last fill ${ppi.date}): hold PPI 2 weeks before urea breath or stool antigen testing (ACG 2024).`;
  }
}
function evaluate(profile, opts) {
  const p = JSON.parse(JSON.stringify(profile));
  p.answers = p.answers || {};
  if (p.rawRecord && !p.record) p.record = parseRecord(p.rawRecord);
  const x = buildContext(p, opts);
  for (const r of RULES) {
    x._rule = r.id;
    try { r.fn(x); } catch (e) { x.trace.push({ rule: r.id, fired: false, note: 'error: ' + e.message }); }
  }
  planProvenance(x, p);
  // an EGD paired with colonoscopy moves up when the colonoscopy itself is due
  const pair = x.items.find(i => i.id === 'egd_screen' && i.pairColo);
  if (pair && x.items.some(i => (i.id === 'crc_due' || i.id === 'colo_followon') && ['now', 'next'].includes(i.tier))) { pair.tier = 'next'; pair.score = TIER_BASE.next + 60; }
  const std = standardPlan(p, opts);
  const stdOut = computeDiff(x.items, std);
  // mark which avoided duplicates
  x.items.sort((a, b) => (TIER_RANK[a.tier] - TIER_RANK[b.tier]) || (b.score - a.score));
  const action = x.items.filter(i => ['urgent', 'now', 'next'].includes(i.tier));
  const gaps = action.filter(i => ['added', 'raised', 'earlier'].includes(i.diff));
  const riskIndex = Math.round(action.slice(0, 4).reduce((s, i) => s + i.score, 0) / 10);
  const factors = [];
  const C = x.C;
  if (C.code !== 'OTHER') factors.push({ tag: 'birth', ko: `${C.name.ko} 출생`, en: `Born in ${C.name.en}` });
  factors.push({ tag: 'cohort', ko: `${p.birthYear}년생 (${x.ageY}세)`, en: `Born ${p.birthYear} (age ${x.ageY})` });
  if (p.arrivalYear) factors.push({ tag: 'cohort', ko: `${p.arrivalYear}년 미국 이주 (${x.arrivalAge}세)`, en: `Moved to US ${p.arrivalYear} (age ${x.arrivalAge})` });
  for (const f of x.fh) { const o = FH_OPTIONS.find(z => z.v === f); if (o) factors.push({ tag: 'family', ko: `가족력: ${o.ko}`, en: `Family: ${o.en}` }); }
  if (x.rec && x.rec.origin !== 'us') factors.push({ tag: 'record', ko: `한국 검진 기록 ${x.rec.date}`, en: `Korean checkup ${x.rec.date}` });
  if (x.rec && x.rec.origin === 'us') factors.push({ tag: 'plan', ko: `검사 결과 피드 ${x.rec.date}`, en: `Lab feed ${x.rec.date}` });
  if (p.ansSrc && Object.keys(p.ansSrc).some(k => !['birthYear', 'sex'].includes(k))) factors.push({ tag: 'plan', ko: '보험사 청구 기록 반영', en: 'Plan claims applied' });
  if (x.bmi) factors.push({ tag: x.rec ? 'record' : (x.a.height ? 'answer' : 'claims'), ko: `BMI ${x.bmi}`, en: `BMI ${x.bmi}` });
  return {
    version: VERSION, asOf: iso(x.asOf), profile: { name: p.name, country: p.country, birthYear: p.birthYear, sex: p.sex, age: x.ageY, arrivalYear: p.arrivalYear, bmi: x.bmi, hbvState: x.hbv.state, hbvCohort: x.cohort[1], hpCohort: x.hpLevel },
    items: x.items, standard: stdOut, trace: x.trace, factors, record: x.rec, risk: x.risk,
    summary: { urgent: x.items.filter(i => i.tier === 'urgent').length, action: action.length, gaps: gaps.length, done: x.items.filter(i => i.tier === 'done').length, avoided: x.items.filter(i => i.diff === 'avoided' || i.diff === 'deescalate').length, riskIndex, hedis: x.items.filter(i => i.hedis && i.tier === 'done').map(i => i.hedis) }
  };
}


/* --------------------------------------------------------------- value-of-information intake */
// Identity and safety questions come first. After that the engine asks only the question most likely to change the plan,
// estimated by simulating every answer weighted by how often people like this member give it, and stops when no
// remaining question can change the plan with at least voiStop probability.
const FIXED_Q = ['country', 'birthYear', 'sex', 'arrivalYear', 'record', 'symptoms'];
const FOLLOW_Q = { fhGastricDetail: 'fh', fhCrcDetail: 'fh', fhHbvWho: 'fh', hbvCare: 'hbv', hbvInterval: 'hbvCare', egdFinding: 'egd', coloPolyp: 'colo', packYears: 'smoke', quitYear: 'packYears' };
const FH_PREV = { gastric: { KR: .12, JP: .10, CN: .08, VN: .06, d: .03 }, liver: { KR: .06, CN: .07, VN: .08, TW: .06, d: .02 }, hbv: { KR: .08, CN: .10, VN: .12, TW: .10, PH: .06, d: .02 }, crc: { d: .07 }, breast: { d: .06 }, lung: { TW: .07, d: .06 }, npc: { CN: .03, d: .01 }, dm: { MX: .40, IN: .35, d: .25 }, cvd: { IN: .18, d: .10 } };
function answerPrior(q, p, base) {
  const c = p.country, y = p._y || 2026, age = p.birthYear ? y - p.birthYear : 60;
  const W = arr => arr.map(([v, w]) => ({ v, w }));
  switch (q.id) {
    case 'fh': return { multi: true, opts: Object.keys(FH_PREV).filter(k => (FH_OPTIONS.find(o => o.v === k) || {}).only ? FH_OPTIONS.find(o => o.v === k).only.includes(c) : true).map(k => ({ v: k, w: FH_PREV[k][c] != null ? FH_PREV[k][c] : FH_PREV[k].d })) };
    case 'hbv': { const pc = base.risk && base.risk.hbv ? base.risk.hbv.prior : 0.03; return W([['carrier', pc * 0.65], ['immune', (1 - pc) * 0.30], ['negative', (1 - pc) * 0.15], ['unknown', pc * 0.35 + (1 - pc) * 0.55]]); }
    case 'hbvCare': return W([['lt6', .22], ['6to12', .18], ['1to3', .25], ['gt3', .35]]);
    case 'hbvInterval': return W([['6m', .45], ['12m', .45], ['irregular', .1]]);
    case 'hp': return (p.record && p.record.hp && p.record.hp.result === 'pos') ? W([['pos_untreated', .55], ['pos_treated_unconfirmed', .25], ['pos_treated_confirmed', .12], ['unknown', .08]]) : W([['never', .52], ['neg', .12], ['pos_untreated', .07], ['pos_treated_unconfirmed', .13], ['pos_treated_confirmed', .09], ['unknown', .07]]);
    case 'egd': return c === 'KR' ? W([['lt2', .3], ['2to5', .2], ['gt5', .2], ['never', .3]]) : W([['lt2', .12], ['2to5', .12], ['gt5', .16], ['never', .6]]);
    case 'egdFinding': return W([['gim', .10], ['atrophic', .16], ['normal', .56], ['unknown', .18]]);
    case 'colo': return W([['lt5', .32], ['5to10', .24], ['gt10', .44]]);
    case 'coloPolyp': return W([['none', .55], ['small', .30], ['many', .08], ['unknown', .07]]);
    case 'smoke': return p.sex === 'M' ? W([['never', .42], ['former', .38], ['current', .20]]) : W([['never', .92], ['former', .05], ['current', .03]]);
    case 'packYears': return W([[5, .25], [15, .25], [25, .28], [35, .22]]);
    case 'quitYear': return W([[y - 5, .5], [y - 25, .5]]);
    case 'rawFish': return W([['often', .06], ['sometimes', .19], ['never', .75]]);
    case 'tb': return (p.arrivalYear && p.arrivalYear >= 2019) ? W([['neg', .8], ['pos_treated', .12], ['unknown', .08]]) : W([['neg', .12], ['pos_treated', .05], ['pos_untreated', .03], ['unknown', .80]]);
    case 'bmi': return c === 'MX' ? W([[{ height: 160, weight: 59 }, .2], [{ height: 160, weight: 69 }, .35], [{ height: 160, weight: 82 }, .45]]) : W([[{ height: 160, weight: 54 }, .35], [{ height: 160, weight: 61 }, .25], [{ height: 160, weight: 69 }, .30], [{ height: 160, weight: 79 }, .10]]);
    case 'dm': return age >= 50 ? W([['dm', .2], ['pre', .2], ['no', .4], ['unknown', .2]]) : W([['dm', .08], ['pre', .15], ['no', .6], ['unknown', .17]]);
    case 'mammo': return W([['lt2', .55], ['gt2', .30], ['never', .15]]);
    case 'cervix': return age > 65 ? W([['adequate', .58], ['inadequate', .32], ['hyst', .10]]) : W([['lt3', .5], ['3to5', .2], ['gt5', .25], ['hyst', .05]]);
    case 'cnRegion': return W([['south', .45], ['southother', .2], ['north', .3], ['unknown', .05]]);
    case 'fhGastricDetail': return W([['1old', .8], ['1young', .1], ['2plus', .1]]);
    case 'fhCrcDetail': return W([['ge60', .6], ['50to59', .2], ['lt50', .1], ['2plus', .1]]);
    case 'fhHbvWho': return W([['mother', .35], ['sibling', .4], ['other', .25]]);
    default: return W((typeof q.options === 'function' ? q.options(p) : (q.options || [])).map(o => [o.v, 1]));
  }
}
// a question has value when it can change what the member is asked to do at the next visit (urgent, now or next)
const ACT_T = new Set(['urgent', 'now', 'next']);
const TITLES = {};
function planSig(res) { const s = {}; for (const i of res.items) { TITLES[i.id] = i.title; if (ACT_T.has(i.tier)) s[i.id] = i.tier; } return s; }
function itemTitle(id) { return TITLES[id] || null; }
function sigDelta(a, b) { const out = []; const ks = new Set(Object.keys(a).concat(Object.keys(b))); for (const k of ks) if (a[k] !== b[k]) out.push(k); return out; }
// expected loss of acting on the current plan if this answer is the true one: urgent misses cost most
const TIER_W = { urgent: 6, now: 3, next: 1 };
function sigLoss(a, b) { let l = 0; const ks = new Set(Object.keys(a).concat(Object.keys(b))); for (const k of ks) if (a[k] !== b[k]) l += Math.max(TIER_W[a[k]] || 0, TIER_W[b[k]] || 0); return l; }
// one step of look-ahead: an answer that opens a follow-up question is scored over that follow-up's answers too
function simulateAll(p, q, v, opts, base) {
  const c = JSON.parse(JSON.stringify(p)); c.answers = c.answers || {}; q.apply(c, v);
  const fq = QUESTIONS.find(z => FOLLOW_Q[z.id] === q.id && z.when(c) && !z.done(c));
  if (!fq) return [{ w: 1, s: planSig(evaluate(c, opts)) }];
  const pr = answerPrior(fq, c, base); const list = pr.multi ? pr.opts.map(o => ({ v: [o.v], w: o.w })) : pr; const tot = list.reduce((s, o) => s + o.w, 0) || 1;
  return list.map(o => { const d = JSON.parse(JSON.stringify(c)); fq.apply(d, o.v); return { w: o.w / tot, s: planSig(evaluate(d, opts)) }; });
}
function voiOf(p, q, base, baseSig, opts) {
  const pr = answerPrior(q, p, base);
  const touched = new Set();
  if (pr.multi) {
    let stay = 1, loss = 0;
    for (const o of pr.opts) { let pc = 0; for (const z of simulateAll(p, q, [o.v], opts, base)) { const d = sigDelta(z.s, baseSig); if (d.length) { pc += z.w; loss += o.w * z.w * sigLoss(z.s, baseSig); d.forEach(k => touched.add(k)); } } stay *= (1 - o.w * pc); }
    return { voi: 1 - stay, loss, touched: [...touched] };
  }
  const tot = pr.reduce((s, o) => s + o.w, 0) || 1;
  let ch = 0, loss = 0;
  for (const o of pr) for (const z of simulateAll(p, q, o.v, opts, base)) { const d = sigDelta(z.s, baseSig); if (d.length) { ch += o.w * z.w; loss += o.w * z.w * sigLoss(z.s, baseSig); d.forEach(k => touched.add(k)); } }
  return { voi: ch / tot, loss: loss / tot, touched: [...touched] };
}
function nextQuestionVOI(p, asOf, opts) {
  p.answers = p.answers || {};
  p._y = asOf ? D(asOf).getUTCFullYear() : (p._y || 2026);
  const o = Object.assign({ asOf: asOf || '2026-11-23' }, opts || {});
  const P = paramValues(o.params);
  for (const id of FIXED_Q) { const q = QUESTIONS.find(z => z.id === id); if (q && q.when(p) && !q.done(p)) return { q, phase: id === 'symptoms' ? 'safety' : 'basic', voi: null, ranked: [], stop: false }; }
  const base = evaluate(p, o), baseSig = planSig(base);
  const cands = QUESTIONS.filter(q => !FIXED_Q.includes(q.id) && q.when(p) && !q.done(p));
  // rank by expected loss avoided (how much of the plan, weighted by urgency, the answer is expected to fix); stop on probability of any change
  const ranked = cands.map(q => Object.assign({ q, id: q.id }, voiOf(p, q, base, baseSig, o))).sort((a, b) => b.loss - a.loss || b.voi - a.voi);
  const live = ranked.filter(r => r.voi >= P.voiStop);
  const follow = live.find(r => FOLLOW_Q[r.id]);
  const pick = follow || live[0] || null;
  return { q: pick ? pick.q : null, phase: pick ? 'voi' : 'done', voi: pick ? pick.voi : 0, touched: pick ? pick.touched : [], ranked: ranked.map(r => ({ id: r.id, voi: r.voi, loss: r.loss, touched: r.touched })), stop: !pick, skipped: ranked.filter(r => r.voi < P.voiStop).map(r => r.id) };
}

/* --------------------------------------------------------------- PCP letter */
function pcpLetter(result, profile) {
  const p = result.profile;
  const C = COUNTRIES[p.country] || COUNTRIES.OTHER;
  const req = result.items.filter(i => ['urgent', 'now', 'next'].includes(i.tier));
  const disc = result.items.filter(i => i.tier === 'info');
  const done = result.items.filter(i => i.tier === 'done' && (i.source === 'record' || i.hedis));
  const lines = [];
  lines.push(`Patient: ${profile.nameEn || profile.name}  |  Born ${p.birthYear} in ${C.name.en}${p.arrivalYear ? `, in US since ${p.arrivalYear}` : ''}  |  Preferred language: ${({ ko: 'Korean', zh: 'Mandarin or Cantonese', ja: 'Japanese', vi: 'Vietnamese', tl: 'Tagalog', hi: 'Hindi', es: 'Spanish' })[C.lang] || 'English'}`);
  return { header: lines[0], requests: req.map(i => ({ title: i.title.en, text: i.pcp, codes: { icd: i.icd, cpt: i.tests.map(t => t.cpt) }, ev: i.evidence })), discuss: disc.map(i => ({ title: i.title.en, text: i.pcp })), documented: done.map(i => ({ title: i.title.en, text: i.pcp, hedis: i.hedis })) };
}

const api = { VERSION, EVIDENCE, COUNTRIES, PARAMS, QUESTIONS, FH_OPTIONS, DIFF, TIER_RANK, COVER, RULES: RULES.map(r => ({ id: r.id, domain: r.domain, name: r.name, evidence: r.evidence })), parseRecord, evaluate, standardPlan, nextQuestion, nextQuestionVOI, answerPrior, itemTitle, remainingCount, computeRisk, HBV_COHORT, HP_COHORT, GC_BASE, REACHB, Q_LABEL, resolveQ, pce, fib4, pcpLetter, paramValues, D, iso, addMonths, T };
if (typeof module !== 'undefined' && module.exports) module.exports = api;
else root.Ansim = api;
})(typeof window !== 'undefined' ? window : globalThis);
