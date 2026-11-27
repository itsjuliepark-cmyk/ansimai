/* ============================================================ care loop: AI booking, visits, results, ongoing care
   After the plan, Ansim AI books the visits (online scheduling or a phone call to the clinic), waits on referrals and
   prior authorization, reminds, then takes the results back (records network, claims, files the AI reads), re-runs the
   engine and books the next step. A demo clock moves time forward one notification at a time. */
const AC = window.AnsimCare;
const T = (ko, en) => ({ ko, en });
const cToday = () => (S.care ? S.care.today : AS_OF);
const cAdd = (iso, n) => A.iso(new Date(A.D(iso).getTime() + n * 864e5));
const cDiff = (a, b) => Math.round((A.D(b) - A.D(a)) / 864e5);
const cWeekday = iso => { const d = A.D(iso).getUTCDay(); return d === 0 ? cAdd(iso, 1) : d === 6 ? cAdd(iso, 2) : iso; };
function cDate(iso, o) {
  if (!iso) return '';
  const x = A.D(iso), yr = o && o.year;
  if (ko()) return `${yr ? x.getUTCFullYear() + '년 ' : ''}${x.getUTCMonth() + 1}월 ${x.getUTCDate()}일${o && o.dow ? ` (${'일월화수목금토'[x.getUTCDay()]})` : ''}`;
  return x.toLocaleDateString(LOCALE[LL()] || 'en-US', Object.assign({ month: 'short', day: 'numeric', timeZone: 'UTC' }, o && o.dow ? { weekday: 'short' } : {}, yr ? { year: 'numeric' } : {}));
}
function cTime(hm) {
  if (!hm) return '';
  const [h, m] = hm.split(':').map(Number);
  if (ko()) return `${h < 12 ? '오전' : '오후'} ${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')}`;
  return new Date(Date.UTC(2026, 0, 1, h, m)).toLocaleTimeString(LOCALE[LL()] || 'en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'UTC' });
}
const cWhen = a => `${cDate(a.date, { dow: true })} ${cTime(a.time)}`;
const cMinus = (hm, min) => { const [h, m] = hm.split(':').map(Number), x = h * 60 + m - min; return `${String(Math.floor(x / 60)).padStart(2, '0')}:${String(x % 60).padStart(2, '0')}`; };
function mLang() { const P = persona(); return (P && MLANG[P.country]) || MLANG[S.p.country] || 'ko'; }
// clinicians' languages are listed by spoken language: Traditional and Simplified Chinese readers both get Mandarin
const mSpoken = () => (mLang() === 'zht' ? 'zh' : mLang());
const langName = c => tx(LANG[c === 'zht' ? 'zh' : c] || LANG.ko);
const cBr = () => S.prod === 'bridge';
const cPlan = () => (cBr() ? (['emp', 'aca'].includes(S.jr && S.jr.ins) ? 'EMP' : 'MA') : (S.p.plan === 'EMP' ? 'EMP' : 'MA'));
// the pilot has no partner network: Korean-speaking local practices, booked by phone, coverage checked on the call
const cCity = () => (cBr() && S.jr && S.jr.city) || ((persona() || {}).city) || 'Los Angeles';
const cProv = stop => AC.providers(cCity(), stop, cBr() ? { lang: 'ko', generic: true } : null);
const cIns = () => (cBr() && S.jr ? S.jr.ins : null);

/* ---------- the profile the engine sees: intake plus the visits whose results are in (files only once read) ---------- */
let cpMemo = { k: null, p: null };
function careVisits() {
  const C = S.care; if (!C) return [];
  return C.visits.filter(v => C.appts.some(a => a.visit === v.id) && (!v.docs || C.read[v.id]));
}
function careP(asOf, skip) {
  const C = S.care; if (!C) return S.p;
  const at = asOf || C.today, vs = careVisits().filter(v => v.id !== skip);
  const k = at + '|' + (skip || '') + JSON.stringify(vs) + JSON.stringify(S.p);
  if (cpMemo.k === k) return cpMemo.p;
  return (cpMemo = { k, p: A.careApply(S.p, vs, at) }).p;
}
const careEvalAt = (at, skip) => A.evaluate(careP(at, skip), { asOf: at });

/* ---------- where each item is done ---------- */
const IMG_CPT = new Set(['74183', '74181', '74178', '76700', '91200', '77080', '76705', '76706', '77067', '71271', '76770']);
function careStop(it) {
  if (AC.ITEM_STOP[it.id]) return AC.ITEM_STOP[it.id];
  if (/^(mammo_biopsy|breast_us_bx|mammo_add|mammo_short|breast_us_add|breast_us_fu)$/.test(it.id)) return 'breast';
  if (it.tier === 'urgent') return 'urgent';
  if (/^(hbv_relink|hcv_rna)$/.test(it.id)) return 'hep';
  const s = stopOf(it);
  if (s === 'pcp' && (it.tests || []).some(x => IMG_CPT.has(x.cpt))) return 'img';
  return s;
}
function carePrefs() {
  const P = persona(), age = 2026 - (S.p.birthYear || (P && P.birthYear) || 1970);
  return { lang: mLang() !== 'en', sex: 'any', time: age >= 60 ? 'am' : 'any', ride: cPlan() === 'MA' && !cBr(), interp: true, family: false };
}
function careSel() {
  const r = evalMe(), pk = cPlan();
  return r.items.filter(i => ['urgent', 'now', 'next'].includes(i.tier)).filter(i => i.tier === 'urgent' || (S.book[i.id] && S.where[i.id] !== 'kr' && (cBr() || coverOf(i, pk, { left: 0 }).group !== 'self')));
}
function careFetchable() { const sc = AC.SCEN[S.persona] || []; return evalMe().items.filter(i => i.sinceDone && sc.some(v => v.fetch === i.id)); }

/* ---------- results for members without a script: plausible and mostly reassuring ---------- */
const GEN_FU = {
  lipid_recheck: { lines: [['LDL 콜레스테롤', '92 mg/dL']], close: T('스타틴 뒤 LDL 92: 효과 확인', 'LDL 92 on the statin') },
  bmp_recheck: { lines: [['칼륨', '4.5 mmol/L']], close: T('칼륨과 크레아티닌 안정: 약 계속', 'potassium and creatinine stable; continue') },
  iron_recheck: { lines: [['혈색소', '12.1 g/dL']], close: T('혈색소 회복 중: 철분 3개월 더', 'hemoglobin rising; iron 3 more months') },
  hp_confirm: { lines: [['헬리코박터 요소호기검사', '음성', 'Negative']], ans: { hp: 'pos_treated_confirmed' }, close: T('요소호기검사 음성: 제균 성공', 'breath test negative: eradicated') },
  hbv_vaccine: { rx: [{ k: 'hepb_vax', of: 2, name: T('B형간염 백신 (2회 접종형)', 'Hepatitis B vaccine (2-dose)') }] },
  hbv_monitor: { lines: [['HBV DNA', '1,900 IU/mL', '1,900 IU/mL'], ['ALT (SGPT)', '31 U/L']], close: T('HBV DNA 1,900, ALT 31: 치료 없이 6개월마다 관찰', 'HBV DNA 1,900, ALT 31: monitor every 6 months') },
  breast_fu: { lines: [['유방 초음파', '좌측 2시 섬유선종 1.1 cm, 크기 변화 없음 (BI-RADS 2)', 'Left 2 o\'clock fibroadenoma 1.1 cm, stable (BI-RADS 2)']], close: T('크기 변화 없음: 정기 검진으로', 'stable: back to routine screening') },
  dxa_repeat: { lines: [['골밀도', '요추 T-score -2.1', 'Lumbar spine T-score -2.1']], close: T('골밀도 큰 변화 없음', 'bone density stable') },
  nephro_fu: { lines: [['신사구체여과율', '48 mL/min/1.73m²'], ['소변 알부민/크레아티닌 비', '74 mg/g', '74 mg/g']], close: T('신장 기능 안정, 알부민 감소', 'kidney function stable, albumin lower') },
  ref_nephro: { close: T('신장내과 진료 완료', 'seen by nephrology') },
  predm: { lines: [['당화혈색소', '5.9 %']], close: T('1년 뒤 당화혈색소 5.9%: 당뇨로 넘어가지 않았어요', 'A1c 5.9% after a year: no progression to diabetes') },
  hcc_surv: { lines: [['복부초음파', '간 실질 정상, 새 결절 없음', 'Normal liver, no new lesion'], ['AFP', '3.6 ng/mL']] }
};
function genVisit(stop, items, date, item) {
  const v = { id: `g_${stop}_${date}_${items.map(i => i.id).join('_')}`, stop, date, gen: true, src: 'fhir', lines: [], ans: {}, rx: [], close: {}, follow: [], claims: [], item: item || null };
  const lagDays = stop === 'gi' ? 3 : stop === 'program' || stop === 'nurse' ? 0 : stop === 'img' || stop === 'breast' ? 1 : 2;
  v.resDate = cAdd(date, lagDays);
  for (const it of items) {
    const g = (item ? GEN_FU[it.id] : null) || AC.GEN[it.id] || GEN_FU[it.id];
    if (!g) { v.close[it.id] = T('진료에서 확인했어요', 'addressed at the visit'); continue; }
    (g.lines || []).forEach(l => v.lines.push(Array.isArray(l) ? Object.assign({ label: l[0], value: l[1] }, l[2] ? { en: l[2] } : {}) : Object.assign({}, l)));
    Object.assign(v.ans, g.ans || {});
    (g.rx || []).forEach(x => v.rx.push(Object.assign({}, x, { start: cAdd(date, x.startOffset || 0) })));
    if (g.close) v.close[it.id] = g.close;
  }
  v.note = null;
  return v;
}

/* ---------- booking ---------- */
const SLOT = { am: ['09:00', '10:30'], pm: ['14:00', '15:30'], any: ['10:30', '14:00'] };
function careInit() {
  if (S.care) return S.care;
  return (S.care = { start: AS_OF, today: AS_OF, prefs: S.cprefs || carePrefs(), appts: [], visits: [], read: {}, seen: {}, n: 0, ev: null, run: null, cur: null, reading: null, booked0: AS_OF });
}
function careStart() {
  const sel = careSel(), fx = careFetchable();
  if (!sel.length && !fx.length) return;
  const C = careInit(); C.prefs = S.cprefs || C.prefs;
  const groups = {};
  sel.forEach(it => { const k = careStop(it); if (!k || k === 'family') return; (groups[k] = groups[k] || []).push(it); });
  const ids = [];
  ['urgent', 'pcp', 'hep', 'breast', 'img', 'gi', 'nephro', 'program'].filter(k => groups[k]).forEach(k => ids.push(careMake(k, groups[k], { first: true })));
  fx.forEach(it => ids.push(careFetch(it)));
  C.run = { ids, anim: true };
  S.booked = true; S.screen = 'bkrun'; S.itab = 'loop';
  renderPhone(); renderInspector();
  setTimeout(() => { if (S.care && S.care.run) S.care.run.anim = false; }, 9000);
}
function careMake(stop, items, opt) {
  const C = S.care, P = persona(), ml = mSpoken(), PL = PLANS[cPlan()];
  const sc = (AC.SCEN[S.persona] || []).find(v => (opt.item ? v.item === opt.item : (v.stop === stop && !v.item && !v.fetch)) && !C.visits.some(x => x.id === v.id));
  const ps = cProv(stop), urgent = items.some(i => ['urgent', 'now'].includes(i.tier));
  const fit = p => (C.prefs.lang && ml !== 'en' && !p.lang.includes(ml) ? 100 : 0) + (C.prefs.sex !== 'any' && p.sex && p.sex !== C.prefs.sex ? 25 : 0) + p.mi * 1.5 + p.first * 0.6;
  let pick = ps.slice().sort((a, b) => fit(a) - fit(b))[0]; const why = [];
  const fast = ps.filter(p => p.first <= pick.first - 10).sort((a, b) => a.first - b.first)[0];
  if ((urgent || (sc && sc.interp)) && fast && pick.first > 14) { why.push({ k: 'fast', wait: pick.first }); pick = fast; }
  const prov = Object.assign({}, pick, sc && sc.ch && !cBr() ? { ch: sc.ch } : {});
  const interp = ml !== 'en' && !prov.lang.includes(ml);
  const steps = new Set(items.flatMap(i => coverOf(i, cPlan(), { left: 0 }).steps || []));
  const needs = opt.first && !cBr() ? (sc && sc.needs ? sc.needs.slice() : ['ref', 'pa'].filter(s => steps.has(s))) : [];
  const pcp = C.appts.find(a => a.stop === 'pcp' && a.first);
  let date, time, shift = 0;
  if (sc && AC.dayISO(sc.day) <= cAdd(C.today, 1)) shift = cDiff(AC.dayISO(sc.day), cWeekday(cAdd(C.today, 3)));
  if (sc) { date = AC.dayISO(sc.day + shift); time = sc.time; }
  else if (opt.item) { date = cWeekday(cAdd(C.today, Math.max(3, opt.due ? cDiff(C.today, opt.due) - 2 : 3))); time = stop === 'lab' ? '08:00' : SLOT[C.prefs.time][0]; }
  else { date = cWeekday(cAdd(AS_OF, prov.first + (stop === 'urgent' ? -prov.first + 2 : stop === 'pcp' ? 0 : stop === 'program' ? 7 : 14))); time = stop === 'gi' ? '08:00' : SLOT[C.prefs.time][items.length % 2]; }
  const refDate = needs.includes('ref') ? (pcp ? pcp.date : cWeekday(cAdd(C.today, 4))) : null;
  const paDate = needs.includes('pa') ? cWeekday(cAdd(refDate || C.today, 3)) : null;
  const bookOn = paDate || refDate || C.today;
  if (!sc && date <= bookOn) date = cWeekday(cAdd(bookOn, 7));
  const v = sc ? AC.visitAbs(sc, shift) : genVisit(stop, items, date, opt.item);
  if (!C.visits.some(x => x.id === v.id)) C.visits.push(v);
  const a = { id: 'a' + (++C.n), stop, items: items.map(i => i.id), titles: items.map(i => i.title), prov, date, time, ch: prov.ch, needs, refDate, paDate, bookOn, interp, ride: !!(C.prefs.ride && cPlan() === 'MA' && !cBr()), why, conf: `HB-${String(4000 + (hashN(S.persona + stop + date) % 5999))}`, visit: v.id, first: !!opt.first, item: opt.item || null, made: C.today };
  C.appts.push(a);
  return a.id;
}
function hashN(s) { let h = 11; for (const ch of String(s)) h = (h * 33 + ch.charCodeAt(0)) % 1000003; return h; }
function careFetch(it) {
  const C = S.care, P = persona(), sc = (AC.SCEN[S.persona] || []).find(v => v.fetch === it.id), v = AC.visitAbs(sc);
  if (!C.visits.some(x => x.id === v.id)) C.visits.push(v);
  const prov = cProv(sc.stop).slice(-1)[0];
  const a = { id: 'a' + (++C.n), kind: 'fetch', stop: sc.stop, items: [it.id], titles: [it.title], prov: Object.assign({}, prov, { doc: null }), date: null, time: null, ch: 'records', needs: [], bookOn: C.today, resDate: v.resDate, visit: v.id, why: [], made: C.today };
  C.appts.push(a); return a.id;
}
function careBookItem(id) {
  const C = S.care; if (!C) return;
  const it = evalMe().items.find(i => i.id === id); if (!it) return;
  const stop = FU_STOP[it.id] || careStop(it), a = careMake(stop === 'urgent' ? 'pcp' : stop, [it], { item: id, due: it.care && it.care.due });
  C.run = { ids: [a], anim: true }; S.screen = 'bkrun'; closeShare(); renderPhone(); renderInspector();
  setTimeout(() => { if (S.care && S.care.run) S.care.run.anim = false; }, 5000);
}
const apptFor = id => (S.care ? S.care.appts.filter(a => a.items.includes(id)).sort((x, y) => String(y.made).localeCompare(String(x.made)))[0] : null);
function apStatus(a) {
  const C = S.care, v = C.visits.find(x => x.id === a.visit), today = C.today;
  if (a.kind === 'fetch') return v && v.resDate <= today ? (v.docs && !C.read[v.id] ? 'unread' : 'done') : 'fetching';
  if (today < a.bookOn) return 'pending';
  if (today < a.date) return 'booked';
  if (today === a.date) return 'today';
  if (v && v.resDate > today) return 'visited';
  return v && v.docs && !C.read[v.id] ? 'unread' : 'done';
}

/* ---------- what each stop needs from the member ---------- */
function prepOf(a) {
  const ids = a.items.join(' '), o = [];
  if (a.kind === 'fetch') return o;
  if (a.stop === 'gi') {
    if (/crc|colo|anemia/.test(ids) || a.prov && /colon/i.test(ids)) o.push(T('이틀 전부터 씨 있는 과일과 잡곡을 피하고, 전날 저녁과 당일 새벽 두 번에 나눠 장 정결제를 드세요.', 'From 2 days before, avoid seeds and whole grains; take the bowel prep in two doses, the evening before and early that morning.'));
    o.push(T('전날 밤 12시부터 물 말고는 드시지 마세요.', 'Nothing but water after midnight.'));
    o.push(T('수면 내시경이라 혼자 운전해서 돌아갈 수 없어요. 함께 갈 분이나 교통편이 필요해요.', 'Sedation means you cannot drive home; bring someone or use the ride.'));
  } else if (a.stop === 'lab' && /hp_confirm/.test(ids)) {
    o.push(T('검사 2주 전부터 위산 억제제(PPI)를 쉬고, 1시간 전부터는 드시지 마세요.', 'Stop acid-reducing medicine (PPI) 2 weeks before, and do not eat for an hour before.'));
  } else if (a.stop === 'lab' || (a.stop === 'pcp' && /predm|lipid|dm_|ckd|statin|anemia|hbv/.test(ids))) {
    o.push(T('공복 채혈이 있어요. 전날 밤 10시 이후 물 말고는 드시지 마세요.', 'Fasting blood draw: nothing but water after 10 pm the night before.'));
  }
  if (a.stop === 'img' && /osteo|dxa/.test(ids)) o.push(T('검사 24시간 전부터 칼슘제를 쉬고, 금속 없는 옷을 입으세요.', 'Skip calcium pills for 24 hours; wear clothes without metal.'));
  if (a.stop === 'img' && /liver_lesion/.test(ids)) o.push(T('4시간 금식하고, 조영제 알레르기가 있으면 미리 알려 주세요.', 'Fast for 4 hours; tell us about any contrast allergy.'));
  if (a.stop === 'breast') o.push(T('당일 겨드랑이에 데오드란트나 파우더를 바르지 마세요. 아스피린 같은 약은 미리 의사와 상의해요.', 'No deodorant or powder that day; check blood thinners such as aspirin with the doctor first.'));
  if (a.stop === 'pcp' || a.stop === 'urgent' || a.stop === 'hep' || a.stop === 'nephro') o.push(T('드시는 약 봉투와 앱의 영어 요청서를 챙기세요. 요청서는 저희가 진료실에 미리 보냈어요.', 'Bring your medicines and the English request in the app; we sent it to the office ahead.'));
  if (a.stop === 'program') o.push(T('편한 옷으로 오세요. 첫날 체중을 재요.', 'Wear comfortable clothes; weight is measured on day one.'));
  return o;
}
const CSTOP = k => tx((AC.STOPS[k] || AC.STOPS.pcp).name);
const what = a => a.titles.map(x => tx(x)).join(', ');
function apWhy(a) {
  const ml = mSpoken(), out = [];
  if (a.kind === 'fetch') return out;
  if (a.prov.lang.includes(ml) && ml !== 'en') out.push(t(`${langName(ml)} 진료`, `${langName(ml)}-speaking`));
  if (a.interp) out.push(t(`${langName(ml)} 의료통역 예약`, `${langName(ml)} interpreter booked`));
  if (a.prov.sex && S.care.prefs.sex === a.prov.sex) out.push(a.prov.sex === 'F' ? t('여성 의사', 'Woman doctor') : t('남성 의사', 'Man doctor'));
  out.push(t(`${a.prov.mi}마일`, `${a.prov.mi} mi`));
  out.push(cBr() ? (cIns() === 'none' ? t('보험 없이 현금가 확인', 'Self-pay price checked') : t('보험 받는지 전화로 확인', 'Insurance checked by phone')) : t('보험 네트워크 안', 'In network'));
  return out;
}

/* ---------- the phone call to the clinic: English, with the member's own language underneath ---------- */
function callLines(a) {
  const P = persona(), ml = mSpoken(), nm = (P && P.nameEn) || S.p.nameEn || 'the patient', by = S.p.birthYear || (P && P.birthYear) || 1960, bm = (P && P.birthMonth) || 4, bd = 3 + (hashN(S.persona) % 25);
  const dob = `${String(bm).padStart(2, '0')}/${String(bd).padStart(2, '0')}/${by}`, mid = memberNo(S.persona).slice(-4);
  const BI = { medicare: ['Medicare', '메디케어'], emp: ['an employer PPO', '회사 보험 PPO'], aca: ['an ACA marketplace plan', '오바마케어 플랜'], medicaid: ['Medi-Cal', '메디캘'], dk: ['a plan she will confirm at check-in', '접수 때 확인할 보험'] }[cIns()];
  const planEn = cBr() ? (BI ? BI[0] : '') : cPlan() === 'MA' ? 'Pacific Hanbit Medicare Advantage HMO' : 'Pacific Hanbit employer PPO', planKo = cBr() ? (BI ? BI[1] : '') : cPlan() === 'MA' ? '퍼시픽 한빛 메디케어 어드밴티지 HMO' : '퍼시픽 한빛 직장 보험 PPO';
  const org = a.prov.org.en, docS = a.prov.doc ? `Dr. ${a.prov.doc.split(' ').pop()}` : 'the provider', docK = a.prov.doc ? `${a.prov.doc.split(' ').pop()} 선생님` : '담당 의사';
  const dEn = A.D(a.date).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC' }), tEn = new Date(Date.UTC(2026, 0, 1, +a.time.slice(0, 2), +a.time.slice(3))).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'UTC' });
  const alt = cAdd(a.date, 13), altEn = A.D(cWeekday(alt)).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC' });
  const wEn = a.stop === 'gi' ? (a.items.some(i => /crc|colo|anemia/.test(i)) ? 'an upper endoscopy and colonoscopy' : 'an upper endoscopy with biopsies') : a.stop === 'breast' ? 'an ultrasound-guided breast biopsy' : a.stop === 'nephro' ? 'a new-patient nephrology visit' : a.stop === 'hep' ? 'a new-patient hepatology visit' : `a visit for ${a.titles.map(x => x.en.toLowerCase()).join(', ')}`;
  const wKo = a.stop === 'gi' ? (a.items.some(i => /crc|colo|anemia/.test(i)) ? '위내시경과 대장내시경' : '조직검사를 포함한 위내시경') : a.stop === 'breast' ? '초음파 유도 유방 조직검사' : a.stop === 'nephro' ? '신장내과 초진' : a.stop === 'hep' ? '간 전문의 초진' : '진료';
  const lnEn = (LANG[ml] || LANG.ko).en, lnKo = (LANG[ml] || LANG.ko).ko;
  const pcp = S.care.appts.find(x => x.stop === 'pcp' && x.first);
  const refDoc = pcp && pcp.prov.doc ? pcp.prov.doc.split(' ').pop() : 'Park';
  const prepEn = a.stop === 'gi' ? 'Nothing to eat after midnight, and she needs a ride home after sedation. We will mail the bowel prep instructions too.' : a.stop === 'breast' ? 'No deodorant that day, and please arrive 15 minutes early.' : 'Please bring a medication list and arrive 15 minutes early.';
  const prepKo = a.stop === 'gi' ? '자정 이후 금식이고, 수면 내시경이라 귀가할 때 교통편이 필요해요. 장 정결 안내문도 보내 드릴게요.' : a.stop === 'breast' ? '당일 데오드란트는 바르지 마시고 15분 일찍 오세요.' : '드시는 약 목록을 가져오시고 15분 일찍 오세요.';
  const L = [
    ['fd', `${org}, this is Maria. How can I help you?`, `${tx(a.prov.org)}, 마리아입니다. 무엇을 도와드릴까요?`],
    cBr() ? ['ai', `Hi Maria. This is Hana, an AI assistant from Ansim, calling for a patient who would like to come in. I'd like to schedule ${wEn}.`, `안녕하세요. 저는 안심의 AI 비서 하나예요. 진료를 받고 싶은 환자분 대신 전화드렸어요. ${wKo} 예약을 하고 싶어요.`] : ['ai', `Hi Maria. This is Hana, an AI assistant from Ansim Care, calling on behalf of a member of Pacific Hanbit Medical Group. I'd like to schedule ${wEn}.`, `안녕하세요. 저는 안심 케어의 AI 비서 하나예요. 퍼시픽 한빛 메디컬그룹 회원을 대신해 전화드렸어요. ${wKo} 예약을 잡고 싶어요.`],
    ['fd', 'Sure. Is the patient new to us?', '네, 처음 오시는 환자분인가요?'],
    cBr() ? (cIns() === 'none' ? ['ai', `Yes, a new patient: ${nm}, date of birth ${dob}. She does not have insurance yet. What is your self-pay price, and do you offer a sliding fee?`, `네, 처음이에요. ${nm}, 생년월일 ${dob}. 아직 보험이 없으세요. 현금가가 얼마이고, 소득에 따른 할인이 있나요?`] : ['ai', `Yes, a new patient: ${nm}, date of birth ${dob}. She has ${planEn}. Do you accept it?`, `네, 처음이에요. ${nm}, 생년월일 ${dob}. ${planKo}이 있으세요. 받으시나요?`]) : ['ai', `Yes, a new patient: ${nm}, date of birth ${dob}. Insurance is ${planEn}, member ID ending in ${mid}.`, `네, 처음이에요. ${nm}, 생년월일 ${dob}. 보험은 ${planKo}, 회원번호 끝자리 ${mid}예요.`],
    cBr() ? (cIns() === 'none' ? ['fd', 'New-patient visits are $120 self-pay, and we have a sliding-fee program. Labs are billed separately.', '초진 현금가는 120달러이고, 소득에 따른 할인 제도가 있어요. 검사비는 따로예요.'] : ['fd', cIns() === 'dk' ? 'Sure, we will verify it when she checks in.' : `Yes, we accept ${planEn}.`, cIns() === 'dk' ? '네, 접수할 때 확인해 드릴게요.' : `네, ${planKo} 받아요.`]) : null,
    a.needs && a.needs.includes('ref') ? ['ai', `Dr. ${refDoc}'s referral was sent electronically${a.needs.includes('pa') ? ', and prior authorization was approved this morning' : ''}.`, `${refDoc} 선생님 의뢰서는 전자로 보냈고${a.needs.includes('pa') ? ', 보험 사전승인도 오늘 아침 나왔어요' : '요'}.`] : null,
    ['fd', `Thanks, I see it. The first opening with ${docS} is ${altEn}.`, `확인했어요. ${docK} 첫 빈자리는 ${cDate(cWeekday(alt), { dow: true })}이에요.`],
    ['ai', `${S.care.prefs.time === 'pm' ? 'She prefers afternoons.' : 'She prefers mornings.'} Is there anything sooner, even with another doctor who speaks ${lnEn}?`, `${S.care.prefs.time === 'pm' ? '오후가 좋으시대요.' : '오전이 좋으시대요.'} ${lnKo} 하시는 다른 선생님이라도 더 빠른 날이 있을까요?`],
    ['fd', `Let me check. ${dEn} at ${tEn} works with ${docS}.`, `잠시만요. ${cDate(a.date, { dow: true })} ${cTime(a.time)}, ${docK}로 가능해요.`],
    a.interp ? ['ai', `Great. She prefers ${lnEn}. Could you book a qualified ${lnEn} medical interpreter for the visit?`, `좋아요. ${lnKo}를 편해하세요. 진료에 ${lnKo} 의료통역사를 붙여 주실 수 있나요?`] : ['ai', `Great. She prefers ${lnEn}. Does ${docS} speak ${lnEn}?`, `좋아요. ${lnKo}를 편해하세요. ${docK}께서 ${lnKo}를 하시나요?`],
    a.interp ? ['fd', 'Yes. We will add a video interpreter, at no cost to the patient.', '네, 화상 통역을 붙여 드릴게요. 환자분 비용은 없어요.'] : ['fd', `Yes, ${docS} speaks ${lnEn}.`, `네, ${docK}께서 ${lnKo}를 하세요.`],
    ['ai', `To confirm: ${dEn} at ${tEn}, ${docS}, ${a.prov.addr}. Any preparation?`, `확인할게요. ${cDate(a.date, { dow: true })} ${cTime(a.time)}, ${docK}, ${a.prov.addr}. 준비할 게 있을까요?`],
    ['fd', prepEn, prepKo],
    ['ai', `Thank you. I'll send that to her in ${lnEn}. May I have a confirmation number?`, `감사해요. ${lnKo}로 전해 드릴게요. 예약 번호를 알려 주시겠어요?`],
    ['fd', `It's ${a.conf}.`, `${a.conf}예요.`],
    ['ai', `${a.conf}. Thanks, Maria. Have a good day.`, `${a.conf}, 감사합니다. 좋은 하루 보내세요.`]
  ].filter(Boolean);
  return L.map(([who, en, kr]) => ({ who, en, tr: ml === 'ko' ? kr : null }));
}
function openCall(id) {
  const a = S.care.appts.find(x => x.id === id); if (!a) return;
  inPhone(() => {
    closeShare();
    const ls = callLines(a), sec = 120 + (hashN(a.conf) % 90);
    const w = document.createElement('div'); w.className = 'ssw on';
    w.innerHTML = `<div class="ss-back" data-act="sclose"></div><div class="ss cxs" role="dialog" aria-modal="true" aria-labelledby="cl-h"><div class="ss-grab"></div><h3 id="cl-h">${t('AI가 병원에 건 전화', 'The AI call to the clinic')}</h3>
    <p class="ss-sub">${esc(tx(a.prov.org))}, ${t(`영어 통화 ${Math.floor(sec / 60)}분 ${sec % 60}초`, `English, ${Math.floor(sec / 60)} min ${sec % 60} s`)}</p>
    <ul class="cl-rules"><li>${ic('check', 'sm')}${t('AI라고 먼저 밝혀요', 'Says it is an AI first')}</li><li>${ic('check', 'sm')}${t('예약에 필요한 정보만 전해요', 'Shares only what booking needs')}</li><li>${ic('check', 'sm')}${t('끝에 예약 내용을 다시 확인해요', 'Reads the booking back')}</li></ul>
    <div class="cl-log">${ls.map(l => `<div class="cl-b ${l.who}"><span class="cl-w">${l.who === 'ai' ? t('안심 AI', 'Ansim AI') : t('병원 접수', 'Front desk')}</span><p lang="en">${esc(l.en)}</p>${l.tr ? `<p class="cl-tr">${esc(l.tr)}</p>` : ''}</div>`).join('')}</div>
    <p class="fine">${t('데모용 통화 기록이에요. 실제 서비스에서는 통화 녹음과 요약을 회원 동의 아래 보관해요.', 'A demo transcript. In service, recordings and summaries are kept with member consent.')}</p>
    <button class="btn sec ss-x" data-act="sclose">${t('닫기', 'Close')}</button></div>`;
    $('.screen').appendChild(w);
  });
}

/* ---------- events and the demo clock ---------- */
const evKey = e => `${e.kind}:${e.a ? e.a.id : ''}:${e.vid || ''}:${e.id || ''}:${e.date}`;
const EV_ORDER = { booked: 0, visit: 1, result: 2, due: 3 };
// the demo follows two years of care
const CARE_HORIZON = 730;
// follow-up bookings go where the recheck is done
const FU_STOP = { predm: 'lab', dm_screen: 'lab', hcc_surv: 'img', ckd: 'lab' };
function careEvents() {
  const C = S.care; if (!C) return [];
  const E = [];
  for (const a of C.appts) {
    const v = C.visits.find(x => x.id === a.visit);
    if (a.kind === 'fetch') { if (v) E.push({ date: v.resDate, kind: 'result', vid: v.id, a }); continue; }
    if (a.bookOn > a.made) E.push({ date: a.bookOn, kind: 'booked', a });
    E.push({ date: a.date, kind: 'visit', a });
    if (v && ((v.lines || []).length || v.docs || (v.ref || []).length || (v.follow || []).length || Object.keys(v.close || {}).length)) E.push({ date: v.resDate, kind: 'result', vid: v.id, a });
  }
  const r = evalMe();
  for (const it of r.items) {
    if (['done', 'info'].includes(it.tier) || !it.care) continue;
    const due = it.care.due || (it.care.kind === 'ref' ? cAdd(it.care.from, 1) : null); if (!due) continue;
    if (it.care.kind === 'confirmed' || cDiff(C.start, due) > CARE_HORIZON) continue;
    const a = apptFor(it.id); if (a && a.made >= (it.care.start || it.care.from || '0')) continue;
    E.push({ date: due < cAdd(C.today, 10) ? cAdd(C.today, 1) : cAdd(due, -10), kind: 'due', id: it.id, title: it.title, due });
  }
  return E.sort((x, y) => x.date.localeCompare(y.date) || EV_ORDER[x.kind] - EV_ORDER[y.kind]);
}
const careUpcoming = () => careEvents().filter(e => !S.care.seen[evKey(e)] && e.date >= S.care.today);
function careNext(jump) {
  const C = S.care; if (!C) return;
  const evs = careUpcoming(); let e = evs[0];
  if (jump) { const j = evs.find(x => x.kind === 'result' || x.kind === 'due'); if (j) { evs.forEach(x => { if (x !== j && (x.date < j.date || (x.date === j.date && EV_ORDER[x.kind] < EV_ORDER[j.kind]))) C.seen[evKey(x)] = 1; }); e = j; } }
  if (!e) return;
  C.today = e.date; C.seen[evKey(e)] = 1; C.ev = e;
  S.screen = 'clock'; closeShare(); renderPhone(); renderInspector();
  if (S.view === 'console' && S.csec === 'loop') renderConsole();
}
function careOpenEv(pick) {
  const C = S.care, e = C.ev; if (!e) return;
  if (e.kind === 'result') { C.cur = e.vid; S.screen = 'cres'; }
  else if (e.kind === 'booked') { C.run = { ids: [e.a.id], anim: false }; S.screen = 'bkrun'; }
  else if (e.kind === 'due' && pick === 'book') { careBookItem(e.id); return; }
  else S.screen = 'care';
  renderPhone(); renderInspector();
}
function evMsg(e) {
  const C = S.care, a = e.a;
  if (e.kind === 'visit') { const pr = prepOf(a)[0]; return { h: t(`오늘 ${cTime(a.time)} ${CSTOP(a.stop)}`, `Today ${cTime(a.time)}: ${CSTOP(a.stop)}`), x: `${tx(a.prov.org)}. ${a.ride ? t(`교통편이 ${cTime(cMinus(a.time, 50))}에 집 앞으로 가요. `, `Your ride arrives at ${cTime(cMinus(a.time, 50))}. `) : ''}${pr ? tx(pr) : ''}` }; }
  if (e.kind === 'result') { const v = C.visits.find(x => x.id === e.vid); return { h: a && a.kind === 'fetch' ? t('받아 온 검사 결과가 도착했어요', 'The result we requested has arrived') : t(`${CSTOP(v.stop)} 결과가 도착했어요`, `${CSTOP(v.stop)} results are in`), x: v.docs ? t(`${tx(v.docs.title)}가 왔어요. AI가 읽고 쉽게 정리해 드릴게요.`, `${tx(v.docs.title)} arrived. The AI reads it and explains it simply.`) : t('결과와 바뀐 안내를 확인하세요.', 'See the results and what changed in your plan.') }; }
  if (e.kind === 'booked') { const pa = a.needs.includes('pa'), rf = a.needs.includes('ref'), call = a.ch === 'call';
    const why = pa ? (call ? t('의뢰서와 보험 승인이 나와서 AI가 병원에 전화해서 잡았어요.', 'Referral and approval came through, so the AI called the clinic and booked it.') : t('의뢰서와 보험 승인이 나와서 온라인으로 바로 잡았어요.', 'Referral and approval came through, so it was booked online.'))
      : rf ? (call ? t('의뢰서가 나와서 AI가 병원에 전화해서 잡았어요.', 'The referral came through, so the AI called the clinic and booked it.') : t('의뢰서가 나와서 온라인으로 바로 잡았어요.', 'The referral came through, so it was booked online.'))
      : (call ? t('AI가 병원에 전화해서 잡았어요.', 'The AI called the clinic and booked it.') : t('온라인으로 바로 잡았어요.', 'It was booked online.'));
    return { h: t(`${CSTOP(a.stop)} 예약을 잡았어요`, `${CSTOP(a.stop)} is booked`), x: `${cWhen(a)}, ${tx(a.prov.org)}. ${why}` }; }
  return { h: t(`${tx(e.title)}: 예약할 때예요`, `${tx(e.title)}: time to book`), x: t(`${cDate(e.due, { dow: true })} 무렵이에요. AI가 예약해 드릴까요?`, `Due around ${cDate(e.due, { dow: true })}. Shall the AI book it?`) };
}
function rClock(b) {
  const e = S.care.ev, m = evMsg(e);
  const hh = e.kind === 'visit' ? cMinus(e.a.time, 90) : e.kind === 'result' ? '18:20' : e.kind === 'booked' ? '11:05' : '09:10';
  b.innerHTML = `<div class="lock"><div class="lk-d">${esc(cDate(e.date, { dow: true }))}</div><div class="lk-t">${hh.replace(/^0/, '')}</div>
  <div class="lk-n"><button class="lk-card" data-act="cevopen"><span class="lk-h"><span class="lk-app">${SYM(20)}${esc(cBr() ? jrApp() : LL() === 'ko' ? '카카오톡 알림톡' : messenger())}</span><span>${t('지금', 'now')}</span></span><b>${esc(m.h)}</b><span class="lk-x">${esc(m.x)}</span></button>
  ${e.kind === 'due' ? `<div class="lk-acts"><button class="btn" data-act="cevopen" data-v="book">${ic('spark')}${t('AI에게 예약 맡기기', 'Have the AI book it')}</button><button class="btn sec" data-act="cevopen">${t('나중에', 'Later')}</button></div>` : ''}</div>
  <div class="lk-hint">${t('데모 시계를 다음 알림으로 옮겼어요. 알림을 누르면 열려요.', 'The demo clock moved to the next notification. Tap to open.')}</div></div>`;
}

/* ---------- screens: preferences, booking run ---------- */
function rBkpref(b, f) {
  const p = S.cprefs = S.cprefs || carePrefs(), ml = mSpoken();
  const sw = (k, h, s, dis) => `<button class="switch" role="switch" data-act="cpref" data-v="${k}" aria-checked="${!!p[k]}" ${dis ? 'disabled' : ''}><span class="sw"></span><span><b>${h}</b><span>${s}</span></span></button>`;
  const seg = (k, opts) => `<div class="cseg" role="radiogroup">${opts.map(([v, l]) => `<button role="radio" aria-checked="${p[k] === v}" data-act="cpref" data-v="${k}|${v}">${l}</button>`).join('')}</div>`;
  b.innerHTML = `${backBtn('book', t('예약 도움으로', 'Back to booking'))}<h2 class="qt">${t('어떻게 잡아 드릴까요?', 'How should we book?')}</h2><p class="jsub">${t('안심 AI가 보험 네트워크 안에서 병원을 고르고, 온라인 예약이나 전화로 대신 잡아요. 의뢰서와 보험 승인도 챙겨요.', 'Ansim AI picks in-network clinics and books online or by phone for you, including referrals and plan approvals.')}</p>
  ${ml !== 'en' ? sw('lang', t(`${langName(ml)} 진료 가능한 의사 먼저`, `${langName(ml)}-speaking doctors first`), t('없거나 너무 늦으면 무료 의료통역을 붙여 더 빨리 잡아요.', 'If none, or too late, a free medical interpreter is booked for a sooner visit.')) : ''}
  <div class="cpf"><b>${t('의사 성별', 'Doctor')}</b>${seg('sex', [['any', t('상관없음', 'Any')], ['F', t('여성', 'Woman')], ['M', t('남성', 'Man')]])}</div>
  <div class="cpf"><b>${t('시간', 'Time')}</b>${seg('time', [['am', t('오전', 'Morning')], ['pm', t('오후', 'Afternoon')], ['any', t('상관없음', 'Any')]])}</div>
  ${cPlan() === 'MA' ? sw('ride', t('왕복 교통편도 예약', 'Book a round-trip ride'), t('보험 혜택이라 무료예요 (예시 플랜 연 24회).', 'A plan benefit, free (example plan: 24 one-way trips a year).')) : ''}
  ${sw('family', t('가족에게도 일정 알림', 'Share the schedule with family'), t('동의하시면 자녀분 휴대폰에도 일정과 준비 사항이 가요.', 'With your consent, a family member gets dates and instructions too.'))}
  <div class="know">${ic('info')}<span>${t('병원에 전화할 때 AI라고 먼저 밝히고, 예약에 필요한 정보(이름, 생년월일, 보험 번호)만 전해요. 진료 결과는 회원님이 동의한 경로로만 받아요.', 'On calls the AI says it is an AI and shares only what booking needs (name, date of birth, member ID). Results come back only through channels you allow.')}</span></div>`;
  f.innerHTML = `<button class="btn" data-act="cstart">${ic('spark')}${t('이 조건으로 AI 예약 시작', 'Start AI booking')}</button>`;
}
function stepsOf(a) {
  const C = S.care, ml = mSpoken(), st = apStatus(a), S2 = [];
  const spec = tx((AC.STOPS[a.stop] || AC.STOPS.pcp).spec);
  if (a.kind === 'fetch') {
    S2.push({ i: 'search', h: t(`${tx(a.prov.org)}에 결과 요청`, `Requested the result from ${tx(a.prov.org)}`), s: t('전국 의료정보망(TEFCA 개인 열람)으로, 회원님 동의를 받아서요.', 'Through the national records network (TEFCA individual access), with your consent.') });
    S2.push({ i: 'file', h: st === 'fetching' ? t('결과지 기다리는 중', 'Waiting for the report') : t('조직검사 결과지를 받았어요 (PDF)', 'Pathology report received (PDF)'), s: t('보통 1~2일 걸려요. 오면 AI가 읽어요.', 'Usually 1 to 2 days. The AI reads it when it comes.'), wait: st === 'fetching' });
    return S2;
  }
  const n = cProv(a.stop).length + 9 + (hashN(a.stop) % 14);
  S2.push({ i: 'search', h: cBr() ? t(`가까운 ${spec} ${n}곳을 찾았어요`, `Found ${n} ${spec.toLowerCase()} options nearby`) : t(`보험 네트워크 안 ${spec} ${n}곳을 찾았어요`, `Found ${n} in-network ${spec.toLowerCase()} options`), s: C.prefs.lang && ml !== 'en' ? t(`${langName(ml)} 진료, 거리, 가장 빠른 날 순으로 골랐어요.`, `Ranked by ${langName(ml)}, distance and soonest date.`) : t('거리와 가장 빠른 날 순으로 골랐어요.', 'Ranked by distance and soonest date.') });
  const fast = a.why.find(w => w.k === 'fast');
  S2.push({ i: 'user', h: a.prov.doc ? `${a.prov.doc}, ${tx(a.prov.org)}` : tx(a.prov.org), s: fast ? t(`${langName(ml)} 하는 곳은 ${Math.round(fast.wait / 7)}주 뒤라, 통역을 붙여 더 빨리 되는 곳으로 골랐어요.`, `The ${langName(ml)}-speaking option was ${Math.round(fast.wait / 7)} weeks out, so a sooner one with an interpreter was chosen.`) : '', chips: apWhy(a) });
  if (a.needs.includes('ref')) S2.push({ i: 'clip', h: t(`주치의 의뢰서: ${cDate(a.refDate, { dow: true })} 진료 때 받아요`, `Referral: at the ${cDate(a.refDate, { dow: true })} visit`), s: t('HMO 플랜이라 전문의 진료 전에 주치의 의뢰서가 있어야 해요. AI가 진료실에 요청해 둬요.', 'This HMO plan needs a referral before a specialist; the AI asks the office for it.'), wait: C.today < a.refDate });
  if (a.needs.includes('pa')) S2.push({ i: 'receipt', h: t(`보험 사전승인: ${cDate(a.paDate, { dow: true })} 승인`, `Prior authorization: approved ${cDate(a.paDate, { dow: true })}`), s: t('의뢰서와 결과지의 사유를 붙여 AI가 보험사에 전자로 신청해요. 보통 3~5일 걸려요.', 'The AI files it electronically with the reason from your records; usually 3 to 5 days.'), wait: C.today < a.paDate });
  const done = st !== 'pending';
  if (a.ch === 'call') S2.push({ i: 'phone', h: done ? t(`AI가 병원에 전화해서 ${cWhen(a)}로 잡았어요`, `The AI called and booked ${cWhen(a)}`) : t('승인이 나면 AI가 병원에 전화해서 잡아요', 'Once approved, the AI calls the clinic to book'), s: done ? t(`예약 번호 ${a.conf}. 영어로 통화했어요.`, `Confirmation ${a.conf}. The call was in English.`) : t(`${cDate(a.date)} 전후 자리를 봐 뒀어요.`, `Slots around ${cDate(a.date)} are being watched.`), call: done, wait: !done });
  else S2.push({ i: 'cal', h: done ? t(`온라인 예약 연결로 ${cWhen(a)} 확정`, `Booked online: ${cWhen(a)}`) : t('승인이 나면 온라인으로 바로 잡아요', 'Once approved, it is booked online'), s: done ? t(`병원 예약 시스템에 바로 들어갔어요. 예약 번호 ${a.conf}.`, `Written straight into the clinic's schedule. Confirmation ${a.conf}.`) : '', wait: !done });
  if (a.interp) S2.push({ i: 'globe', h: t(`${langName(ml)} 의료통역 예약 (무료)`, `${langName(ml)} medical interpreter booked (free)`), s: t('병원은 자격 있는 통역을 무료로 제공해야 해요.', 'Clinics must provide qualified interpreters at no cost.'), wait: !done });
  if (a.ride) S2.push({ i: 'home', h: t(`교통편 예약: ${cTime(cMinus(a.time, 50))}에 집 앞`, `Ride booked: pickup ${cTime(cMinus(a.time, 50))}`), s: t('보험 혜택이라 무료예요.', 'A plan benefit, free.'), wait: !done });
  if (done) S2.push({ i: 'chat', h: cBr() && !(S.jr && S.jr.kakao) ? t('준비 사항과 알림을 문자로 보냈어요', 'Instructions and reminders sent by text') : t('준비 사항과 알림을 카카오톡으로 보냈어요', 'Instructions and reminders sent'), s: t('전날 저녁과 당일 아침에 다시 알려 드려요.', 'Reminders the evening before and that morning.') });
  return S2;
}
function apCard(a, anim, base) {
  const st = apStatus(a), steps = stepsOf(a), pr = prepOf(a);
  const chip = { pending: [t('대기', 'Waiting'), 'w'], booked: [t('예약됨', 'Booked'), 'b'], today: [t('오늘', 'Today'), 'b'], visited: [t('결과 기다림', 'Awaiting results'), 'w'], unread: [t('결과 도착', 'Results in'), 'b'], done: [t('끝남', 'Done'), 'd'], fetching: [t('받는 중', 'Requesting'), 'w'] }[st];
  return `<article class="ap ${anim ? 'anim' : ''}" style="--b:${base}">
  <div class="ap-h"><span class="ap-ic">${ic(a.kind === 'fetch' ? 'file' : a.ch === 'call' ? 'phone' : 'cal')}</span><div><b>${esc(a.kind === 'fetch' ? t('결과 받아오기', 'Fetch a result') : CSTOP(a.stop))}</b><small>${esc(what(a))}</small></div><span class="apst s-${chip[1]}">${esc(chip[0])}</span></div>
  <ol class="ap-st">${steps.map((s, i) => `<li class="${s.wait ? 'wait' : ''}" style="--i:${i}"><span class="ap-si">${ic(s.wait ? 'clock' : s.i, 'sm')}</span><div><b>${esc(s.h)}</b>${s.s ? `<span>${esc(s.s)}</span>` : ''}${s.chips ? `<span class="ap-ch">${s.chips.map(c => `<i>${esc(c)}</i>`).join('')}</span>` : ''}${s.call ? `<button class="jlink sm" data-act="ccall" data-v="${a.id}">${ic('phone', 'sm')}${t('통화 내용 보기', 'Read the call')}</button>` : ''}</div></li>`).join('')}</ol>
  ${a.kind !== 'fetch' && st !== 'pending' ? `<div class="ap-cf" style="--i:${steps.length}"><div class="ap-when"><b>${esc(cWhen(a))}</b><span>${esc(a.prov.addr)}</span></div>${pr.length ? `<ul class="ap-prep">${pr.map(x => `<li>${esc(tx(x))}</li>`).join('')}</ul>` : ''}</div>` : ''}</article>`;
}
function rBkrun(b, f) {
  const C = S.care, R = C.run || { ids: C.appts.map(a => a.id) }, as = R.ids.map(id => C.appts.find(a => a.id === id)).filter(Boolean);
  const anim = R.anim && !matchMedia('(prefers-reduced-motion: reduce)').matches;
  let base = 0;
  const cards = as.map(a => { const h = apCard(a, anim, base); base += stepsOf(a).length + 1; return h; }).join('');
  const nPend = as.filter(a => apStatus(a) === 'pending').length, nOk = as.filter(a => ['booked', 'today'].includes(apStatus(a))).length;
  b.innerHTML = `${backBtn('ctohome', t('관리 홈', 'Care home'))}<h2 class="qt">${as.length > 1 ? t('AI가 예약을 잡았어요', 'The AI booked your visits') : as[0] && as[0].kind === 'fetch' ? t('AI가 결과를 받아올게요', 'The AI will fetch the result') : t('AI가 예약했어요', 'The AI booked it')}</h2>
  <p class="jsub">${as.length > 1 ? (nPend ? t(`${nOk}곳은 확정, ${nPend}곳은 의뢰서나 승인이 나오는 대로 AI가 이어서 잡아요.`, `${nOk} confirmed; ${nPend} will be booked as soon as referrals or approvals come through.`) : t(`${nOk}곳 모두 확정했어요.`, `All ${nOk} confirmed.`)) : ''}</p>
  ${cards}
  <p class="fine">${cBr() ? t('병원과 의사 이름, 주소는 예시예요. 파일럿에서는 제휴 없이 AI가 병원에 전화해서 보험과 예약을 확인해요.', 'Clinics, doctors and addresses are examples. In the pilot there are no partners: the AI calls each clinic to check insurance and book.') : t('병원과 의사 이름, 주소는 예시예요. 실제 서비스는 보험사 네트워크 정보와 병원 예약 시스템(FHIR 예약, 예약 플랫폼)을 쓰고, 연결이 안 되는 병원은 AI가 전화해요.', 'Clinics, doctors and addresses are examples. In service the plan directory and clinic scheduling (FHIR scheduling, booking platforms) are used; where there is no connection, the AI calls.')}</p>`;
  f.innerHTML = `<button class="btn" data-act="ctohome">${ic('home')}${t('관리 홈으로', 'Go to care home')}</button>`;
}

/* ---------- screen: care home ---------- */
function careTrends(r) {
  const rec = r.record; if (!rec) return [];
  const K = [['egfr', t('신장 기능 (eGFR)', 'Kidney function (eGFR)'), ''], ['uacr', t('소변 알부민', 'Urine albumin'), ' mg/g'], ['a1c', t('당화혈색소', 'A1c'), '%'], ['ldl', 'LDL', ''], ['hb', t('혈색소', 'Hemoglobin'), ''], ['hbvDna', 'HBV DNA', '']];
  return K.map(([k, n, u]) => {
    const pts = (rec.hist || []).map(h => ({ d: h.date, v: h.rec.labs[k] })).filter(p => p.v != null);
    if (rec.labs[k] != null) pts.push({ d: (rec.labDates && rec.labDates[k]) || rec.date, v: rec.labs[k] });
    const s = pts.sort((x, y) => x.d.localeCompare(y.d)).filter((p, i, arr) => !arr[i + 1] || arr[i + 1].d !== p.d);
    return s.length >= 2 ? { k, n, u, s } : null;
  }).filter(Boolean);
}
function spark(s) {
  const W = 132, H = 34, vs = s.map(p => p.v), lo = Math.min(...vs), hi = Math.max(...vs), rg = hi - lo || 1;
  const x0 = A.D(s[0].d).getTime(), x1 = A.D(s[s.length - 1].d).getTime() || x0 + 1;
  const pt = p => [4 + (A.D(p.d).getTime() - x0) / ((x1 - x0) || 1) * (W - 8), 5 + (1 - (p.v - lo) / rg) * (H - 10)];
  const d = s.map((p, i) => `${i ? 'L' : 'M'}${pt(p)[0].toFixed(1)} ${pt(p)[1].toFixed(1)}`).join(' ');
  const [lx, ly] = pt(s[s.length - 1]);
  return `<svg class="spk" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" aria-hidden="true"><path d="${d}"/>${s.map(p => { const [x, y] = pt(p); return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="2.2"/>`; }).join('')}<circle class="last" cx="${lx.toFixed(1)}" cy="${ly.toFixed(1)}" r="3.6"/></svg>`;
}
function careRows(r) {
  const C = S.care, today = C.today, rank = { urgent: 0, now: 1, next: 2, routine: 3 };
  const items = r.items.filter(i => ['urgent', 'now', 'next'].includes(i.tier) || (i.tier === 'routine' && (i.care || apptFor(i.id))))
    .sort((x, y) => rank[x.tier] - rank[y.tier] || String((x.care && x.care.due) || x.due || '9').localeCompare(String((y.care && y.care.due) || y.due || '9')));
  return items.map(it => {
    let a = apptFor(it.id), st = a ? apStatus(a) : null; const c = it.care || {};
    if (st === 'done') { a = null; st = null; }
    let s, cls = '', btn = false;
    if (a && st === 'pending') { s = t('예약 대기 (의뢰서, 승인)', 'Booking pending (referral, approval)'); cls = 'w'; }
    else if (a && (st === 'booked' || st === 'today')) { s = st === 'today' ? t(`오늘 ${cTime(a.time)}`, `Today ${cTime(a.time)}`) : t(`예약 ${cDate(a.date, { dow: true })}`, `Booked ${cDate(a.date, { dow: true })}`); cls = 'b'; }
    else if (a && (st === 'visited' || st === 'fetching')) { s = t('결과 기다리는 중', 'Waiting for results'); cls = 'w'; }
    else if (a && st === 'unread') { s = t('결과 도착, 확인 필요', 'Results in, open them'); cls = 'b'; }
    else if (c.kind === 'tx' && c.status === 'tx') { s = t(`치료 중 (${cDate(c.end || c.due)}까지)`, `On treatment (to ${cDate(c.end || c.due)})`); cls = 't'; }
    else if (c.due) { const dd = cDiff(today, c.due); s = dd < 0 ? t(`${cDate(c.due)} 지남`, `Past ${cDate(c.due)}`) : t(`${cDate(c.due, dd > 300 ? { year: true } : null)}까지`, `By ${cDate(c.due, dd > 300 ? { year: true } : null)}`); btn = dd <= 21 && it.tier !== 'urgent'; cls = dd <= 21 ? 'w' : ''; }
    else if (it.due && it.tier === 'routine') { const dd = cDiff(today, it.due); s = t(`${cDate(it.due, dd > 300 ? { year: true } : null)}까지`, `By ${cDate(it.due, dd > 300 ? { year: true } : null)}`); btn = dd <= 21; }
    else { s = it.tier === 'urgent' ? t('이번 주 진료 필요', 'See a doctor this week') : t('예약 안 함', 'Not booked'); btn = true; cls = it.tier === 'urgent' ? 'u' : ''; }
    return `<li class="cr t-${it.tier}"><span class="dot ${it.tier}"></span><div><b>${esc(tx(it.title))}</b><span class="crs s-${cls}">${esc(s)}</span></div>${btn ? `<button class="btn sec sm" data-act="cbook" data-v="${it.id}">${ic('spark', 'sm')}${t('예약', 'Book')}</button>` : ''}</li>`;
  }).join('');
}
function careHistory() {
  const C = S.care, out = [{ d: C.start, i: 'clip', h: t('맞춤 안내를 받았어요', 'Plan created'), s: t('결과지와 문진으로', 'From your report and answers'), src: 'answer' }, { d: C.booked0, i: 'spark', h: t('AI에게 예약을 맡겼어요', 'Booking handed to the AI'), s: t(`${C.appts.filter(a => a.first || a.kind === 'fetch').length}건`, `${C.appts.filter(a => a.first || a.kind === 'fetch').length} requests`), src: 'answer' }];
  for (const a of C.appts) {
    const v = C.visits.find(x => x.id === a.visit);
    if (a.item && a.made > C.start) out.push({ d: a.made, i: 'spark', h: t(`${CSTOP(a.stop)} 예약`, `${CSTOP(a.stop)} booked`), s: `${cWhen(a)}, ${what(a)}`, src: 'answer' });
    if (a.bookOn > a.made && a.bookOn <= C.today) out.push({ d: a.bookOn, i: a.ch === 'call' ? 'phone' : 'cal', h: t(`${CSTOP(a.stop)} 예약 확정`, `${CSTOP(a.stop)} booked`), s: a.ch === 'call' ? t('의뢰서와 승인 뒤 AI 전화로', 'After referral and approval, by AI call') : t('의뢰서와 승인 뒤 온라인으로', 'After referral and approval, online'), src: 'plan' });
    if (a.date && a.date <= C.today && a.kind !== 'fetch') out.push({ d: a.date, i: 'check', h: t(`${CSTOP(a.stop)} 다녀오심`, `${CSTOP(a.stop)} visit`), s: !cBr() && v && v.claims && v.claims.length ? t(`보험사 청구로 방문 확인 (CPT ${v.claims.slice(0, 3).join(', ')})`, `Visit confirmed by claims (CPT ${v.claims.slice(0, 3).join(', ')})`) : tx(a.prov.org), src: cBr() ? 'answer' : 'claims' });
    if (v && v.resDate <= C.today && !(v.docs && !C.read[v.id])) out.push({ d: v.resDate, i: 'flask', h: t(`${CSTOP(v.stop)} 결과 반영`, `${CSTOP(v.stop)} results applied`), s: v.docs ? t(`${tx(v.docs.title)}를 AI가 읽음`, `${tx(v.docs.title)} read by the AI`) : cBr() ? t('올려 주신 결과 화면을 AI가 읽음', 'Your uploaded results, read by the AI') : t('병원 기록 연결로 자동 수신', 'Received through the records connection'), src: v.docs ? 'record' : 'plan' });
  }
  return out.filter(x => x.d <= C.today).sort((x, y) => y.d.localeCompare(x.d));
}
function rCare(b, f) {
  const C = S.care, r = evalMe(), today = C.today, P = persona(), nm = P ? (nat() ? P.name : P.nameEn) : '';
  const up = C.appts.filter(a => a.kind !== 'fetch' && ['booked', 'today'].includes(apStatus(a))).sort((x, y) => (x.date + x.time).localeCompare(y.date + y.time));
  const nx = up[0], unread = C.appts.filter(a => apStatus(a) === 'unread'), pend = C.appts.filter(a => apStatus(a) === 'pending');
  const done = r.items.filter(i => i.closed && i.tier === 'done'), tr = careTrends(r), hist = careHistory(), evs = careUpcoming();
  const ne = evs[0];
  const nxHTML = nx ? `<section class="cnext"><div class="cn-h"><span>${apStatus(nx) === 'today' ? t('오늘', 'Today') : t(`D-${cDiff(today, nx.date)}`, `In ${cDiff(today, nx.date)} days`)}</span><button class="jlink sm" data-act="copen" data-v="${nx.id}">${t('자세히', 'View details')}</button></div><b>${esc(CSTOP(nx.stop))}</b><div class="cn-w">${esc(cWhen(nx))}</div><div class="cn-p">${esc(nx.prov.doc ? `${nx.prov.doc}, ` : '')}${esc(tx(nx.prov.org))}</div><div class="cn-t">${apWhy(nx).slice(0, 3).map(c => `<i>${esc(c)}</i>`).join('')}${nx.ride ? `<i>${t('교통편 예약', 'Ride booked')}</i>` : ''}</div>${prepOf(nx).length ? `<ul class="ap-prep">${prepOf(nx).slice(0, 2).map(x => `<li>${esc(tx(x))}</li>`).join('')}</ul>` : ''}</section>` : '';
  b.innerHTML = `<div class="plh"><div class="dt"><span>${esc(cDate(today, { dow: true, year: true }))} ${t('기준', '')}</span><button class="btn ghost sm" data-act="toplan">${t('안내 보기', 'View plan')}</button></div><h2>${esc(nm ? t(`${nm} 님 건강 관리`, `${nm}'s care`) : t('건강 관리', 'Your care'))}</h2>
  <div class="sumrow"><div class="now"><b>${up.length + pend.length}</b><span>${t('잡힌 예약', 'Booked')}</span></div><div><b>${r.items.filter(i => i.care && i.care.kind === 'tx' && i.tier !== 'done').length}</b><span>${t('치료와 추적', 'Tracking')}</span></div><div><b>${done.length}</b><span>${t('끝낸 것', 'Closed')}</span></div></div></div>
  ${unread.map(a => `<button class="cunread" data-act="cres" data-v="${a.visit}">${ic('file')}<span><b>${t('새 결과가 왔어요', 'New results')}</b>${esc(CSTOP(a.stop))}, ${t('AI가 읽고 안내에 반영해요', 'the AI reads and applies them')}</span>${ic('chevR', 'sm')}</button>`).join('')}
  ${nxHTML}
  ${pend.length ? `<section class="cpend"><h3>${t('AI가 이어서 잡는 중', 'Still being booked by the AI')}</h3>${pend.map(a => `<button class="cpr" data-act="copen" data-v="${a.id}"><span>${ic('clock', 'sm')}</span><span><b>${esc(CSTOP(a.stop))}</b><small>${a.needs.includes('pa') ? t(`의뢰서 ${cDate(a.refDate)}, 보험 승인 ${cDate(a.paDate)} 예상, 그 뒤 바로 예약`, `Referral ${cDate(a.refDate)}, approval expected ${cDate(a.paDate)}, then booked`) : t(`의뢰서 ${cDate(a.refDate)} 뒤 바로 예약`, `Booked right after the ${cDate(a.refDate)} referral`)}</small></span></button>`).join('')}</section>` : ''}
  <section class="clist"><h3>${t('챙길 일', 'To keep track of')}</h3><ul>${careRows(r) || `<li class="cr"><div><b>${t('지금 챙길 일이 없어요', 'Nothing due right now')}</b></div></li>`}</ul></section>
  ${tr.length ? `<section class="ctr"><h3>${t('수치 변화', 'Trends')}</h3>${tr.map(x => `<div class="ctr-r"><span class="ctr-n">${esc(x.n)}<small>${esc(x.s.map(p => p.v).join(' → '))}${esc(x.u)}</small></span>${spark(x.s)}</div>`).join('')}</section>` : ''}
  <section class="chist"><h3>${t('지금까지', 'So far')}</h3><ol>${hist.map(h => `<li><span class="ch-d">${esc(cDate(h.d))}</span><span class="ch-i">${ic(h.i, 'sm')}</span><div><b>${esc(h.h)}</b><span>${esc(h.s)}</span></div></li>`).join('')}</ol></section>
  ${done.length ? `<details class="prest"><summary>${ic('chevR', 'sm')}${t(`끝낸 것 ${done.length}개`, `${done.length} closed`)}</summary><ul class="cdone">${done.map(i => `<li>${ic('check', 'sm')}<span><b>${esc(tx(i.title))}</b>${esc(tx(i.plain))}</span></li>`).join('')}</ul></details>` : ''}
  <p class="fine">${t('데모 시계로 시간을 앞으로 옮기며 볼 수 있어요. 결과와 병원, 날짜는 예시예요.', 'Move the demo clock forward to see what happens. Results, clinics and dates are examples.')}</p>`;
  f.innerHTML = ne ? `<button class="btn sec" data-act="cnext" data-v="jump" title="${t('다음 결과나 할 일까지 건너뛰기', 'Skip to the next result or task')}">${ic('skip')}</button><button class="btn" data-act="cnext">${ic('clock')}${t(`다음 알림: ${cDate(ne.date)}`, `Next: ${cDate(ne.date)}`)}</button>` : `<button class="btn" disabled>${t('예정된 알림이 없어요', 'No more notifications')}</button>`;
}

/* ---------- screen: results of a visit, read by the AI where they are files ---------- */
const LBL_EN = { '헬리코박터 대변 항원': 'H. pylori stool antigen', 'IGRA 결핵 혈액검사': 'TB blood test (IGRA)', '당화혈색소': 'Hemoglobin A1c', '충란 검사 (대변)': 'Stool ova and parasites', 'LDL 콜레스테롤': 'LDL cholesterol', '골밀도': 'Bone density (DXA)', '위내시경': 'Upper endoscopy', '헬리코박터 요소호기검사': 'Urea breath test', '크레아티닌': 'Creatinine', '신사구체여과율': 'eGFR', '소변 알부민/크레아티닌 비': 'Urine albumin-to-creatinine ratio', '칼륨': 'Potassium', '간 탄력도 (FibroScan)': 'Liver stiffness (FibroScan)', '대장내시경': 'Colonoscopy', '혈색소': 'Hemoglobin', '페리틴': 'Ferritin', '평균적혈구용적 (MCV)': 'MCV', 'HPV 검사': 'HPV test', 'HBV DNA': 'HBV DNA', 'ALT (SGPT)': 'ALT', 'B형간염 e항원': 'HBeAg', 'AFP': 'AFP', '혈소판': 'Platelets', '간 MRI (조영증강)': 'Liver MRI with contrast', '간 MRI': 'Liver MRI', '유방 조직검사 (초음파 유도)': 'Breast biopsy (ultrasound-guided)', '유방 조직검사': 'Breast biopsy', 'B형간염 표면항원': 'HBsAg', 'B형간염 표면항체': 'Anti-HBs', 'B형간염 코어항체 (anti-HBc)': 'Anti-HBc', 'C형간염 항체': 'Anti-HCV', 'HDL 콜레스테롤': 'HDL cholesterol', '총콜레스테롤': 'Total cholesterol', '유방촬영술': 'Mammogram', '저선량 흉부CT': 'Low-dose chest CT', '복부초음파': 'Abdominal ultrasound', '유방 초음파': 'Breast ultrasound' };
const lblOf = l => ko() ? l.label : trn(LBL_EN[l.label] || (RD_CANON.find(c => c.ko === l.label) || {}).en || l.label, LL());
const valOf = l => ko() ? l.value : trn(l.en || l.value, LL());
function priorOf(l, v) {
  const rec = careP(v.resDate, v.id).record; if (!rec) return null;
  const k = A.lineKey(l); if (!k || !/^lab:/.test(k)) return null;
  const f = (rec.lines || []).filter(x => A.lineKey(x) === k && x.date < v.date).sort((x, y) => y.date.localeCompare(x.date))[0];
  return f ? { value: f.value, date: f.date } : null;
}
function rCres(b, f) {
  const C = S.care, v = C.visits.find(x => x.id === C.cur); if (!v) { S.screen = 'care'; return rCare(b, f); }
  const a = C.appts.find(x => x.visit === v.id), R = C.reading && C.reading.vid === v.id ? C.reading : null, rd = C.read[v.id];
  const needRead = v.docs && !rd;
  const src = cBr() ? [[ic('file', 'sm'), v.docs ? t('병원에서 받은 판독지를 올려 주셨어요', 'You uploaded the report from the clinic') : t('MyChart 결과 화면을 올려 주셨어요', 'You uploaded your MyChart results')]]
    : [v.src === 'doc' || v.docs ? [ic('file', 'sm'), t('판독지 파일 수신 (병원 기록 연결)', 'Report file received (records connection)')] : [ic('link', 'sm'), t('병원 기록 연결로 자동 수신 (FHIR)', 'Received automatically (FHIR records)')], v.claims && v.claims.length ? [ic('receipt', 'sm'), t(`보험사 청구로 확인: CPT ${v.claims.join(', ')}`, `Confirmed by claims: CPT ${v.claims.join(', ')}`)] : null].filter(Boolean);
  const head = `${backBtn('ctohome', t('관리 홈', 'Care home'))}<h2 class="qt">${a && a.kind === 'fetch' ? t('받아 온 결과', 'The result we fetched') : t(`${CSTOP(v.stop)} 결과`, `${CSTOP(v.stop)} results`)}</h2><p class="jsub">${esc(cDate(v.resDate, { dow: true }))}, ${esc(a ? tx(a.prov.org) : '')}</p><div class="csrc">${src.map(([i, s]) => `<span>${i}${esc(s)}</span>`).join('')}</div>`;
  if (needRead) {
    const busy = R && R.busy, live = R && R.live ? R.live.slice(-5) : [];
    b.innerHTML = `${head}<div class="rdpgs ${busy ? 'scanning' : ''}">${v.docs.pages.map((u, i) => `<figure class="rdpg"><img src="${u}" alt="${esc(tx(v.docs.title))} ${i + 1}"><figcaption>${esc(tx(v.docs.title))}</figcaption></figure>`).join('')}<div class="scan"></div></div>
    <div id="crstat">${busy ? `<div class="rdlive"><div class="rdlh"><span class="spin"></span>${esc(R.stage === 'verify' ? t('안내에 쓰이는 항목을 한 번 더 맞춰 보는 중', 'Checking the key results once more') : R.n ? t('AI가 항목을 적는 중', 'AI is writing out results') : t('AI가 판독지를 살펴보는 중', 'AI is studying the report'))}<em>${R.n ? t(`항목 ${R.n}개`, `${R.n} items`) : ''}</em></div>${live.length ? `<ul>${live.map(x => `<li><span>${esc(x.label)}</span><b>${esc(x.value)}</b></li>`).join('')}</ul>` : ''}</div>` : ''}</div>
    ${R && R.err ? `<div class="know warn" role="alert">${ic('info')}<span>${esc(t(...(RD_ERR[R.err] || RD_ERR.fail)))}</span></div>` : ''}
    <p class="fine">${t('내시경, 조직검사, 영상 판독은 숫자 대신 문장으로 와요. AI가 영어 판독지를 읽고 엔진이 쓰는 항목으로 바꾼 뒤, 다음 일정을 다시 계산해요.', 'Endoscopy, pathology and imaging come as sentences, not numbers. The AI reads the English report, turns it into the items the engine uses, then re-plans.')}</p>`;
    f.innerHTML = busy ? `<button class="btn" disabled>${t('AI가 읽는 중', 'AI is reading')}</button>` : `<button class="btn" data-act="cread">${ic('spark')}${t('AI가 읽고 반영하기', 'Read and apply')}</button>`;
    if (!R || (!R.busy && !R.err && !R.started)) setTimeout(() => { if (S.screen === 'cres' && S.care && S.care.cur === v.id && !(S.care.reading && (S.care.reading.busy || S.care.reading.vid === v.id))) crRead(v.id); }, 350);
    return;
  }
  const lines = rd ? rd.lines.map(l => Object.assign({}, l, { en: l.en || (rd.en && rd.en[l.label]) })) : (v.lines || []);
  const rows = lines.map(l => { const pv = priorOf(l, v); return `<li><span class="rl">${esc(lblOf(l))}</span><b class="rv">${esc(valOf(l))}</b>${pv ? `<span class="rp">${t(`이전 ${pv.value} (${cDate(pv.date, { year: true })})`, `Before ${pv.value} (${cDate(pv.date, { year: true })})`)}</span>` : ''}</li>`; }).join('');
  const rx = (v.rx || []).map(x => `<li>${ic('pill', 'sm')}<span><b>${esc(tx(x.name || T('치료 시작', 'Treatment started')))}</b>${esc(x.days ? t(`${cDate(x.start || v.date)} 시작, ${x.days}일`, `From ${cDate(x.start || v.date)}, ${x.days} days`) : t(`${cDate(x.start || v.date)} 시작`, `From ${cDate(x.start || v.date)}`))}</span></li>`).join('');
  const refs = (v.ref || []).map(x => `<li>${ic('user', 'sm')}<span><b>${esc(tx(x.title))}</b>${esc(tx(x.plain))}</span></li>`).join('');
  const fol = (v.follow || []).map(x => `<li>${ic('cal', 'sm')}<span><b>${esc(tx(x.title))}</b>${esc(tx(x.plain))}</span></li>`).join('');
  b.innerHTML = `${head}
  ${rd ? `<div class="know">${ic('spark')}<span>${rd.live ? t(`AI가 판독지를 직접 읽었어요 (${Math.max(1, Math.round((rd.ms || 0) / 1000))}초). 안내에 쓰이는 항목은 한 번 더 맞춰 봤어요.`, `The AI read the report live (${Math.max(1, Math.round((rd.ms || 0) / 1000))} s) and double-checked the key results.`) : t('미리 읽어 둔 결과로 보여 드려요. 로그인한 claude.ai 안에서 열면 AI가 직접 읽어요.', 'Shown from a saved reading. Opened inside claude.ai while signed in, the AI reads it live.')}</span></div>` : ''}
  ${v.note ? `<p class="cnote">${esc(tx(v.note))}</p>` : a && v.gen ? `<p class="cnote">${esc(what(a))}</p>` : ''}
  ${rows ? `<section class="cres"><h3>${t('결과', 'Results')}</h3><ul>${rows}</ul></section>` : ''}
  ${rx || refs || fol ? `<section class="cres"><h3>${t('의사가 정한 것', 'What the doctor decided')}</h3><ul class="cdo">${rx}${refs}${fol}</ul></section>` : ''}
  <p class="fine">${t('결과 해석과 치료 결정은 담당 의사가 해요. 안심 AI는 결과를 정리하고 다음 일정을 챙겨요.', 'Your doctor interprets results and decides treatment. Ansim AI organizes them and keeps the next steps on track.')}</p>`;
  f.innerHTML = `<button class="btn" data-act="cchg">${ic('loop')}${t('안내가 어떻게 바뀌었나', 'What changed in the plan')}</button>`;
}
async function crRead(vid) {
  const C = S.care, v = C.visits.find(x => x.id === vid); if (!v || !v.docs) return;
  const R = C.reading = { vid, busy: true, started: true, stage: 'prep', n: 0, live: [], t0: Date.now() };
  const redraw = () => { if (S.screen === 'cres' && S.care && S.care.cur === vid) renderPhone(); };
  redraw();
  try {
    const Cl = await rdClaude().catch(() => null);
    const files = await Promise.all(v.docs.pages.map(async (u, i) => new File([await (await fetch(u)).blob()], `report${i + 1}.jpg`, { type: 'image/jpeg' })));
    const intake = await rdIntake(files, st => { R.stage = st; }, Cl && Cl.maxCount);
    R.stage = 'read'; redraw();
    let out, live = true;
    try { out = await rdExtract(Cl, intake, undefined, txt => { R.live = rdLive(txt); R.n = R.live.length; const el = $('#crstat'); if (el && S.screen === 'cres') redraw(); }); }
    catch (e) {
      const noAI = ['unavailable', 'images_unavailable', 'not_granted', 'sampling_disabled', 'capability_disabled', 'session_expired', 'not_declared'];
      if (!noAI.includes(e && e.code)) throw e;
      out = { json: await (await fetch(v.docs.pre)).json(), ms: 0 }; live = false;
      const all = rdLive(JSON.stringify(out.json));
      for (let i = 1; i <= all.length; i++) { R.live = all.slice(0, i); R.n = i; redraw(); await new Promise(r => setTimeout(r, 420)); }
    }
    const meta = rdNormalize(out.json, { birthYear: S.p.birthYear, sex: S.p.sex, asOf: v.resDate });
    if (!meta.items.length) throw Object.assign(new Error('empty'), { code: 'empty' });
    if (live) { R.stage = 'verify'; redraw(); try { rdVerifyApply(meta, await rdVerify(Cl, intake, meta, undefined)); } catch (e) { } }
    const raw = rdRaw(meta, v.date);
    const en = {}; meta.items.forEach(it => { if (it.value && !/[가-힣]/.test(it.value)) en[RD_BY[it.key].ko] = it.value; });
    C.read[vid] = { live, ms: Date.now() - R.t0, lines: raw.lines.map(l => Object.assign({}, l, { date: l.date && l.date !== v.date ? l.date : undefined })), en, items: meta.items.length };
    C.visits = C.visits.map(x => (x.id === vid ? Object.assign({}, x, { lines: raw.lines.map(l => ({ label: l.label, value: l.value, en: en[l.label], date: l.date && l.date !== v.date ? l.date : undefined })) }) : x));
    R.busy = false; C.reading = null;
  } catch (e) {
    R.busy = false; R.err = (e && e.code) || 'fail';
    if (window.console) console.warn('[ansim care read]', e);
  }
  redraw(); renderInspector();
}

/* ---------- screen: what changed in the plan ---------- */
function careDiff(v) {
  const at = S.care.today, before = careEvalAt(at, v.id), after = careEvalAt(at);
  const B = new Map(before.items.map(i => [i.id, i])), out = { closed: [], added: [], changed: [], next: [] };
  for (const it of after.items) {
    const b0 = B.get(it.id);
    if (it.tier === 'done' && b0 && b0.tier !== 'done') out.closed.push(it);
    else if (it.tier === 'done' && !b0 && it.closed) out.closed.push(it);
    else if (!b0 && it.tier !== 'done' && it.tier !== 'info') out.added.push(it);
    else if (b0 && it.tier !== 'done' && (b0.tier !== it.tier || tx(b0.title) !== tx(it.title))) out.changed.push({ it, was: b0 });
  }
  for (const [id, b0] of B) if (!after.items.some(i => i.id === id) && b0.tier !== 'done' && b0.tier !== 'info') out.closed.push(Object.assign({}, b0, { gone: true }));
  out.next = after.items.filter(i => i.tier !== 'done' && i.care && i.care.due).sort((x, y) => x.care.due.localeCompare(y.care.due)).slice(0, 5);
  return out;
}
function rCchg(b, f) {
  const C = S.care, v = C.visits.find(x => x.id === C.cur); if (!v) { S.screen = 'care'; return rCare(b, f); }
  const d = careDiff(v), tier = it => `<span class="tier ${it.tier}"><span class="dot ${it.tier}"></span>${esc(tierS(it.tier))}</span>`;
  const row = (it, extra) => `<li><div><b>${esc(tx(it.title))}</b>${extra || `<span>${esc(tx(it.plain || T('', '')))}</span>`}</div></li>`;
  b.innerHTML = `${backBtn('cres', t('결과로', 'Back to results'))}<h2 class="qt">${t('안내가 이렇게 바뀌었어요', 'How your plan changed')}</h2><p class="jsub">${t('결과를 넣고 엔진이 안내 전체를 다시 계산했어요.', 'With the results in, the engine re-ran the whole plan.')}</p>
  ${d.closed.length ? `<section class="cdiff c-done"><h3>${ic('check', 'sm')}${t(`끝난 것 ${d.closed.length}`, `Closed ${d.closed.length}`)}</h3><ul>${d.closed.map(it => row(it, it.gone ? `<span>${t('결과로 더는 필요 없어졌어요', 'No longer needed after the results')}</span>` : null)).join('')}</ul></section>` : ''}
  ${d.added.length ? `<section class="cdiff c-new"><h3>${ic('spark', 'sm')}${t(`새로 생긴 것 ${d.added.length}`, `New ${d.added.length}`)}</h3><ul>${d.added.map(it => row(it, `<span>${tier(it)} ${esc(tx(it.plain))}</span>`)).join('')}</ul></section>` : ''}
  ${d.changed.length ? `<section class="cdiff c-mov"><h3>${ic('loop', 'sm')}${t(`바뀐 것 ${d.changed.length}`, `Changed ${d.changed.length}`)}</h3><ul>${d.changed.map(({ it, was }) => row(it, `<span>${tier(was)} → ${tier(it)}${tx(was.title) !== tx(it.title) ? ` <s>${esc(tx(was.title))}</s>` : ''}</span>`)).join('')}</ul></section>` : ''}
  ${!d.closed.length && !d.added.length && !d.changed.length ? `<div class="know">${ic('info')}<span>${t('이번 결과로 바뀐 안내는 없어요. 기록에만 더했어요.', 'Nothing in the plan changed; the results were added to your record.')}</span></div>` : ''}
  ${d.next.length ? `<section class="cdiff c-next"><h3>${ic('cal', 'sm')}${t('다음 일정', 'Coming up')}</h3><ul>${d.next.map(it => `<li><div><b>${esc(tx(it.title))}</b><span>${esc(cDate(it.care.due, { dow: true, year: A.D(it.care.due).getUTCFullYear() !== A.D(C.today).getUTCFullYear() }))}${apptFor(it.id) && apStatus(apptFor(it.id)) !== 'done' ? t(', 예약됨', ', booked') : t(', 때가 되면 알려 드리고 AI가 예약해요', ', we remind you and the AI books it')}</span></div></li>`).join('')}</ul></section>` : ''}
  <p class="fine">${t('주치의 요청서도 새 결과로 바뀌었어요. 다음 진료 때 그대로 보여 주시면 돼요.', 'The doctor request now reflects the new results too.')}</p>`;
  f.innerHTML = `<button class="btn sec" data-act="letter">${ic('clip')}${t('요청서', 'Request')}</button><button class="btn" data-act="ctohome">${ic('home')}${t('관리 홈으로', 'Care home')}</button>`;
}

/* ---------- events ---------- */
function careAct(act, v) {
  const M = {
    bkpref: () => { if (S.prod === 'bridge') { S.booked = true; renderPhone(); return; } S.cprefs = S.cprefs || carePrefs(); S.screen = 'bkpref'; renderPhone(); },
    cpref: () => { const p = S.cprefs; if (v.includes('|')) { const [k, x] = v.split('|'); p[k] = x; } else p[v] = !p[v]; const sc = $('#pbody').scrollTop; renderPhone(); $('#pbody').scrollTop = sc; },
    cstart: () => { S.care = null; careStart(); },
    ctohome: () => { if (!S.care) return; S.screen = 'care'; renderPhone(); renderInspector(); },
    ccall: () => openCall(v),
    cnext: () => careNext(v === 'jump'),
    cevopen: () => careOpenEv(v),
    cbook: () => careBookItem(v),
    copen: () => { S.care.run = { ids: [v], anim: false }; S.screen = 'bkrun'; renderPhone(); },
    cres: () => { if (v) S.care.cur = v; S.screen = 'cres'; renderPhone(); renderInspector(); },
    cread: () => { const R = S.care.reading; if (R && R.busy) return; S.care.reading = null; crRead(S.care.cur); },
    cchg: () => { S.screen = 'cchg'; renderPhone(); renderInspector(); },
    creset: () => { if (!S.care) return; const C = S.care; C.today = C.start; C.seen = {}; C.read = {}; C.reading = null; C.appts = C.appts.filter(a => a.first || a.kind === 'fetch'); C.visits = C.visits.filter(x => C.appts.some(a => a.visit === x.id)).map(x => { const sc = (AC.SCEN[S.persona] || []).find(s => s.id === x.id); return sc ? AC.visitAbs(sc) : x; }); S.screen = 'care'; renderPhone(); renderInspector(); }
  };
  if (!M[act]) return false;
  M[act](); return true;
}

/* ---------- inspector: the loop behind the screen ---------- */
function iLoop() {
  const C = S.care;
  if (!C) return `<p class="ilead">${t('맞춤 안내 화면에서 예약 도움을 누르고 AI에게 예약을 맡기면 시작돼요. 예약, 의뢰서와 보험 승인, 알림, 진료, 결과 수신, 엔진 재계산, 다음 예약이 한 고리로 이어져요.', 'Starts when booking is handed to the AI from the plan. Booking, referral and approval, reminders, the visit, results, re-planning and the next booking form one loop.')}</p>`;
  const evs = careEvents(), past = evs.filter(e => e.date <= C.today && C.seen[evKey(e)]), fut = careUpcoming();
  const ag = C.appts.map(a => {
    const v = C.visits.find(x => x.id === a.visit), q = [];
    if (a.kind === 'fetch') q.push(`TEFCA IAS query → DocumentReference (pathology PDF)`);
    else {
      q.push(`GET /PractitionerRole?specialty=${a.stop}&network=PH-${cPlan()}&language=${mLang()}`);
      if (a.needs.includes('ref')) q.push(`ServiceRequest (referral) ← PCP ${a.refDate}`);
      if (a.needs.includes('pa')) q.push(`Prior auth (Da Vinci PAS) → approved ${a.paDate}`);
      q.push(a.ch === 'call' ? `Outbound voice call → ${a.conf}` : `POST /Appointment/$book → ${a.conf}`);
    }
    if (v) q.push(v.docs ? `${v.resDate}: DocumentReference → AI read → ${(C.read[v.id] && C.read[v.id].lines.length) || '?'} items` : `${v.resDate}: Observation, MedicationRequest via FHIR`);
    return `<li><span class="dot ${['booked', 'today'].includes(apStatus(a)) ? 'next' : apStatus(a) === 'done' ? 'done' : 'now'}"></span><span><b>${esc(a.kind === 'fetch' ? t('결과 받아오기', 'Fetch result') : CSTOP(a.stop))}</b><br><small class="mono">${q.map(esc).join('<br>')}</small></span></li>`;
  }).join('');
  const lab = e => ({ booked: t('예약 확정', 'Booked'), visit: t('진료', 'Visit'), result: t('결과', 'Results'), due: t('할 때 알림', 'Due') })[e.kind];
  const nm = e => e.kind === 'due' ? tx(e.title) : e.kind === 'result' ? CSTOP((C.visits.find(x => x.id === e.vid) || {}).stop || 'pcp') : CSTOP(e.a.stop);
  const r = evalMe();
  return `<p class="ilead">${t(`데모 시계는 ${cDate(C.today, { dow: true, year: true })}이에요. 결과가 들어올 때마다 엔진이 회원 기록에 합치고 안내 전체를 다시 계산해요.`, `The demo clock is at ${cDate(C.today, { dow: true, year: true })}. Each result is merged into the record and the whole plan is recalculated.`)}</p>
  <div class="minis" style="border-top:0;margin-top:4px"><div><b>${C.appts.length}</b><span>${t('AI 예약과 요청', 'AI bookings and requests')}</span></div><div><b>${careVisits().filter(v => v.resDate <= C.today).length}</b><span>${t('반영된 결과', 'Results applied')}</span></div><div><b>${r.items.filter(i => i.closed).length}</b><span>${t('닫힌 항목', 'Items closed')}</span></div></div>
  <div class="isub" style="margin-top:18px">${t('예약 에이전트가 한 일', 'What the booking agent did')}</div><ul class="ilist">${ag}</ul>
  <div class="isub" style="margin-top:18px">${t('다가오는 알림', 'Coming up')}</div>${fut.length ? `<ul class="ilist">${fut.slice(0, 8).map(e => `<li><span class="dot next"></span><span>${esc(cDate(e.date))} ${esc(lab(e))}: ${esc(nm(e))}</span></li>`).join('')}</ul>` : `<p class="empty">${t('없어요', 'None')}</p>`}
  <div class="isub" style="margin-top:18px">${t('지난 알림', 'Past')}</div>${past.length ? `<ul class="ilist">${past.slice(-8).reverse().map(e => `<li><span class="dot done"></span><span>${esc(cDate(e.date))} ${esc(lab(e))}: ${esc(nm(e))}</span></li>`).join('')}</ul>` : `<p class="empty">${t('아직 없어요', 'Nothing yet')}</p>`}
  <button class="btn sec sm" style="margin-top:14px" data-act="creset">${t('데모 시계 처음으로', 'Reset the demo clock')}</button>`;
}
