const A = window.Ansim, PER = window.AnsimPersonas.PERSONAS, KIM_RECORD = window.AnsimPersonas.KIM_RECORD, CO = window.AnsimCohort, PDX = window.AnsimPlanData;
const AS_OF = '2026-11-23', ASD = A.D(AS_OF);
const $ = (s, el) => (el || document).querySelector(s);
const $$ = (s, el) => Array.from((el || document).querySelectorAll(s));
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = n => Number(n).toLocaleString('en-US');
const clone = o => JSON.parse(JSON.stringify(o));

/* ------------------------------------------------------------ state */
const S = {
  view: 'member', lang: 'ko',
  persona: 'kim', p: null, screen: 'welcome', hist: [], prevIds: null, log: [], multi: [], book: {}, booked: false, itab: 'voi', planLink: true,
  cohort: null, res: null, agg: null, csec: 'overview', sel: null, mtab: 'plan', filt: { c: 'all', g: 'all', t: 'all', q: '' }, page: 0, sort: 'score',
  cmp: 'three', wi: null, params: {}, baseRes: null, learnFrac: 0.35, learn: null, tg: null,
  pd: { who: 'kim', on: { elig: 1, medical: 1, pharmacy: 1, labs: 1, report: 0 }, file: 'medical' }, rtab: 'model'
};
/* ------------------------------------------------------------ languages
   The member phone renders in the member's own language (RL); everything else uses the viewer's (S.lang). */
let RL = null;
const LL = () => RL || S.lang;
const BL = () => (LL() === 'ko' ? 'ko' : 'en');
const ko = () => LL() === 'ko';
const nat = () => LL() !== 'en';
const MLANG = { KR: 'ko', CN: 'zh', TW: 'zht', VN: 'vi', JP: 'ja', MX: 'es', IN: 'hi' };
const HTML_LANG = { ko: 'ko', en: 'en', zh: 'zh-Hans', zht: 'zh-Hant', vi: 'vi', ja: 'ja', es: 'es', hi: 'hi' };
const LNAME = { ko: '한국어', en: 'English', zh: '简体中文', zht: '繁體中文', vi: 'Tiếng Việt', ja: '日本語', es: 'Español', hi: 'हिन्दी' };
const LOCALE = { ko: 'ko-KR', en: 'en-US', zh: 'zh-CN', zht: 'zh-TW', vi: 'vi-VN', ja: 'ja-JP', es: 'es-MX', hi: 'hi-IN' };
const I18N = (() => {
  const src = window.AnsimI18n || { keys: [] }, maps = {}, pats = [];
  Object.keys(src).filter(k => k !== 'keys').forEach(L => { const m = maps[L] = new Map(); src.keys.forEach((k, i) => { if (src[L][i] != null && src[L][i] !== '') m.set(k, src[L][i]); }); });
  src.keys.filter(k => /\{\d+\}/.test(k)).forEach(k => {
    const lit = k.replace(/\{\d+\}/g, '').length, order = [];
    const re = new RegExp('^' + k.replace(/[.*+?^$()|[\]\\]/g, '\\$&').replace(/\\?\{(\d+)\\?\}/g, (_, n) => { order.push(+n); return '([\\s\\S]+?)'; }) + '$');
    pats.push({ k, re, order, lit });
  });
  pats.sort((a, b) => b.lit - a.lit);
  return { maps, pats };
})();
const MISS = window.__miss = new Set();
const MON = /^(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) (\d{4})$/;
const MDY = /^(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) (\d{1,2})(?:, (\d{4}))?$/;
function trn(e, L) {
  if (e == null || e === '') return e;
  const m = I18N.maps[L] || new Map();
  if (m.has(e)) return m.get(e);
  const mm = MON.exec(e); if (mm) return new Date(Date.UTC(+mm[2], 'JanFebMarAprMayJunJulAugSepOctNovDec'.indexOf(mm[1]) / 3, 1)).toLocaleString(LOCALE[L], { month: 'short', year: 'numeric', timeZone: 'UTC' });
  const md = MDY.exec(e); if (md) return new Date(Date.UTC(+(md[3] || 2026), 'JanFebMarAprMayJunJulAugSepOctNovDec'.indexOf(md[1]) / 3, +md[2])).toLocaleDateString(LOCALE[L], Object.assign({ month: 'short', day: 'numeric', timeZone: 'UTC' }, md[3] ? { year: 'numeric' } : {}));
  for (const p of I18N.pats) {
    const g = p.re.exec(e); if (!g || !m.has(p.k)) continue;
    return m.get(p.k).replace(/\{(\d+)\}/g, (_, n) => { const v = g[p.order.indexOf(+n) + 1]; return v == null ? '' : trn(v, L); });
  }
  if (!/^[\s\d.,%$~+\-/:()]+$/.test(e)) MISS.add(e);
  return e;
}
const t = (k, e) => { const L = LL(); return L === 'ko' ? k : L === 'en' ? e : trn(e, L); };
const tx = o => { if (!o) return ''; const L = LL(); if (o[L]) return o[L]; if (L === 'ko') return o.ko || o.en || ''; return L === 'en' ? (o.en || '') : trn(o.en || '', L); };
const SEAL = () => t('놓치기 쉬움', 'Often missed');
const RKL = {};
function rkOf() {
  const L = LL(); if (L === 'ko' || L === 'en') return RK[L];
  if (RKL[L]) return RKL[L];
  const wrap = v => typeof v === 'string' ? trn(v, L) : typeof v === 'function' ? (...a) => trn(v(...a), L) : (v && typeof v === 'object') ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, wrap(x)])) : v;
  return (RKL[L] = wrap(RK.en));
}

/* ------------------------------------------------------------ icons */
const IP = {
  qr: '<rect x="3.5" y="3.5" width="6.5" height="6.5" rx="1"/><rect x="14" y="3.5" width="6.5" height="6.5" rx="1"/><rect x="3.5" y="14" width="6.5" height="6.5" rx="1"/><path d="M14 14h2.5v2.5H14zM18 18h2.5v2.5H18zM14 18.5v2M18.5 14h2"/>',
  camera: '<path d="M4 8.5A1.5 1.5 0 0 1 5.5 7h2.2l1.5-2.2h5.6L16.3 7h2.2A1.5 1.5 0 0 1 20 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 17.5z"/><circle cx="12" cy="12.8" r="3.4"/>',
  phone: '<path d="M6.6 3.5h2.6l1.4 4-2 1.3a11 11 0 0 0 6.6 6.6l1.3-2 4 1.4v2.6a2 2 0 0 1-2.2 2A16.5 16.5 0 0 1 4.6 5.7a2 2 0 0 1 2-2.2z"/>',
  skip: '<path d="M5 6.5v11l7.5-5.5zM12.5 6.5v11L20 12z"/>',
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M8.5 21h7"/>',
  send: '<path d="M4 12 20 4l-4.5 16-3.6-6.4z"/><path d="m11.9 13.6 3.6-5"/>',
  cc: '<rect x="3" y="5.5" width="18" height="13" rx="2.2"/><path d="M10.5 10.2a2.3 2.3 0 1 0 0 3.6M17 10.2a2.3 2.3 0 1 0 0 3.6"/>',
  download: '<path d="M12 4v11M7.5 10.5 12 15l4.5-4.5M5 19.5h14"/>',
  share: '<path d="M12 14.5V4M7.5 8.5 12 4l4.5 4.5"/><path d="M6 12v6.5A1.5 1.5 0 0 0 7.5 20h9a1.5 1.5 0 0 0 1.5-1.5V12"/>',
  chat: '<path d="M6.5 4h11A2.5 2.5 0 0 1 20 6.5v7a2.5 2.5 0 0 1-2.5 2.5H10.5L6 19.5V16h.5A2.5 2.5 0 0 1 4 13.5v-7A2.5 2.5 0 0 1 6.5 4z"/><path d="M8.5 10h.01M12 10h.01M15.5 10h.01"/>',
  sms: '<rect x="7" y="2.5" width="10" height="19" rx="2.4"/><path d="M10.5 18.5h3"/>',
  mail: '<rect x="3.5" y="5.5" width="17" height="13" rx="2"/><path d="m4.5 7.5 7.5 5.5 7.5-5.5"/>',
  fax: '<path d="M7 9V3.5h10V9"/><rect x="3.5" y="9" width="17" height="8" rx="1.8"/><path d="M7 14h10v6.5H7z"/>',
  home: '<path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
  list: '<path d="M9 6h12M9 12h12M9 18h12M4 6h.01M4 12h.01M4 18h.01"/>',
  db: '<ellipse cx="12" cy="5.5" rx="8" ry="2.8"/><path d="M4 5.5v13c0 1.5 3.6 2.8 8 2.8s8-1.3 8-2.8v-13M4 12c0 1.5 3.6 2.8 8 2.8s8-1.3 8-2.8"/>',
  target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.2"/>',
  loop: '<path d="M20.5 12a8.5 8.5 0 1 1-2.6-6.1L20.5 8.5"/><path d="M20.5 3.5v5h-5"/>',
  scale: '<path d="M12 3.5v17M7 20.5h10M4.5 7.5h15M4.5 7.5 2 14a3 3 0 0 0 5 0zM19.5 7.5 17 14a3 3 0 0 0 5 0z"/>',
  book: '<path d="M4 19V5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5 2.5 2.5 0 0 0 6.5 23H20"/>',
  sliders: '<path d="M4 20v-6M4 10V4M12 20v-8M12 8V4M20 20v-4M20 12V4M1.5 14h5M9.5 8h5M17.5 16h5"/>',
  chevR: '<path d="m9 6 6 6-6 6"/>', chevL: '<path d="m15 6-6 6 6 6"/>', chevD: '<path d="m6 9 6 6 6-6"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 16v-4.5M12 8h.01"/>',
  file: '<path d="M14 3H6.5A1.5 1.5 0 0 0 5 4.5v15A1.5 1.5 0 0 0 6.5 21h11a1.5 1.5 0 0 0 1.5-1.5V8z"/><path d="M14 3v5h5M8.5 13h7M8.5 17h5"/>',
  pill: '<path d="M10.5 20.5 3.5 13.5a5 5 0 0 1 7-7l7 7a5 5 0 0 1-7 7zM8.5 8.5l7 7"/>',
  flask: '<path d="M9 3h6M10 3v6.5L4.6 18.6A1.6 1.6 0 0 0 6 21h12a1.6 1.6 0 0 0 1.4-2.4L14 9.5V3M7.5 15h9"/>',
  idcard: '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="11.5" r="2.3"/><path d="M5.8 16.5a3.4 3.4 0 0 1 6.4 0M14.5 10h4M14.5 13.5h3"/>',
  receipt: '<path d="M6 3h12v18l-2.5-1.6L13 21l-2.5-1.6L8 21l-2-1.3z"/><path d="M9 8h6M9 11.5h6M9 15h3.5"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.2-4.2"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4.5 21a7.5 7.5 0 0 1 15 0"/>',
  q: '<circle cx="12" cy="12" r="9"/><path d="M9.6 9.2a2.5 2.5 0 0 1 4.8.9c0 1.8-2.4 2.2-2.4 4M12 17.2h.01"/>',
  clip: '<rect x="5.5" y="4.5" width="13" height="17" rx="2"/><path d="M9 4.5V3h6v1.5M8.5 11h7M8.5 15h5"/>',
  cal: '<rect x="3.5" y="5" width="17" height="15.5" rx="2"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
  alert: '<path d="M12 9.5v4M12 17h.01"/><path d="M10.3 4 2.5 17.6A2 2 0 0 0 4.2 20.6h15.6a2 2 0 0 0 1.7-3L13.7 4a2 2 0 0 0-3.4 0z"/>',
  link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a13 13 0 0 1 0 18M12 3a13 13 0 0 0 0 18"/>',
  spark: '<path d="M12 3v3.5M12 17.5V21M3 12h3.5M17.5 12H21M5.6 5.6l2.5 2.5M15.9 15.9l2.5 2.5M18.4 5.6l-2.5 2.5M8.1 15.9l-2.5 2.5"/>',
  stomach: '<path d="M9 3v4c0 2-3 2.5-3 6a6 6 0 0 0 11.5 2.4c.9-2.2-.3-4.4-2.5-4.4h-1c-1 0-2-1-2-2.5V3"/>',
  wifi: '<path d="M2 8.5a15 15 0 0 1 20 0M5.5 12a10 10 0 0 1 13 0M9 15.5a5 5 0 0 1 6 0M12 19h.01"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  bat: '<rect x="2" y="7" width="18" height="10" rx="2.5"/><path d="M22 10.5v3"/><rect x="4" y="9" width="12" height="6" rx="1" fill="currentColor" stroke="none"/>'
};
const ic = (n, cls) => `<svg class="i ${cls || ''}" viewBox="0 0 24 24" aria-hidden="true">${IP[n] || ''}</svg>`;

/* ------------------------------------------------------------ shared vocabulary */
const TIER = {
  urgent: { ko: '바로 진료가 필요해요', en: 'See a doctor now', s: { ko: '긴급', en: 'Urgent' } },
  now: { ko: '지금 하실 일', en: 'Do now', s: { ko: '지금', en: 'Now' } },
  next: { ko: '다음 진료 때 요청하세요', en: 'Ask at your next visit', s: { ko: '다음 진료', en: 'Next visit' } },
  routine: { ko: '정해진 때에 받으세요', en: 'On schedule', s: { ko: '정기', en: 'Routine' } },
  info: { ko: '의사와 상의해 보세요', en: 'Discuss with your doctor', s: { ko: '상의', en: 'Discuss' } },
  done: { ko: '이미 하셨어요', en: 'Already done', s: { ko: '완료', en: 'Done' } }
};
const tierS = tr => tx(TIER[tr].s);
const tierChip = tr => `<span class="tier ${tr}"><span class="dot ${tr}"></span>${esc(tierS(tr))}</span>`;
const TAG = { care: { ko: '진료 기록', en: 'Visit record' }, birth: { ko: '출생국', en: 'Birth country' }, cohort: { ko: '세대', en: 'Birth cohort' }, family: { ko: '가족력', en: 'Family' }, record: { ko: '결과지', en: 'Report' }, answer: { ko: '답변', en: 'Answer' }, age: { ko: '나이', en: 'Age' }, model: { ko: '위험 계산', en: 'Risk model' }, plan: { ko: '보험사 기록', en: 'Plan data' }, claims: { ko: '보험사 기록', en: 'Plan data' } };
const srcChip = tag => `<span class="src s-${tag}">${esc(tx(TAG[tag] || { ko: tag, en: tag }))}</span>`;
const DIFFS = { added: { ko: '미국 표준 안내에 없음', en: 'Not in standard US outreach' }, raised: { ko: '표준보다 우선순위 높음', en: 'Higher priority than standard' }, earlier: { ko: '표준보다 더 일찍', en: 'Earlier than standard' }, avoided: { ko: '중복 검사 방지', en: 'Duplicate avoided' }, deescalate: { ko: '안 받아도 됨', en: 'Not needed' }, same: { ko: '표준과 같음', en: 'Same as standard' } };
const GAP = new Set(['added', 'raised', 'earlier']);
const ACT = new Set(['urgent', 'now', 'next', 'routine']);
const QL = {
  ko: { country: '태어난 나라', birthYear: '태어난 해', sex: '성별', arrivalYear: '미국 이주 연도', cnRegion: '중국 출신 지역', record: '한국 결과지 여부', fh: '가족력', fhGastricDetail: '위암 가족력 자세히', fhCrcDetail: '대장암 가족력 자세히', fhHbvWho: '보균 가족', hbv: 'B형간염 상태', hbvCare: '간 진료', hbvInterval: '초음파 간격', hp: '헬리코박터', egd: '위내시경', egdFinding: '위내시경 결과', colo: '대장내시경', coloPolyp: '용종', smoke: '흡연', packYears: '흡연량', quitYear: '금연 연도', symptoms: '지금 증상', hx: '해당 사항 체크', since: '결과지 이후 한 것', scr: '이미 받은 검사', hcvAns: 'C형간염 검사', ldctAns: '폐 CT', dxaAns: '골밀도 검사', fhBreastDetail: '유방암, 난소암 가족력 자세히', rawFish: '민물고기 회', tb: '결핵 검사', bmi: '키와 몸무게', dm: '당뇨', mammo: '유방촬영', cervix: '자궁경부 검사' },
  en: { country: 'Birth country', birthYear: 'Birth year', sex: 'Sex', arrivalYear: 'Year moved to US', cnRegion: 'Region of China', record: 'Has a Korean report', fh: 'Family history', fhGastricDetail: 'Stomach cancer relatives', fhCrcDetail: 'Colon cancer relatives', fhHbvWho: 'Which relative carries HBV', hbv: 'Hepatitis B status', hbvCare: 'Liver care', hbvInterval: 'Ultrasound interval', hp: 'H. pylori', egd: 'Upper endoscopy', egdFinding: 'Endoscopy findings', colo: 'Colonoscopy', coloPolyp: 'Polyps', smoke: 'Smoking', packYears: 'Pack-years', quitYear: 'Quit year', symptoms: 'Warning symptoms', hx: 'History checklist', since: 'Done since the report', scr: 'Tests already done', hcvAns: 'Hepatitis C test', ldctAns: 'Lung CT', dxaAns: 'Bone density scan', fhBreastDetail: 'Breast or ovarian cancer details', rawFish: 'Raw freshwater fish', tb: 'TB test', bmi: 'Height and weight', dm: 'Diabetes', mammo: 'Mammogram', cervix: 'Cervical screening' }
};
const ql = id => { const s = QL[BL()][id] || id; return LL() === BL() ? s : trn(s, LL()); };
const SECTION = { basic: { ko: '기본 정보', en: 'About you' }, record: { ko: '검진 기록', en: 'Checkup records' }, tests: { ko: '받은 검사', en: 'Past tests' }, family: { ko: '가족력', en: 'Family history' }, liver: { ko: '간 건강', en: 'Liver' }, stomach: { ko: '위 건강', en: 'Stomach' }, colon: { ko: '대장', en: 'Colon' }, lifestyle: { ko: '생활 습관', en: 'Lifestyle' }, safety: { ko: '지금 몸 상태', en: 'How you feel now' }, infection: { ko: '감염', en: 'Infections' }, metabolic: { ko: '당뇨와 체중', en: 'Diabetes and weight' }, women: { ko: '여성 검진', en: "Women's screening" } };
const cname = c => (A.COUNTRIES[c] ? tx(A.COUNTRIES[c].name) : c);
const pct1 = v => (v == null ? '' : (v >= 0.1 ? Math.round(v * 100) : (v * 100).toFixed(1)) + '%');
const dateTxt = d => { const x = A.D(d); return ko() ? `${x.getUTCFullYear()}년 ${x.getUTCMonth() + 1}월` : x.toLocaleString(LOCALE[LL()] || 'en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' }); };
const covTxt = (it, plan) => { const c = A.COVER[it.cov] || A.COVER.visit; return tx(c[(plan || 'MA') === 'MA' ? 'ma' : 'emp']); };

/* ------------------------------------------------------------ risk map (member app, console detail) */
const RK = {
  ko: { h: '나의 위험 지도', cap: '태어난 나라와 해, 그 나라에서 산 햇수, 가족력, 결과지로 계산했어요. 항목을 누르면 근거가 보여요.', you: '회원님', peer: '같은 나이 미국 출생 백인', thr: '검사 권고 기준', gc: '위암', hbv: 'B형간염 보균', hp: '헬리코박터 감염', ltbi: '잠복결핵', hcc: '간암 10년 위험', per: v => `10만 명당 연 ${v}명`, gcSub: (tn, x, w) => `10년 안에 ${tn}%${x >= 2 ? `, 미국 출생 백인 ${w}의 ${x}배` : ''}`, women: '여성', men: '남성', hbvSub: x => `보균자일 가능성${x >= 2 ? `, 미국 출생 백인의 ${x}배` : ''}`, hpSub: '지금 위에 균이 있을 가능성', hpErad: '제균 치료 반영', ltbiSub: (c, y) => `${c}에서 산 ${y}년 기준`, hccSub: m => `${m} 검사로 범위가 좁혀져요`, known: { chronic: '보균 확인', immune: '면역 있음', susceptible: '면역 없음', hbsag_neg: '음성 확인', hpNeg: '음성 확인', hpErad: '제균 확인', tbKnown: '결과 있음' }, knownSub: p => `결과로 확인됐어요. 계산상 가능성은 ${p}였어요.`, range: (a, b) => `조직검사 단계에 따라 10만 명당 연 ${a}명에서 ${b}명까지`, thrGc: '10만 명당 연 10명 이상이면 대장내시경 때 위내시경을 함께, 25명 이상이면 위내시경만 따로 받아도 비용 대비 효과가 있어요.', thrHbv: '2% 이상이면 검사, 10% 이상이면 지금 검사를 권해요.', thrHp: '10% 이상이면 검사, 35% 이상이고 위암 위험도 높으면 다음 진료 때 검사를 권해요.', thrLtbi: '25% 이상이면 다음 진료 때 결핵 혈액검사(IGRA)를 권해요.', thrHcc: '10년 2% (연 0.2%) 이상이면 6개월마다 간 초음파를 권해요.', q: { survey: '국가 조사', meta: '메타분석', estimate: '추정치', assumed: '안심 AI 가정', cal: '안심 AI 결과로 보정' } },
  en: { h: 'Your risk map', cap: 'Calculated from where and when you were born, years lived there, family history and your report. Tap a row to see how.', you: 'You', peer: 'US-born White, same age', thr: 'Testing threshold', gc: 'Stomach cancer', hbv: 'Hepatitis B carrier', hp: 'H. pylori infection', ltbi: 'Latent TB', hcc: 'Liver cancer, 10 years', per: v => `${v} per 100k a year`, gcSub: (tn, x, w) => `${tn}% over 10 years${x >= 2 ? `, ${x} times a US-born White ${w}` : ''}`, women: 'woman', men: 'man', hbvSub: x => `Chance you carry it${x >= 2 ? `, ${x} times US-born White` : ''}`, hpSub: 'Chance of active infection now', hpErad: 'treatment taken into account', ltbiSub: (c, y) => `Based on ${y} years in ${c}`, hccSub: m => `${m} will narrow this`, known: { chronic: 'Carrier', immune: 'Immune', susceptible: 'Not immune', hbsag_neg: 'Negative', hpNeg: 'Negative', hpErad: 'Cleared', tbKnown: 'On file' }, knownSub: p => `Confirmed by a result. The model had estimated ${p}.`, range: (a, b) => `${a} to ${b} per 100k a year depending on biopsy stage`, thrGc: 'At 10 per 100k a year, adding endoscopy to a colonoscopy pays off; at 25, stand-alone endoscopy does.', thrHbv: 'Test at 2% or more; test now at 10% or more.', thrHp: 'Test at 10% or more; at 35% with high stomach-cancer risk, test at the next visit.', thrLtbi: 'At 25% or more, a TB blood test (IGRA) at the next visit.', thrHcc: 'At 2% over 10 years (0.2% a year), liver ultrasound every 6 months.', q: { survey: 'National survey', meta: 'Meta-analysis', estimate: 'Estimate', assumed: 'Ansim AI assumption', cal: 'Recalibrated' } }
};
const pctTxt = v => (v >= 0.1 ? Math.round(v * 100) + '%' : (v * 100).toFixed(1) + '%');
function scalePos(v, s) { const x = s.log ? (Math.log10(Math.max(v, s.min)) - Math.log10(s.min)) / (Math.log10(s.max) - Math.log10(s.min)) : (v - s.min) / (s.max - s.min); return (Math.max(0, Math.min(1, x)) * 100).toFixed(1); }
function riskRows(r) {
  const R = r.risk || {}, k = rkOf(), P = A.PARAMS, pr = r.profile, out = [];
  const C = A.COUNTRIES[pr.country]; if (!C || !pr.birthYear) return out;
  if (R.gc && pr.age >= 30) {
    const G = R.gc;
    out.push({ id: 'gc', name: k.gc, value: k.per(Math.round(G.rate)), sub: k.gcSub(G.ten.toFixed(1), Math.round(G.vsUS), pr.sex === 'M' ? k.men : k.women) + (G.range ? '. ' + k.range(G.range[0], G.range[1].toLocaleString()) : ''), sc: { log: true, min: 1, max: 1000, you: G.rate, peer: G.us, thr: [P.gcColo.v, P.gcAlone.v], hiR: G.range ? G.range[1] : null }, factors: G.factors, note: k.thrGc });
  }
  if (R.hbv && C.code !== 'US') {
    const H = R.hbv, st = pr.hbvState;
    out.push({ id: 'hbv', name: k.hbv, value: H.known ? (k.known[st] || k.known.hbsag_neg) : pctTxt(H.prior), known: H.known, sub: H.known ? k.knownSub(pctTxt(H.prior)) : k.hbvSub(Math.round(H.vsUS)), sc: { log: true, min: 0.05, max: 50, you: H.prior * 100, peer: 0.1, thr: [P.hbvNextP.v * 100, P.hbvNowP.v * 100] }, factors: H.factors, note: k.thrHbv });
  }
  if (R.hp) {
    const H = R.hp;
    out.push({ id: 'hp', name: k.hp, value: H.known ? (H.eradicated > 0.5 ? k.known.hpErad : k.known.hpNeg) : pctTxt(H.p), known: H.known, sub: H.known ? k.knownSub(pctTxt(H.p)) : k.hpSub + (H.eradicated > 0.3 ? ', ' + k.hpErad : ''), sc: { log: false, min: 0, max: 100, you: H.p * 100, peer: 10, thr: [P.hpRoutineP.v * 100, P.hpNextP.v * 100] }, factors: H.factors, note: k.thrHp });
  }
  if (R.ltbi) {
    const L = R.ltbi;
    out.push({ id: 'ltbi', name: k.ltbi, value: L.known ? k.known.tbKnown : pctTxt(L.prior), known: L.known, sub: L.known ? k.knownSub(pctTxt(L.prior)) : k.ltbiSub(tx(C.name), L.years), sc: { log: false, min: 0, max: 100, you: L.prior * 100, thr: [P.ltbiNextP.v * 100] }, factors: L.factors, note: k.thrLtbi });
  }
  if (R.hcc) {
    const H = R.hcc;
    out.push({ id: 'hcc', name: k.hcc, value: H.min10 === H.max10 ? `${H.min10}%` : `${H.min10}~${H.max10}%`, sub: H.missing.length ? k.hccSub(H.missing.join(', ')) : '', sc: { log: true, min: 0.1, max: 100, you: H.min10, hiR: H.max10 > H.min10 ? H.max10 : null, thr: [2] }, factors: [], note: k.thrHcc });
  }
  return out;
}
function scaleHTML(s, known) {
  const rg = s.hiR ? `<span class="rg" style="left:${scalePos(s.you, s)}%;width:${(scalePos(s.hiR, s) - scalePos(s.you, s)).toFixed(1)}%"></span>` : '';
  return `<div class="rsc" aria-hidden="true"><span class="ax"></span>${rg}${(s.thr || []).map(x => `<span class="th" style="left:${scalePos(x, s)}%"></span>`).join('')}${s.peer != null ? `<span class="pe" style="left:${scalePos(s.peer, s)}%"></span>` : ''}<span class="yo ${known ? 'kn' : ''}" style="left:${scalePos(s.you, s)}%"></span></div>`;
}
function factorsHTML(fs) {
  const k = rkOf();
  return fs.length ? `<ul class="fl">${fs.map(f => `<li><span>${esc(tx(f))}</span><span class="fv">${esc(f.val)}</span><span class="fq"><span class="qb q-${f.calibrated ? 'cal' : f.q}">${esc(f.calibrated ? k.q.cal : (k.q[f.q] || f.q))}</span>${(f.ev || []).map(e => A.EVIDENCE[e]).filter(Boolean).map(e => `<span>${esc(e.org)} ${e.year}</span>`).join('')}</span></li>`).join('')}</ul>` : '';
}
function riskRowsHTML(r, open) {
  return riskRows(r).map(w => `<details class="rrow" ${open === w.id ? 'open' : ''}><summary><span class="rn">${esc(w.name)}${ic('chevR', 'sm')}</span><span class="rv ${w.known ? 'kn' : ''}">${esc(w.value)}</span>${scaleHTML(w.sc, w.known)}<span class="rs">${esc(w.sub)}</span></summary><div class="rbody">${factorsHTML(w.factors)}<p class="rnote">${esc(w.note)}</p></div></details>`).join('');
}
function riskKey() { const k = rkOf(); return `<div class="rkey"><span><i class="k-you"></i>${k.you}</span><span><i class="k-peer"></i>${k.peer}</span><span><i class="k-thr"></i>${k.thr}</span></div>`; }
function riskMapHTML(r) {
  const rows = riskRows(r), k = rkOf();
  if (!rows.length) return '';
  return `<section class="rmap"><h3>${k.h}</h3><p class="cap">${k.cap}</p>${riskKey()}${riskRowsHTML(r)}</section>`;
}

/* brand */
const SYM = (s, cls) => `<svg class="sym${cls ? ' ' + cls : ''}" width="${s}" height="${s}" aria-hidden="true"><use href="#lg-sym"/></svg>`;
const LOGO = SYM;
const WM_VB = { ko: 3.0365, en: 5.2965 };
const WM = (h, lang) => { const k = 'en'; return `<svg class="wm" height="${h}" width="${Math.round(h * WM_VB[k])}" aria-hidden="true"><use href="#lg-${k}"/></svg>`; };
