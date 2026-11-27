/* ============================================================ member app: flow */
const FIXED = ['country', 'birthYear', 'sex', 'arrivalYear', 'bmi', 'record', 'symptoms', 'hx'];
function persona() { return PER.find(p => p.id === S.persona) || null; }
function planFile(id) { return PDX && PDX.FILES[id || S.persona] || null; }
function resetMember(id) {
  S.persona = id; const P = persona();
  S.p = { name: P ? P.name : null, nameEn: P ? P.nameEn : null, plan: P ? P.plan : 'MA', answers: {}, claims: P ? clone(P.claims) : {} };
  const PF = planFile();
  S.jr = jrOn() ? jrInit() : null;
  if (PF && !S.jr) { S.p.claims = {}; S.p.plan = PF.plan; if (S.planLink) PDX.applyTo(S.p, PDX.ingest(PF, { elig: 1, medical: 1, pharmacy: 1, labs: 1 }, AS_OF)); }
  if (S.jr) S.itab = 'jr'; else if (S.itab === 'jr' || S.itab === 'call') S.itab = 'voi';
  S.cv = null; S.cvLast = null; S.paid = false; rdReset(); S.care = null; S.cprefs = null; if (S.itab === 'loop') S.itab = 'voi';
  S.screen = S.jr ? 'jqr' : (P ? 'cout' : 'welcome'); S.hist = []; S.log = []; S.prevIds = null; S.multi = []; S.multi2 = []; S.qMore = false; S.book = {}; S.bookInit = false; S.booked = false;
  renderMember();
}
function exampleAnswer(q) {
  const P = persona(); if (!P) return undefined;
  if (['country', 'birthYear', 'sex', 'arrivalYear'].includes(q.id)) return P[q.id];
  if (q.id === 'record') return P.rawRecord ? 'upload' : 'none';
  if (q.id === 'bmi') return P.answers.height ? { height: P.answers.height, weight: P.answers.weight } : undefined;
  if (q.id === 'hx') return A.hxFromAnswers(P.answers);
  if (q.id === 'scr') return A.scrFromAnswers(scrKeys(), P.answers);
  return P.answers[q.id];
}
let qMemo = { key: null, r: null };
// the phone call keeps the classic one-question-at-a-time intake; the app uses the checklist intake (v2)
// question screens are capped: two in Bridge (the report answers the rest), three in Care. Past tests are never asked up
// front; the plan offers one-tap checks ("이미 받으셨어요?") instead, and anyone can answer more from the plan.
// Fuzz (400 random members, Care cap 3): 3.2% of must-do items missed or downgraded vs 0.8% with no cap.
const Q_BUDGET = { bridge: 2, care: 3 };
const qBudget = () => (S.prod === 'bridge' ? Q_BUDGET.bridge : Q_BUDGET.care);
const Q_BASIC = new Set(['country', 'birthYear', 'sex', 'arrivalYear', 'bmi', 'record']);
const qAsked = () => S.hist.filter(h => h.qid && !Q_BASIC.has(h.qid)).length + ((S.cvLast && S.cvLast.d && S.cvLast.d.qs) || []).filter(id => !Q_BASIC.has(id)).length;
function qState() {
  if (S.prod === 'bridge' && S.p.record) brTrim();
  const mode = S.cv ? 'classic' : 'v2', n = S.cv ? 0 : qAsked(), k = mode + n + JSON.stringify(S.p);
  if (qMemo.key !== k) {
    let r = A.nextQuestionVOI(clone(S.p), AS_OF, { params: {}, intake: mode });
    if (!S.cv && !S.qMore && r.q && !Q_BASIC.has(r.q.id) && n >= qBudget()) r = Object.assign({}, r, { q: null, phase: 'done', capped: true, more: r.q });
    qMemo = { key: k, r };
  }
  return qMemo.r;
}
function currentQ() { return qState().q; }
function leftCount() {
  const st = qState(); if (!st.q) return 0;
  if (st.phase === 'voi') return Math.max(1, st.ranked.filter(z => z.voi >= A.PARAMS.voiStop.v).length);
  const probe = Object.assign(clone(S.p), { country: S.p.country || 'KR' });
  const fixedLeft = A.QUESTIONS.filter(q => FIXED.includes(q.id) && !q.done(S.p) && q.when(probe)).length;
  const rest = A.QUESTIONS.filter(q => !FIXED.includes(q.id) && !q.done(probe) && q.when(probe)).length;
  return fixedLeft + Math.round(rest * 0.8);
}
let evMemo = { key: null, r: null };
function evalMe() { const p = S.care ? careP() : S.p, at = cToday(), k = at + JSON.stringify(p); if (evMemo.key !== k) evMemo = { key: k, r: A.evaluate(p, { asOf: at }) }; return evMemo.r; }
function snapshot() { const q = S.screen === 'q' ? currentQ() : null; S.hist.push({ p: clone(S.p), screen: S.screen, log: S.log.length, qid: q ? q.id : null }); }
function answer(q, v) {
  snapshot();
  const before = evalMe();
  q.apply(S.p, v);
  S.screen = q.id === 'record' && v === 'upload' ? 'upload' : (currentQ() ? 'q' : 'plan');
  S.multi = [];
  noteChange(q.id, A.resolveQ(q, S.p, S.lang).text, labelOf(q, v), before);
  renderPhone(); renderInspector();
}
function goBack() {
  const h = S.hist.pop(); if (!h) { S.screen = S.jr ? (S.jr.setup ? 'jhome' : 'jqr') : 'welcome'; renderPhone(); return; }
  S.p = h.p; S.log = S.log.slice(S.log.length - h.log);
  if (S.care) { S.screen = 'care'; renderPhone(); return; }
  S.screen = ['plan', 'letter', 'book', 'review'].includes(h.screen) ? 'q' : (h.screen || 'q');
  if (S.screen === 'q' && !currentQ()) S.screen = 'plan';
  S.multi = []; renderPhone(); renderInspector();
}
function resolveQL(q) {
  const r = A.resolveQ(q, S.p, BL()), L = LL();
  if (L === BL()) return r;
  return Object.assign({}, r, { text: trn(r.text, L), why: trn(r.why, L), options: r.options.map(o => ({ v: o.v, label: trn(o.label, L) })) });
}
function labelOf(q, v) {
  const r = resolveQL(q);
  if (q.type === 'year') return String(v);
  if (q.type === 'hw') return `${v.height} cm, ${v.weight} kg`;
  if (Array.isArray(v)) return v.map(x => (r.options.find(o => o.v === x) || {}).label || x).join(', ');
  return (r.options.find(o => o.v === v) || {}).label || String(v);
}
function noteChange(qid, qtext, atext, before) {
  const after = evalMe();
  const b = new Map(before.items.map(i => [i.id, i])), a = new Map(after.items.map(i => [i.id, i]));
  const added = [], removed = [], moved = [];
  for (const [id, it] of a) { if (!b.has(id)) added.push(it); else if (b.get(id).tier !== it.tier) moved.push(it); }
  for (const [id, it] of b) if (!a.has(id)) removed.push(it);
  S.log.unshift({ qid, q: qtext, a: atext, added, removed, moved });
  S.prevIds = new Set(before.items.map(i => i.id));
}

/* ============================================================ member app: render */
function renderMember() { renderRail(); renderPhone(); renderInspector(); }
function renderRail() {
  const card = p => {
    const C = A.COUNTRIES[p.country], age = 2026 - p.birthYear - (p.birthMonth > 11 ? 1 : 0);
    const ml = MLANG[p.country];
    const bd = [ml ? `<span class="badge b-gray">${t(`앱 ${LNAME[ml]}`, `App in ${LNAME[ml]}`)}</span>` : '', p.rawRecord ? `<span class="badge b-brand">${t('한국 결과지', 'Korean report')}</span>` : '', planFile(p.id) ? `<span class="badge b-indigo">${t('보험사 데이터', 'Plan data')}</span>` : ''].join('');
    return `<button class="pcard" data-act="persona" data-v="${p.id}" aria-pressed="${S.persona === p.id}"><span class="nm">${esc(ko() ? p.name : p.nameEn)}<small>${esc(cname(p.country))}, ${p.birthYear}</small></span><span class="st">${esc(tx(p.blurb))}</span>${bd ? `<span class="bd">${bd}</span>` : ''}</button>`;
  };
  const pf = planFile();
  const sw = `<button class="switch" role="switch" data-act="planlink" aria-checked="${!!(pf && S.planLink)}" ${pf ? '' : 'disabled'}><span class="sw"></span><span><b>${t('보험사 데이터 연결', 'Plan data connected')}</b><span>${pf ? t('가입 정보, 청구, 약국, 검사 결과를 받은 상태로 시작해요. 이미 아는 건 묻지 않아요.', 'Start with eligibility, claims, pharmacy and lab data. Nothing already known is asked again.') : t('이 회원은 보험사 데이터 예시가 없어요.', 'No plan data sample for this member.')}</span></span></button>`;
  if (S.prod === 'bridge') { $('#mrail').innerHTML = bridgeRail(); return; }
  const base = PER.filter(p => !p.group), rd = PER.filter(p => p.group === 'read');
  $('#mrail').innerHTML = `${rd.length ? `<div class="rail-h"><span>${t('결과지 판독 예시 (엔진 1.3)', 'Report reading examples (engine 1.3)')}</span><span>${rd.length}</span></div>${rd.map(card).join('')}` : ''}<div class="rail-h${rd.length ? ' rail-sub' : ''}"><span>${t('체험할 회원', 'Demo members')}</span><span>${base.length + 1}</span></div>${base.map(card).join('')}<button class="pcard" data-act="persona" data-v="mine" aria-pressed="${S.persona === 'mine'}"><span class="nm">${t('직접 답하기', 'Answer yourself')}</span><span class="st">${t('예시 없이 처음부터 답해 보세요.', 'Start from a blank profile.')}</span></button>${sw}`;
}
function bridgeRail() {
  const st = (n, title, sub) => `<li><span class="bn">${n}</span><div><b>${title}</b><span>${sub}</span></div></li>`;
  return `<div class="rail-h"><span>${t('안심 브릿지 파일럿', 'Ansim Bridge pilot')}</span></div><div class="brl"><p>${t('한국에서 검진받고 미국에 사는 분이 결과를 미국 진료로 가져가는 흐름이에요. 법인 설립 전 파일럿 기준이라 보험사나 검진센터와 데이터를 주고받지 않고, 본인이 결과지를 올려요.', 'For people who had a checkup in Korea and live in the US. This is the pilot before incorporation: no data from insurers or the center; the member uploads the report.')}</p>
  <ol class="brs">${st(1, t('QR로 알림 등록', 'Sign up from the QR'), t('번호와 동의 한 화면', 'Number and consent, one screen'))}${st(2, t('결과지 올리기', 'Upload the report'), t('알림, 다시 알림, 그래도 없으면 AI 전화', 'Reminder, second reminder, then an AI call'))}${st(3, t('한국어 설명과 영어 노트', 'Explanation and English note'), t('질문은 많아야 두 개', 'Two questions at most'))}${st(4, t('한국어 의사 찾기와 예약', 'Korean-speaking doctor and booking'), t('사는 곳과 보험 종류만 물어요', 'Only where you live and your insurance'))}${st(5, t('진료 뒤 관리', 'After the visit'), t('결과 반영, 재검 알림', 'Results applied, recheck reminders'))}</ol>
  <p class="fine">${t('파일럿 기간에는 모두 무료예요.', 'Everything is free during the pilot.')}</p>
  <div class="brwho"><b>${t('데모 회원', 'Demo member')}</b><span>${t('김순자, 68세, LA 거주. 서울 한빛병원 건강증진센터에서 검진.', 'Soonja Kim, 68, lives in LA. Checkup at Seoul Hanbit Hospital Health Center.')}</span></div>
  <button class="btn sec sm" data-act="restart">${t('처음부터', 'Start over')}</button></div>`;
}
function screenTitle() {
  return ({ welcome: t('안심 케어', 'Ansim Care'), q: t('건강 질문', 'Health questions'), upload: t('결과지 올리기', 'Upload report'), review: t('결과지 확인', 'Check your report'), plan: S.prod === 'bridge' ? t('결과 설명', 'Your results') : t('맞춤 안내', 'Your plan'), letter: S.prod === 'bridge' ? t('브릿지 노트', 'Bridge note') : t('주치의 요청서', 'Doctor request'), book: t('예약 도움', 'Booking help'), bkpref: t('AI 예약', 'AI booking'), bkrun: t('AI 예약', 'AI booking'), care: t('건강 관리', 'Your care'), clock: '\u00a0', cres: t('진료 결과', 'Visit results'), cchg: t('바뀐 안내', 'Plan changes'), jphone: t('전화 상담', 'Call me') })[S.screen] || jrTitle();
}
function phoneLang() { const P = persona(), ml = P ? MLANG[P.country] : null; return S.plang === 'viewer' || !ml ? S.lang : ml; }
function phoneLangBtn(P) {
  const ml = P ? MLANG[P.country] : null;
  if (!ml || ml === S.lang) return `<span class="muted">${P && !(S.jr && !S.jr.setup) ? esc(nat() ? P.name : P.nameEn) : ''}</span>`;
  const other = LL() === ml ? S.lang : ml;
  return `<button class="lsw" data-act="plang" aria-label="${esc(LNAME[other])}">${ic('globe', 'sm')}${esc(LNAME[other])}</button>`;
}
function renderPhone() {
  RL = phoneLang();
  try { renderPhoneIn(); } finally { RL = null; }
}
function renderPhoneIn() {
  const b = $('#pbody'), f = $('#pfoot');
  closeShare();
  $('.screen').setAttribute('lang', HTML_LANG[LL()] || LL());
  const P = persona();
  $('#ahd').innerHTML = `<span class="ttl">${SYM(26)}${esc(screenTitle())}</span>${phoneLangBtn(P)}`;
  f.innerHTML = '';
  if (S.screen !== 'incall') callStop();
  $('.screen').classList.toggle('lockmode', ['jlock', 'call', 'incall', 'cout', 'clock'].includes(S.screen));
  ({ welcome: rWelcome, q: rQuestion, upload: rUpload, review: rReview, plan: rPlan, letter: rLetter, book: rBook, bkpref: rBkpref, bkrun: rBkrun, care: rCare, clock: rClock, cres: rCres, cchg: rCchg, jqr: rJqr, jreg: rJreg, jdoc: rJdoc, jhome: rJhome, jlock: rJlock, jphone: rJphone, call: rCall, incall: rIncall, cout: rCout })[S.screen](b, f);
  b.style.scrollBehavior = 'auto'; b.scrollTop = 0; b.style.scrollBehavior = '';
}
const backBtn = (act, label) => `<button class="backl" data-act="${act || 'back'}">${ic('chevL', 'sm')}${esc(label || t('이전', 'Back'))}</button>`;
function memberNo(key) { let h = 7; for (const ch of String(key || 'guest')) h = (h * 31 + ch.charCodeAt(0)) % 99991; const a = String(1000 + (h % 9000)), b = String(1000 + ((h * 7919) % 9000)); return `PH ${a} ${b}`; }
function memberCard(P, nm) {
  const br = S.prod === 'bridge', part = false;
  return `<div class="mcard" role="img" aria-label="${t('안심 케어 회원 카드', 'Ansim Care member card')}"><div class="mc-top">${WM(22)}<span class="mc-org">${br && !part ? t('안심 브릿지', 'Ansim Bridge') : t('퍼시픽 한빛<br>메디컬그룹', 'Pacific Hanbit<br>Medical Group')}</span></div><div class="mc-bot"><div><b>${esc(nm ? t(`${nm} 님`, nm) : t('회원님', 'Member'))}</b><span class="id">${memberNo(S.persona)}</span></div><span class="mc-free">${br && !part ? t('무료', 'Free') : t('보험 회원 무료', 'Free with your plan')}</span></div></div>`;
}
const CARE_CALL = ['kim', 'lee'];
function rCout(b) {
  const P = persona(), nm = P ? (nat() ? P.name : P.nameEn) : '';
  const dt = LL() === 'ko' ? '11월 23일 (월)' : new Date(Date.UTC(2026, 10, 23)).toLocaleDateString(LOCALE[LL()] || 'en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' });
  b.innerHTML = `<div class="lock"><div class="lk-d">${esc(dt)}</div><div class="lk-t">10:42</div>
  <div class="lk-n"><button class="lk-card" data-act="coopen"><span class="lk-h"><span class="lk-app">${SYM(20)}${esc(LL() === 'ko' ? '카카오톡 알림톡' : messenger())}</span><span>${t('지금', 'now')}</span></span><b>${t('퍼시픽 한빛 메디컬그룹', 'Pacific Hanbit Medical Group')}</b><span class="lk-x">${esc(t(`[퍼시픽 한빛 메디컬그룹] ${nm} 님, 회원님께 꼭 필요한 검진을 챙겨 드리는 안심 케어를 시작해요. 5분이면 돼요. 비용은 메디컬그룹이 내요.`, `[Pacific Hanbit Medical Group] ${nm}, we are starting Ansim Care to make sure you get the checkups you need. Five minutes. Your medical group pays.`))}</span></button></div>
  <div class="lk-hint">${t('보험사와 의사 그룹이 먼저 연락해요. 알림을 누르면 열려요.', 'The plan or medical group reaches out first. Tap to open.')}</div></div>`;
}
function rWelcome(b, f) {
  const P = persona(), nm = P ? (nat() ? P.name : P.nameEn) : null;
  const by = S.p.birthYear || (P && P.birthYear), sx = S.p.sex || (P && P.sex), cc = S.p.country || (P && P.country);
  const basics = P ? [cc ? t(`${cname(cc)} 출생`, `Born in ${cname(cc)}`) : '', by ? t(`${by}년생`, `Born ${by}`) : '', sx ? (sx === 'F' ? t('여성', 'Female') : t('남성', 'Male')) : ''].filter(Boolean).join(', ') : '';
  b.innerHTML = `<div class="wel">${memberCard(P, nm)}
  <h2>${esc(nm ? t(`${nm} 님께 꼭 필요한 검사만 골라 드릴게요`, `${nm}, we will pick only the tests you need`) : t('꼭 필요한 검사만 골라 드릴게요', 'We will pick only the tests you need'))}</h2>
  <p class="lead">${t('미국 검진 안내는 미국에서 태어난 사람 기준이에요. 태어난 나라와 결과지를 보고 빠진 검사를 찾아 드려요. 질문은 많아야 세 개예요.', 'US screening advice is written for people born in the US. We use your birth country and your report to find what is missing. Three questions at most.')}</p>
  ${basics ? `<div class="wbas"><span>${ic('user', 'sm')}${esc(basics)}</span><button class="jlink sm" data-act="editbasics">${t('다르면 고치기', 'Not right? Edit')}</button></div>` : ''}
  <p class="fine">${t('안심 AI는 검사를 안내하고 예약을 도와요. 검사와 치료는 주치의가 결정해요.', 'Ansim AI guides and books. Your doctor decides on tests and treatment.')}</p></div>`;
  f.innerHTML = `<button class="btn sec" data-act="startup" data-v="none">${t('결과지 없이', 'No report')}</button><button class="btn" data-act="startup" data-v="upload">${ic('file')}${t('결과지 올리고 시작', 'Upload a report')}</button>`;
  b.insertAdjacentHTML('beforeend', P && CARE_CALL.includes(P.id) ? `<button class="jlink" data-act="cocall">${ic('phone', 'sm')}${t('전화로 답할게요', 'Answer by phone instead')}</button>` : '');
}
// what the plan already knows is accepted; the year of moving is not asked up front (height and weight still are, without a report)
function basicsAccept() {
  const P = persona(); if (!P) return;
  ['country', 'birthYear', 'sex'].forEach(k => { if (!S.p[k] && P[k]) S.p[k] = P[k]; });
  S.p.planDone = S.p.planDone || {}; if (!S.p.arrivalYear) S.p.planDone.arrivalYear = true;
}
function startWith(how) {
  snapshot(); basicsAccept();
  // tests already had are not asked up front: the plan offers "이미 받으셨어요?" on each test instead, so nobody fills in a checklist
  S.p.planDone = S.p.planDone || {}; S.p.planDone.scr = true;
  const q = A.QUESTIONS.find(z => z.id === 'record'), before = evalMe();
  if (q && q.when(S.p) && !q.done(S.p)) { q.apply(S.p, how); noteChange('record', A.resolveQ(q, S.p, S.lang).text, labelOf(q, how), before); }
  S.screen = how === 'upload' ? 'upload' : (currentQ() ? 'q' : 'plan'); renderPhone(); renderInspector();
}
function editBasics() {
  const P = persona(); snapshot();
  S.prof = { for: S.persona, country: S.p.country || (P && P.country) || null, birthYear: S.p.birthYear || (P && P.birthYear) || null, sex: S.p.sex || (P && P.sex) || null, arrivalYear: S.p.arrivalYear || null, height: '', weight: '', hwSkip: true };
  ['country', 'birthYear', 'sex'].forEach(k => { delete S.p[k]; }); if (S.p.planDone) delete S.p.planDone.arrivalYear;
  S.screen = 'q'; renderPhone(); renderInspector();
}
const WHY_SHOW = new Set(['birthYear', 'hbv', 'hp', 'egd', 'rawFish', 'tb', 'bmi', 'cnRegion', 'arrivalYear']);
// symptoms and "anything you were told" on one screen: one tap when neither applies
function rCombo(b, f, q) {
  const qh = A.QUESTIONS.find(z => z.id === 'hx'), hxOn = (() => { try { return qh.when(S.p) && !qh.done(S.p); } catch (e) { return false; } })();
  const rs = resolveQL(q), rh = hxOn ? resolveQL(qh) : null, m2 = S.multi2 || [];
  const opt = (act, o, on) => `<button class="opt ms" data-act="${act}" data-v="${esc(o.v)}" aria-pressed="${on}"><span class="rd"></span>${esc(o.label)}</button>`;
  const none = S.multi.filter(x => x !== 'none').length === 0 && !m2.length;
  b.innerHTML = `${backBtn()}${stepsHTML(q)}<h2 class="qt">${t('해당되는 게 있으면 눌러 주세요', 'Tap anything that applies')}</h2><p class="jsub">${t('없으면 아래 버튼만 누르면 돼요.', 'If nothing applies, just tap the button below.')}</p>
  <h3 class="shd">${t('요즘 이런 증상', 'Symptoms lately')}</h3><div class="opts">${rs.options.filter(o => o.v !== 'none').map(o => opt('multi', o, S.multi.includes(o.v))).join('')}</div>
  ${rh ? `<h3 class="shd">${t('들은 적 있거나 해당되는 것', 'Things you were told or that apply')}</h3><div class="opts">${rh.options.filter(o => o.v !== 'none').map(o => opt('multi2', o, m2.includes(o.v))).join('')}</div>` : ''}
  ${persona() ? `<button class="demo" data-act="comboex">${ic('spark', 'sm')}${t('데모: 예시 답', 'Demo answer')}</button>` : ''}`;
  f.innerHTML = `<button class="btn" data-act="combo">${none ? t('해당 없어요, 다음', 'None of these, next') : t('다음', 'Next')}</button>`;
}
function comboAnswer(sym, hx) {
  snapshot();
  const before = evalMe(), qs = currentQ(); if (!qs || qs.id !== 'symptoms') return;
  qs.apply(S.p, sym.length ? sym : ['none']);
  noteChange(qs.id, A.resolveQ(qs, S.p, S.lang).text, labelOf(qs, sym.length ? sym : ['none']), before);
  const qh = currentQ();
  if (qh && qh.id === 'hx') { const b2 = evalMe(); qh.apply(S.p, hx); noteChange('hx', A.resolveQ(qh, S.p, S.lang).text, labelOf(qh, hx), b2); }
  S.multi = []; S.multi2 = [];
  S.screen = currentQ() ? 'q' : 'plan'; renderPhone(); renderInspector();
}
function rQuestion(b, f) {
  const q = currentQ(); if (!q) { S.screen = 'plan'; return rPlan(b, f); }
  if (q.id === 'symptoms' && !S.cv) return rCombo(b, f, q);
  if (PROF.includes(q.id) && !S.cv) return rProfile(b, f);
  if (q.id === 'scr' && !S.cv) return rScr(b, f);
  if (q.id === 'since' && !S.cv) return rSince(b, f);
  const r = resolveQL(q);
  const left = leftScreens();
  const ex = exampleAnswer(q);
  let body = '';
  if (q.type === 'choice' || q.type === 'record') body = `<div class="opts">${r.options.map(o => `<button class="opt" data-act="ans" data-v="${esc(JSON.stringify(o.v))}"><span class="rd"></span>${esc(o.label)}</button>`).join('')}</div>`;
  else if (q.type === 'multi') body = `<div class="opts">${r.options.map(o => `<button class="opt ms" data-act="multi" data-v="${esc(o.v)}" aria-pressed="${S.multi.includes(o.v)}"><span class="rd"></span>${esc(o.label)}</button>`).join('')}</div>`;
  else if (q.type === 'year') { const def = ex || (q.id === 'birthYear' ? 1960 : 2000); body = `<div class="stepper"><button data-act="yr" data-v="-1" aria-label="${t('1년 빼기', 'Minus one year')}">−</button><input id="yr" type="number" inputmode="numeric" min="${q.min}" max="${q.max}" value="${def}" aria-label="${esc(r.text)}"><button data-act="yr" data-v="1" aria-label="${t('1년 더하기', 'Plus one year')}">+</button></div>`; }
  else if (q.type === 'hw') body = `<div class="hw"><label>${t('키 (cm)', 'Height (cm)')}<input id="hw-h" type="number" inputmode="decimal" value="${ex ? ex.height : 160}"></label><label>${t('몸무게 (kg)', 'Weight (kg)')}<input id="hw-w" type="number" inputmode="decimal" value="${ex ? ex.weight : 60}"></label></div>`;
  const part = S.p.partial && S.p.partial[q.id];
  b.innerHTML = `${backBtn()}${stepsHTML(q)}<div class="qleft">${t(`많아야 ${left}개 남았어요`, `At most ${left} more`)}</div>
  <div class="qsec">${esc(tx(SECTION[q.section] || {}))}</div><h2 class="qt">${esc(r.text)}</h2>
  ${q.id === 'hx' ? `<p class="jsub">${t('들은 적 있는 것만 골라 주세요. 고른 것만 자세히 여쭤보고, 나머지는 필요한 검사로 확인해요.', 'Pick only what you were told. We ask details only for those; the rest is checked with tests.')}</p>` : ''}
  ${q.id === 'symptoms' ? `<p class="jsub">${t('이런 증상이 있으면 검진보다 진료가 먼저예요.', 'These need a doctor visit before any screening.')}</p>` : ''}
  ${part ? `<div class="know">${ic('link')}<span>${esc(tx(part))}</span></div>` : ''}${trigHTML(q)}${rdQBanner(q)}${body}
  ${ex !== undefined && q.type !== 'year' && q.type !== 'hw' ? `<button class="demo" data-act="example">${ic('spark', 'sm')}${t('데모: 예시 답', 'Demo answer')} <b>${esc(labelOf(q, ex))}</b></button>` : ''}
  ${r.why && WHY_SHOW.has(q.id) ? `<details class="whyq"><summary>${ic('info', 'sm')}${t('왜 물어보나요?', 'Why we ask')}</summary><p>${esc(r.why)}</p></details>` : ''}`;
  if (q.type === 'multi' || q.type === 'year' || q.type === 'hw') f.innerHTML = `<button class="btn" data-act="submit" ${q.type === 'multi' && q.id !== 'hx' && !S.multi.length ? 'disabled' : ''}>${q.id === 'hx' && !S.multi.length ? t('해당 없어요, 다음', 'None of these, next') : t('다음', 'Next')}</button>`;
}
function recordFor() { const P = persona(), r = (P && P.rawRecord) || KIM_RECORD; if (!S.jr) return r; const c = clone(r); c.date = JR_REC_DATE; return c; }
function sheetHTML(raw, hits) {
  return `<div class="sheet" id="sheet"><div class="scan"></div><h5>건강검진 결과통보서</h5><div class="sm"><span>${esc(raw.source)}</span><span>${esc(raw.date)}</span></div><table>${raw.lines.map((ln, i) => `<tr class="${hits && hits.has(i) ? 'hit' : ''}"><td>${esc(ln.label)}</td><td>${esc(ln.value)}${ln.date ? ' (' + esc(ln.date) + ')' : ''}</td></tr>`).join('')}</table></div>`;
}
function readRecord() { rdRun('sample'); }
const GROUP_OF = { gim: 'stomach', atrophic: 'stomach', gastric_neoplasia: 'stomach', erosive: 'stomach', ulcer: 'stomach', nobx: 'stomach', hp: 'stomach', hbsag: 'liver', antihbs: 'liver', antihbc: 'liver', hcv: 'liver', fatty: 'liver', a1c: 'blood', fpg: 'blood', ldl: 'blood', bp: 'blood', mammo: 'women', pap: 'women', dxa: 'women', breast_us: 'women', colo: 'colon', fit: 'colon', thy_nodule: 'other', cxr: 'other' };
const GROUPS = { stomach: { ko: '위', en: 'Stomach' }, liver: { ko: '간', en: 'Liver' }, blood: { ko: '혈액과 혈압', en: 'Blood and BP' }, colon: { ko: '대장', en: 'Colon' }, women: { ko: '여성 검진', en: "Women's screening" }, other: { ko: '그 밖의 검사', en: 'Other' } };
function rReview(b, f) {
  if (rdMine()) { b.innerHTML = rdReviewHTML(); f.innerHTML = `<button class="btn" data-act="revok">${t('맞아요, 계속', 'Looks right, continue')}</button>`; return; }
  const rec = S.p.record, groups = {}; let n = 0;
  rec.lines.forEach(ln => { if (!ln.found.length) return; const g = GROUP_OF[ln.found[0].k] || 'other'; (groups[g] = groups[g] || []).push(ln); n++; });
  b.innerHTML = `${backBtn()}<h2 class="qt">${t('결과지에서 찾은 내용', 'Found in your report')}</h2><p style="font-size:16px;margin:-6px 0 18px">${t(`${n}개 항목을 미국 의학 용어로 바꿨어요. 결과지에 있는 내용은 다시 묻지 않을게요.`, `${n} findings mapped to US terms. We won't ask about these again.`)}</p>${Object.keys(GROUPS).filter(g => groups[g]).map(g => `<div class="fgrp"><h6>${esc(tx(GROUPS[g]))}<span class="muted" style="font-weight:500">${groups[g].length}</span></h6>${groups[g].map(ln => `<div class="frow"><span class="ko">${esc(ln.label)}: ${esc(ln.value)}</span><span class="en">${ln.found.map(fd => esc(fd.en) + (fd.icd ? ` <code>${esc(fd.icd)}</code>` : '')).join('<br>')}</span></div>`).join('')}</div>`).join('')}`;
  f.innerHTML = `<button class="btn" data-act="revok">${t('맞아요, 계속', 'Looks right, continue')}</button>`;
}
function dueTxt(it) {
  if (!it.due) return '';
  const d = A.D(it.due), now = A.D(cToday()); if (A.iso(d) === cToday() && it.tier !== 'done') return '';
  if (d < now && it.tier !== 'done') return `<span class="late">${ic('clock', 'sm')}${t(`기한 ${dateTxt(it.due)} 지남`, `Overdue since ${dateTxt(it.due)}`)}</span>`;
  return `<span>${ic('cal', 'sm')}${it.tier === 'done' ? t(`다음 ${dateTxt(it.due)}`, `Next ${dateTxt(it.due)}`) : t(`${dateTxt(it.due)}까지`, `By ${dateTxt(it.due)}`)}</span>`;
}
function cardHTML(it) {
  const gap = GAP.has(it.diff);
  const why = it.why.filter(w => w && (w.ko || w.en) && !/미국 출생 백인|US-born White/.test((w.ko || '') + (w.en || '')));
  const tagNote = it.diff === 'avoided' || it.diff === 'deescalate' ? `<span class="badge b-gray">${esc(tx(DIFFS[it.diff]))}</span>` : '';
  return `<article class="card t-${it.tier}">${gap ? `<span class="seal" title="${esc(tx(DIFFS[it.diff]))}">${SEAL()}</span>` : ''}<h4>${esc(tx(it.title))}</h4><p>${esc(tx(it.plain))}</p>
  <div class="meta">${basisChip(it)}${it.tier !== 'done' && it.tier !== 'info' ? `<span>${ic('info', 'sm')}${esc(covTxt(it, S.p.plan))}</span>` : ''}${dueTxt(it)}${tagNote}</div>
  ${askBtn(it)}
  ${why.length ? `<details><summary>${ic('chevR', 'sm')}${t(`왜 필요한가요? 근거 ${why.length}개`, `Why this? ${why.length} reasons`)}</summary><ul class="reasons">${why.map(w => `<li>${srcChip(w.tag)}<span>${esc(tx(w))}</span></li>`).join('')}</ul></details>` : ''}</article>`;
}
/* ---------- member risk: did it cross the testing threshold? (no peer comparison) ---------- */
const VERD = {
  gc: [{ ko: '위내시경 따로 할 만큼은 아니에요', en: 'Not high enough for a separate endoscopy' }, { ko: '대장내시경 할 때 위내시경도 같이', en: 'Add endoscopy to your next colonoscopy' }, { ko: '위내시경이 필요한 수준이에요', en: 'High enough to need endoscopy' }],
  hbv: [{ ko: '검사 필요 없어요', en: 'No test needed' }, { ko: '검사를 권해요', en: 'Testing recommended' }, { ko: '지금 검사를 권해요', en: 'Test now' }],
  hp: [{ ko: '검사 필요 없어요', en: 'No test needed' }, { ko: '검사를 권해요', en: 'Testing recommended' }, { ko: '다음 진료 때 검사해요', en: 'Test at the next visit' }],
  ltbi: [{ ko: '검사 필요 없어요', en: 'No test needed' }, { ko: '결핵 혈액검사를 권해요', en: 'TB blood test recommended' }],
  hcc: [{ ko: '간 초음파 감시는 필요 없어요', en: 'No liver ultrasound surveillance needed' }, { ko: '6개월마다 간 초음파가 필요해요', en: 'Liver ultrasound every 6 months' }]
};
function memberRiskHTML(r) {
  const rows = riskRows(r); if (!rows.length) return '';
  const lv = w => { const th = (w.sc.thr || []).slice().sort((a, b) => a - b); let n = 0; th.forEach(x => { if (w.sc.you >= x) n++; }); return n; };
  const row = w => {
    const n = w.known ? -1 : lv(w), V = VERD[w.id] || [], v = n >= 0 ? V[Math.min(n, V.length - 1)] : null;
    const cls = w.known ? 'kn' : n === 0 ? 'lo' : n >= (V.length - 1) ? 'hi' : 'md';
    const because = (w.factors || []).map(f => tx(f).split(/[:：(（]/)[0].trim()).filter(x => x && !/^\d|%|IGRA/.test(x)).slice(0, 2).join(', ');
    const th = (w.sc.thr || []).map(x => `<span class="th" style="left:${scalePos(x, w.sc)}%"></span>`).join('');
    return `<details class="mrow"><summary><span class="mn">${esc(w.name)}</span><span class="mv ${cls}">${esc(w.known ? w.value : tx(v))}</span>${because ? `<span class="mb">${t(`이유: ${because}`, `Because: ${because}`)}</span>` : ''}<span class="mbar" aria-hidden="true"><span class="ax"></span>${th}<span class="yo" style="left:${scalePos(w.sc.you, w.sc)}%"></span></span></summary><div class="rbody">${factorsHTML(w.factors)}<p class="rnote">${esc(w.note)}</p></div></details>`;
  };
  return `<section class="mrisk"><h3>${t('검사가 필요한지 이렇게 정했어요', 'How we decided what you need')}</h3><p class="cap">${t('회원님의 위험이 검사 권고 기준을 넘었는지만 봐요. 막대의 세로선이 기준, 점이 회원님이에요.', 'We only check whether your risk crosses the testing threshold. Lines mark the threshold; the dot is you.')}</p>${rows.map(row).join('')}</section>`;
}
/* ---------- full checklist: every life-critical screening, with a reason ---------- */
function checklist(r) {
  const pr = r.profile, a = S.p.answers || {}, rec = S.p.record, age = pr.age || 0, F = pr.sex === 'F', M = pr.sex === 'M';
  const fh = new Set(a.fh || []), fhAsked = Array.isArray(a.fh), smoke = a.smoke || (S.p.claims || {}).smoke;
  const meas = rec ? rec.meas || {} : {}, labs = rec ? rec.labs || {} : {};
  const D = [
    [t('암', 'Cancer'), [
      ['stomach', t('위암', 'Stomach'), /^(gi_alarm|gi_neoplasia|egd|gim|hp_|gc_)/, true, () => t('위암 위험이 기준보다 낮아요.', 'Stomach cancer risk is below the threshold.')],
      ['crc', t('대장암', 'Colorectal'), /^(crc|colo|lynch)/, true, () => age < 45 ? t('45세부터 시작해요.', 'Starts at 45.') : age > 85 ? t('85세 이후는 권하지 않아요.', 'Not advised after 85.') : t('기록을 확인하고 있어요.', 'Checking your records.')],
      ['liver', t('간암', 'Liver'), /^(hcc|fib4|hbv_relink|fluke)/, true, () => t('B형간염 보균이나 간경화가 없어서 정기 감시 대상이 아니에요.', 'No hepatitis B carrier state or cirrhosis, so no routine surveillance.')],
      ['lung', t('폐암', 'Lung'), /^(ldct|quit)/, true, () => age < 50 ? t('50세부터 흡연력이 있으면 대상이에요.', 'From 50 with a smoking history.') : smoke === 'never' ? t('담배를 피운 적이 없어서 폐 CT 검진 대상이 아니에요.', 'Never smoked, so not eligible for lung CT screening.') : t('흡연량이나 끊은 기간이 기준에 안 맞아요.', 'Smoking history does not meet the criteria.')],
      ['breast', t('유방암', 'Breast'), /^(mammo|dense|brca)/, F, () => age < 40 ? t('40세부터 2년마다 해요.', 'Every 2 years from 40.') : t('75세 이후는 의사와 상의해요.', 'After 75, decide with your doctor.')],
      ['cervix', t('자궁경부암', 'Cervical'), /^cervix/, F, () => t('기록을 확인하고 있어요.', 'Checking your records.')],
      ['panc', t('췌장암', 'Pancreas'), /^panc/, true, () => !fhAsked ? t('가족력을 여쭤본 뒤 정해요.', 'Decided after the family history question.') : t('평균 위험이라 검진을 권하지 않아요. 직계 가족 중 췌장암이 생기거나 유전자 변이가 확인되면 고위험 검진을 시작해요.', 'Average risk: screening is not recommended. If a close relative is diagnosed or a gene variant is found, high-risk surveillance starts.')],
      ['prostate', t('전립선암', 'Prostate'), /^psa/, M, () => age >= 55 && age <= 69 ? { st: 'talk', w: t('PSA 검사는 장단점을 듣고 의사와 함께 정해요.', 'Decide on PSA testing with your doctor after hearing pros and cons.') } : age > 69 ? t('70세 이후는 권하지 않아요.', 'Not advised after 70.') : t('55세부터 의사와 상의해요.', 'Discuss from 55.')],
      ['thyroid', t('갑상선암', 'Thyroid'), /^thyroid/, true, () => t('증상이 없으면 초음파 검진을 권하지 않아요.', 'Without symptoms, ultrasound screening is not recommended.')],
      ['npc', t('비인두암', 'Nasopharynx'), /^npc/, ['CN', 'VN', 'TW'].includes(pr.country), () => t('가족력이 없어서 따로 검사하지 않아요. 코피, 한쪽 귀 먹먹함, 목 멍울이 생기면 바로 진료를 보세요.', 'No family history, so no test. See a doctor for nosebleeds, one-sided ear fullness or a neck lump.')]
    ]],
    [t('심장, 혈관, 대사', 'Heart and metabolism'), [
      ['bp', t('혈압', 'Blood pressure'), /^bp_/, true, () => meas.sbp ? t(`결과지 ${meas.sbp}/${meas.dbp}, 약이 필요한 범위는 아니에요. 진료 때마다 다시 재요.`, `${meas.sbp}/${meas.dbp} on your report; not in the treatment range. Rechecked at each visit.`) : t('진료 때마다 재요.', 'Checked at each visit.')],
      ['lipid', t('콜레스테롤', 'Cholesterol'), /^(lipid|ldl190|statin|lpa)/, true, () => t('지금은 약을 상의할 수준이 아니에요.', 'Not at a level to discuss medicine.')],
      ['dm', t('당뇨', 'Diabetes'), /^(dm|predm)/, true, () => labs.a1c ? t(`당화혈색소 ${labs.a1c}%, 정상이에요.`, `A1c ${labs.a1c}%, normal.`) : t('3년마다 검사해요.', 'Tested every 3 years.')],
      ['ckd', t('콩팥', 'Kidneys'), /^ckd/, true, () => labs.egfr ? t(`콩팥 기능 ${labs.egfr}, 정상이에요.`, `Kidney function ${labs.egfr}, normal.`) : t('혈액검사로 같이 봐요.', 'Checked with routine blood work.')],
      ['aaa', t('복부 대동맥류', 'Aortic aneurysm'), /^aaa/, M, () => t('65~75세에 담배를 피운 적 있는 남성만 대상이에요.', 'Only for men 65 to 75 who ever smoked.')]
    ]],
    [t('감염', 'Infections'), [
      ['hbv', t('B형간염', 'Hepatitis B'), /^hbv_/, true, () => t('면역이 있거나 이미 확인됐어요.', 'Immune or already checked.')],
      ['hcv', t('C형간염', 'Hepatitis C'), /^hcv/, true, () => t('평생 한 번이면 돼요.', 'Once in a lifetime is enough.')],
      ['tb', t('잠복결핵', 'Latent TB'), /^(igra|tb_|ltbi)/, true, () => t('결핵이 흔한 나라 출신이 아니어서 대상이 아니에요.', 'Not from a high-TB country.')],
      ['hiv', t('HIV', 'HIV'), /^hiv/, true, () => age <= 65 ? { st: 'talk', w: t('15~65세는 평생 한 번 검사를 권해요. 받은 적 없으면 첫 방문 때 말씀하세요.', 'Once for everyone 15 to 65. Mention it at your first visit if never tested.') } : t('65세 이후는 위험이 있을 때만 해요.', 'After 65, only with risk factors.')],
      ['chagas', t('샤가스병', 'Chagas'), /^chagas/, pr.country === 'MX', () => '']
    ]],
    [t('뼈와 예방접종', 'Bones and vaccines'), [
      ['bone', t('골다공증', 'Osteoporosis'), /^(dxa|osteo)/, F || age >= 70, () => F ? t('65세부터 골밀도 검사를 해요.', 'Bone density from 65.') : t('남성은 위험이 있을 때 상의해요.', 'Men: discuss if at risk.')],
      ['vax', t('예방접종', 'Vaccines'), /^(vax|hbv_vaccine)/, true, () => t('독감은 매년, 나머지는 나이에 맞춰 챙겨요.', 'Flu yearly; others by age.')]
    ]]
  ];
  const rank = { urgent: 0, now: 1, next: 2, routine: 3, info: 4, done: 5 };
  return D.map(([g, rows]) => [g, rows.filter(x => x[3]).map(([k, nm, re, , fb]) => {
    const its = r.items.filter(i => re.test(i.id)).sort((p, q) => rank[p.tier] - rank[q.tier]);
    if (its.length) { const top = its[0]; const st = ['urgent', 'now', 'next'].includes(top.tier) ? 'need' : top.tier === 'info' ? 'talk' : top.tier === 'routine' ? 'routine' : 'done'; return { k, nm, st, w: tx(top.title) }; }
    const v = fb(); return typeof v === 'object' ? { k, nm, st: v.st, w: v.w } : { k, nm, st: 'no', w: v };
  }).filter(x => x.w || x.st !== 'no')]);
}
function checklistHTML(r) {
  const L = { need: t('필요', 'Needed'), talk: t('상의', 'Discuss'), routine: t('정기', 'Routine'), done: t('완료', 'Done'), no: t('필요 없음', 'Not needed') };
  const groups = checklist(r), n = groups.reduce((s, g) => s + g[1].length, 0);
  return `<section class="chk"><h3>${t('생명과 직결되는 검진, 빠짐없이 확인했어요', 'Every life-critical screening, checked')}</h3><p class="cap">${t(`${n}가지를 회원님 나이, 성별, 출생국, 가족력, 결과지로 하나씩 따졌어요.`, `${n} checks, each weighed against your age, sex, birth country, family history and report.`)}</p>${groups.map(([g, rows]) => `<div class="chg"><div class="chg-h">${esc(g)}</div>${rows.map(x => `<div class="chr"><span class="chn">${esc(x.nm)}</span><span class="chs s-${x.st}">${esc(L[x.st])}</span><span class="chw">${esc(x.w)}</span></div>`).join('')}</div>`).join('')}</section>`;
}
function rPlan(b, f) {
  const r = evalMe();
  const nm = nat() ? S.p.name : S.p.nameEn;
  const by = tr => r.items.filter(i => i.tier === tr);
  const act = ['urgent', 'now', 'next'], rest = ['routine', 'info', 'done'];
  const nNow = by('urgent').length + by('now').length, nGap = r.items.filter(i => GAP.has(i.diff) && i.tier !== 'done').length;
  const nRest = rest.reduce((s, tr) => s + by(tr).length, 0);
  b.innerHTML = `${(S.jr && S.jr.fromCall) || (S.cvLast && S.cvLast.kind === 'care' && (S.cvLast.d.qs || []).length) ? `<div class="know">${ic('phone')}<span>${t('통화에서 직접 답하신 내용으로 만든 안내예요. 다음 단계는 카카오톡으로도 보내 드렸어요.', 'Built from what you said on the call. Next steps were also sent on KakaoTalk.')}</span></div>` : ''}${S.prod === 'bridge' ? `<div class="know">${ic('file')}<span>${t('이 화면은 한국어 설명이에요. 주치의께는 아래 영어 노트를 보여 주세요.', 'This screen is your explanation. Show your doctor the English note below.')}</span></div>` : ''}<div class="plh"><div class="dt"><span>${S.care ? esc(t(`${cDate(cToday(), { year: true })} 기준`, `As of ${cDate(cToday(), { year: true })}`)) : t('2026년 11월 23일 기준', 'As of Nov 23, 2026')}</span><button class="btn ghost sm" data-act="restart">${t('처음부터', 'Start over')}</button></div><h2>${esc(nm ? (S.prod === 'bridge' ? t(`${nm} 님 검진 결과 설명`, `${nm}'s results explained`) : t(`${nm} 님 맞춤 안내`, `Plan for ${nm}`)) : t('맞춤 안내', 'Your plan'))}</h2>
  ${planMadeHTML()}${moreQHTML()}
  <div class="facts">${r.factors.slice(0, 5).map(x => `<span>${esc(tx(x))}</span>`).join('')}</div>
  <div class="sumrow"><div class="now"><b>${nNow}</b><span>${t('지금', 'Now')}</span></div><div><b>${by('next').length}</b><span>${t('다음 진료 때', 'Next visit')}</span></div><div><b>${by('done').length}</b><span>${t('이미 하심', 'Done')}</span></div></div>
  ${nGap ? `<div class="legend"><span class="seal sm">${SEAL()}</span><span>${t(`${nGap}개는 미국 표준 안내에는 없거나 늦게 나오는 항목이에요.`, `${nGap} items are missing or late in standard US outreach.`)}</span></div>` : ''}</div>
  ${act.filter(tr => by(tr).length).map(tr => `<div class="tierh"><span class="dot ${tr}"></span>${esc(tx(TIER[tr]))}<span class="ct">${by(tr).length}</span></div>${by(tr).map(cardHTML).join('')}`).join('')}
  ${checklistHTML(r)}
  ${memberRiskHTML(r)}
  ${nRest ? `<details class="prest"><summary>${ic('chevR', 'sm')}${t(`나머지 안내 ${nRest}개 (정기, 상의, 이미 하신 것)`, `${nRest} more (routine, to discuss, done)`)}</summary>${rest.filter(tr => by(tr).length).map(tr => `<div class="tierh"><span class="dot ${tr}"></span>${esc(tx(TIER[tr]))}<span class="ct">${by(tr).length}</span></div>${by(tr).map(cardHTML).join('')}`).join('')}</details>` : ''}`;
  const br = S.prod === 'bridge';
  f.innerHTML = `<button class="btn sec" data-act="letter">${ic('clip')}${br ? t('영어 노트', 'English note') : t('주치의 요청서', 'Doctor request')}</button>${S.care ? `<button class="btn" data-act="ctohome">${ic('home')}${t('건강 관리 홈', 'Care home')}</button>` : `<button class="btn" data-act="book">${ic(br ? 'search' : 'cal')}${br ? t('한국어 의사 찾기', 'Find a doctor') : t('예약 도움', 'Help me book')}</button>`}`;
}
// the cap keeps the start short; anyone who wants a sharper plan can keep answering from here
function moreQHTML() {
  const st = qState(); if (!st.capped || !st.more) return '';
  return `<button class="moreq" data-act="qmore"><span class="ss-i">${ic('q')}</span><span><b>${t('질문 몇 개 더 답하면 더 정확해져요', 'A few more answers make this sharper')}</b><small>${t('안 해도 괜찮아요. 1분쯤 걸려요.', 'Optional, about a minute.')}</small></span>${ic('chevR', 'sm')}</button>`;
}
function letterData() {
  const r = evalMe(), C = A.COUNTRIES[S.p.country] || A.COUNTRIES.OTHER;
  return { r, C, req: r.items.filter(i => ['urgent', 'now', 'next'].includes(i.tier)), disc: r.items.filter(i => i.tier === 'info'), doc: r.items.filter(i => i.tier === 'done' && (i.source === 'record' || i.hedis || i.diff === 'avoided' || i.diff === 'deescalate')) };
}
function letterModel() {
  const { C, req, disc, doc } = letterData();
  const home = S.p.record ? (S.p.country === 'KR' ? `Korean checkup report ${S.p.record.date} reviewed.` : `Checkup report from ${C.name.en} (${S.p.record.date}) reviewed.`) : 'No home-country records.';
  const evs = i => i.evidence.map(e => A.EVIDENCE[e]).filter(Boolean).map(e => `${e.org} ${e.year}`).join('; ');
  const br = S.prod === 'bridge', nm = S.p.nameEn || 'Member';
  const covEn = i => { const c = A.COVER[i.cov] || A.COVER.visit; return c[(S.p.plan || 'MA') === 'MA' ? 'ma' : 'emp'].en; };
  const insK = br && S.jr ? S.jr.ins : null, insEn = { medicare: 'Medicare', emp: 'an employer plan', aca: 'an ACA marketplace plan', medicaid: 'Medicaid', none: 'no insurance' }[insK] || '';
  return {
    nm, br, title: br ? `Ansim Bridge note: ${nm}` : `Request for preventive care: ${nm}`,
    who: `Born ${S.p.birthYear} in ${C.name.en}${S.p.arrivalYear ? `, in the US since ${S.p.arrivalYear}` : ''}. ${home}`,
    find: br && S.p.record ? S.p.record.lines.filter(l => l.found.length).map(l => ({ kr: `${l.label}: ${l.value}`, en: l.found.map(z => z.en).join('; ') })) : [],
    req: req.map(i => ({ title: i.title.en, body: i.pcp, icd: i.icd, cpt: i.tests.map(x => x.cpt), ev: evs(i), cov: br ? (insK === 'none' ? 'The patient is uninsured; please advise self-pay or sliding-fee options.' : `Coverage: ${insEn ? `patient reports ${insEn}; ` : ''}please confirm with the plan.`) : '' })),
    doc: doc.map(i => i.pcp), disc: disc.map(i => i.pcp),
    lh: br ? 'Korean checkup results converted for US care' : 'Care coordination for Pacific Hanbit Medical Group',
    rev: br ? 'Translated from the Korean report by AI and checked by the patient. Pilot service; mappings have not yet been reviewed by a physician.' : ''
  };
}
const LETTER_FINE = 'Prepared by Ansim AI. Clinical decisions rest with the treating physician.';
function letterText() {
  const M = letterModel();
  const out = [M.title, M.who, ''];
  if (M.find.length) { out.push('Korean checkup findings in US terms:'); M.find.forEach(x => out.push(`- ${x.en}`)); out.push(''); }
  out.push(M.br ? 'Recommended follow-up:' : 'Requests:');
  M.req.forEach((i, k) => out.push(`${k + 1}. ${i.title}. ${i.body} [ICD-10 ${i.icd.join(', ') || 'n/a'}; CPT ${i.cpt.join(', ') || 'n/a'}]${i.cov ? ' ' + i.cov : ''}`));
  if (M.doc.length) { out.push('', 'Done abroad or not needed (please document):'); M.doc.forEach(x => out.push(`- ${x}`)); }
  if (M.disc.length) { out.push('', 'To discuss:'); M.disc.forEach(x => out.push(`- ${x}`)); }
  out.push('', M.rev ? M.rev + ' ' + LETTER_FINE : LETTER_FINE);
  return out.join('\n');
}
function rLetter(b, f) {
  const M = letterModel();
  b.innerHTML = `${backBtn('toplan', t('안내로 돌아가기', 'Back to plan'))}<h2 class="qt">${M.br ? t('주치의용 안심 브릿지 노트', 'Ansim Bridge note for your doctor') : t('주치의께 보여 드릴 요청서', 'Request for your doctor')}</h2><p style="font-size:16px;margin:-6px 0 16px">${M.br ? t('한국 검진 소견을 미국 병명과 진단 코드, 학회 기준으로 바꿨어요. 진료 때 보여 주시거나 미리 보내 주세요.', 'Korean findings mapped to US diagnoses, codes and guidelines. Show it at your visit or send it ahead.') : t('영어로 되어 있어요. 진료 때 보여 주시거나 미리 보내 주세요.', 'Show this at your visit or send it ahead.')}</p>
  <div class="doc"><div class="lh">${WM(18, 'en')}<span>${esc(M.lh)}</span></div><h3>${esc(M.title)}</h3><div class="who">${esc(M.who)}</div>
  ${M.find.length ? `<div class="sec">Korean checkup findings in US terms</div><ul class="fmap">${M.find.map(x => `<li><span class="kr" lang="ko">${esc(x.kr)}</span><b>${esc(x.en)}</b></li>`).join('')}</ul>` : ''}
  <div class="sec">${M.br ? 'Recommended follow-up' : 'Requests'}</div><ol>${M.req.map(i => `<li><b>${esc(i.title)}.</b> ${esc(i.body)}<div class="cds">${i.icd.length ? 'ICD-10 ' + i.icd.map(c => `<code>${esc(c)}</code>`).join(' ') : ''}${i.cpt.length ? ' CPT ' + i.cpt.map(x => `<code>${esc(x)}</code>`).join(' ') : ''}</div><div class="cds">${esc(i.ev)}</div>${i.cov ? `<div class="cds">${esc(i.cov)}</div>` : ''}</li>`).join('')}</ol>
  ${M.doc.length ? `<div class="sec">Done abroad or not needed (please document)</div><ul>${M.doc.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}${M.disc.length ? `<div class="sec">To discuss</div><ul>${M.disc.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
  <p class="fine" style="margin-top:14px">${M.rev ? esc(M.rev) + ' ' : ''}${LETTER_FINE}</p></div>`;
  f.innerHTML = `<button class="btn sec" data-act="pdf">${ic('download')}${t('PDF 저장', 'Save PDF')}</button><button class="btn" data-act="share">${ic('share')}${t('보내기', 'Send')}</button>`;
}
/* ---------- the request as a real PDF (Helvetica, no libraries) ---------- */
const HV = [278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584];
const HB = [278,333,474,556,556,889,722,238,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,333,333,584,584,584,611,975,722,722,722,722,667,611,778,722,278,556,722,611,833,722,778,667,778,722,667,611,722,667,944,667,667,611,333,278,333,584,556,333,556,611,556,611,556,333,611,611,278,278,556,278,889,611,611,611,611,389,556,333,611,556,778,556,556,500,389,280,389,584];
const pdfTxt = s => String(s == null ? '' : s).replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, '-').replace(/≥/g, '>=').replace(/≤/g, '<=').replace(/×/g, 'x').replace(/…/g, '...').replace(/µ/g, 'u').normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^\x20-\x7E]/g, '');
const pdfW = (s, z, b) => { const W = b ? HB : HV; let w = 0; for (let k = 0; k < s.length; k++) w += W[s.charCodeAt(k) - 32] || 556; return w * z / 1000; };
function pdfWrap(s, z, b, max) {
  const out = []; let line = '';
  pdfTxt(s).split(/\s+/).filter(Boolean).forEach(wd => { const tryL = line ? line + ' ' + wd : wd; if (!line || pdfW(tryL, z, b) <= max) line = tryL; else { out.push(line); line = wd; } });
  if (line) out.push(line);
  return out;
}
const pdfName = () => `Ansim-${S.prod === 'bridge' ? 'bridge-note' : 'request'}-${(S.p.nameEn || 'member').replace(/[^A-Za-z0-9]+/g, '-')}.pdf`;
function letterPDF() {
  const M = letterModel(), PW = 612, PH = 792, L = 60, R = 552, TOP = 742, BOT = 76, IN = 20;
  const INK = [18, 26, 22], MUT = [98, 106, 102], GRN = [18, 112, 79], ORG = [244, 122, 63], RUL = [214, 217, 212];
  const pages = []; let ops = null, y = 0;
  const n2 = v => (+v).toFixed(2), col = c => c.map(v => (v / 255).toFixed(3)).join(' ');
  const pe = s => s.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
  const text = (x, yy, s, z, b, c) => ops.push(`BT /${b ? 'F2' : 'F1'} ${z} Tf ${col(c || INK)} rg ${n2(x)} ${n2(yy)} Td (${pe(pdfTxt(s))}) Tj ET`);
  const rtext = (yy, s, z, b, c) => text(R - pdfW(pdfTxt(s), z, b), yy, s, z, b, c);
  const rule = (yy, c, w) => ops.push(`${col(c || RUL)} RG ${w || 0.8} w ${L} ${n2(yy)} m ${R} ${n2(yy)} l S`);
  const dot = (cx, cy, r, c) => { const k = 0.5523 * r, P = (a, b2) => `${n2(a)} ${n2(b2)}`; ops.push(`${col(c)} rg ${P(cx + r, cy)} m ${P(cx + r, cy + k)} ${P(cx + k, cy + r)} ${P(cx, cy + r)} c ${P(cx - k, cy + r)} ${P(cx - r, cy + k)} ${P(cx - r, cy)} c ${P(cx - r, cy - k)} ${P(cx - k, cy - r)} ${P(cx, cy - r)} c ${P(cx + k, cy - r)} ${P(cx + r, cy - k)} ${P(cx + r, cy)} c f`); };
  const page = () => {
    ops = []; pages.push(ops);
    if (pages.length === 1) {
      const z = 24, base = TOP - 20;
      text(L, base, 'ansim', z, true, GRN); text(L + pdfW('ansim', z, true), base, '.ai', z, true, ORG);
      if (M.br) { rtext(TOP - 8, 'Ansim Bridge', 8.5, false, MUT); rtext(TOP - 19, 'Korean results for US care', 8.5, true, INK); } else { rtext(TOP - 8, 'Care coordination for', 8.5, false, MUT); rtext(TOP - 19, 'Pacific Hanbit Medical Group', 8.5, true, INK); }
      rule(TOP - 34, RUL, 1); y = TOP - 62;
    } else { text(L, TOP - 6, `${M.title} (continued)`, 8.5, false, MUT); rule(TOP - 16); y = TOP - 42; }
  };
  const need = h => { if (y - h < BOT) page(); };
  const lines = (arr, x, z, b, c, lh) => arr.forEach(s => { text(x, y, s, z, b, c); y -= lh; });
  page();
  const ttl = pdfWrap(M.title, 16, true, R - L); lines(ttl, L, 16, true, INK, 21);
  y -= 2; lines(pdfWrap(M.who, 10, false, R - L), L, 10, false, MUT, 14);
  const d = new Date(AS_OF + 'T00:00:00Z').toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
  lines([`Prepared ${d}. Member ID ${memberNo(S.persona)}.`], L, 9, false, MUT, 13);
  const section = s => { need(64); y -= 12; text(L, y, s, 11, true, GRN); y -= 7; rule(y); y -= 17; };
  if (M.find.length) { section('Korean checkup findings in US terms'); M.find.forEach(x => { const W2 = pdfWrap(x.en, 10, false, R - L - IN); need(W2.length * 13.5 + 5); text(L + 4, y, '-', 10, true, GRN); lines(W2, L + IN, 10, false, INK, 13.5); y -= 3; }); }
  section(M.br ? 'Recommended follow-up' : 'Requests');
  M.req.forEach((i, k) => {
    const T = pdfWrap(i.title + '.', 10.5, true, R - L - IN), B = pdfWrap(i.body, 10, false, R - L - IN);
    const codes = [i.icd.length ? 'ICD-10 ' + i.icd.join(', ') : '', i.cpt.length ? 'CPT ' + i.cpt.join(', ') : ''].filter(Boolean).join('    ');
    const E = (i.ev ? pdfWrap(i.ev, 8.5, false, R - L - IN) : []).concat(i.cov ? pdfWrap(i.cov, 8.5, false, R - L - IN) : []);
    need(T.length * 14 + B.length * 13.5 + (codes ? 12 : 0) + E.length * 11.5 + 10);
    text(L, y, `${k + 1}.`, 10.5, true, GRN); lines(T, L + IN, 10.5, true, INK, 14); lines(B, L + IN, 10, false, INK, 13.5);
    if (codes) { y -= 1; lines([codes], L + IN, 8.5, true, MUT, 12); }
    lines(E, L + IN, 8.5, false, MUT, 11.5); y -= 9;
  });
  const bullets = (h, arr) => { if (!arr.length) return; section(h); arr.forEach(x => { const W2 = pdfWrap(x, 10, false, R - L - IN); need(W2.length * 13.5 + 5); text(L + 4, y, '-', 10, true, GRN); lines(W2, L + IN, 10, false, INK, 13.5); y -= 5; }); };
  bullets('Done abroad or not needed (please document)', M.doc);
  bullets('To discuss', M.disc);
  need(60); y -= 14; lines(pdfWrap('Thank you for reviewing these requests with the patient.', 10, false, R - L), L, 10, false, INK, 14);
  y -= 4; lines(pdfWrap((M.rev ? M.rev + ' ' : '') + LETTER_FINE, 8.5, false, R - L), L, 8.5, false, MUT, 11.5);
  pages.forEach((p, i) => { ops = p; rule(56); text(L, 42, M.br ? 'Ansim Bridge by Ansim AI' : 'Ansim Care by Ansim AI, for Pacific Hanbit Medical Group', 8, false, MUT); rtext(42, `Page ${i + 1} of ${pages.length}`, 8, false, MUT); });
  const objs = [null, null], add = s => { objs.push(s); return objs.length; };
  const f1 = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  const f2 = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
  const kids = pages.map(p => { const st = p.join('\n'); const c = add(`<< /Length ${st.length} >>\nstream\n${st}\nendstream`); return add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PW} ${PH}] /Resources << /Font << /F1 ${f1} 0 R /F2 ${f2} 0 R >> >> /Contents ${c} 0 R >>`); });
  objs[0] = '<< /Type /Catalog /Pages 2 0 R >>';
  objs[1] = `<< /Type /Pages /Kids [${kids.map(k => k + ' 0 R').join(' ')}] /Count ${kids.length} >>`;
  const info = add(`<< /Title (${pe(pdfTxt(M.title))}) /Author (Ansim AI) /Producer (Ansim AI) >>`);
  let out = '%PDF-1.4\n'; const offs = [];
  objs.forEach((o, i) => { offs.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offs.map(o => String(o).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<< /Size ${objs.length + 1} /Root 1 0 R /Info ${info} 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return new Blob([out], { type: 'application/pdf' });
}
/* ---------- sending: share sheet inside the phone ---------- */
const MSGR = { ko: ['KakaoTalk', '카카오톡'], zh: ['WeChat', '微信'], zht: ['LINE', 'LINE'], ja: ['LINE', 'LINE'], vi: ['Zalo', 'Zalo'], es: ['WhatsApp', 'WhatsApp'], hi: ['WhatsApp', 'WhatsApp'] };
const inPhone = fn => { const prev = RL; RL = phoneLang(); try { return fn(); } finally { RL = prev; } };
function messenger() { const P = persona(), ml = (P && MLANG[P.country]) || MLANG[S.p.country] || 'ko', m = MSGR[ml] || MSGR.ko; return LL() === ml ? m[1] : m[0]; }
const shareLink = () => `https://ansim.example/r/${memberNo(S.persona).replace(/\D/g, '').slice(0, 6)}`;
function ptoast(msg) {
  $$('.screen .ptoast').forEach(n => n.remove());
  const d = document.createElement('div'); d.className = 'ptoast'; d.setAttribute('role', 'status'); d.textContent = msg; $('.screen').appendChild(d);
  setTimeout(() => d.classList.add('out'), 2800); setTimeout(() => d.remove(), 3200);
}
function openShare(anim) {
  closeShare();
  const w = document.createElement('div'); w.className = 'ssw' + (anim === false ? ' on' : '');
  w.innerHTML = inPhone(() => {
    const faxed = S.faxed && S.faxed[S.persona];
    const tg = [['smsgr', 'chat', messenger()], ['ssms', 'sms', t('문자', 'Text')], ['smail', 'mail', t('이메일', 'Email')], ['slink', 'link', t('링크 복사', 'Copy link')]];
    return `<div class="ss-back" data-act="sclose"></div><div class="ss" role="dialog" aria-modal="true" aria-labelledby="ss-h"><div class="ss-grab"></div><h3 id="ss-h">${t('요청서 보내기', 'Send the request')}</h3><p class="ss-sub">${esc(pdfName())}</p>
    <div class="ss-row">${tg.map(([a, i, n]) => `<button class="ss-t" data-act="${a}"><span class="ss-i">${ic(i)}</span><span>${esc(n)}</span></button>`).join('')}</div>
    <div class="ss-list"><button class="ss-l" data-act="pdf"><span class="ss-i">${ic('download')}</span><span><b>${t('PDF로 저장', 'Save as PDF')}</b><small>${t('휴대폰에 저장해 두고 진료 때 보여 주세요.', 'Keep it on your phone and show it at your visit.')}</small></span></button>
    <button class="ss-l" data-act="sfax"${faxed ? ' disabled' : ''}><span class="ss-i">${ic(faxed ? 'check' : 'fax')}</span><span><b>${t('주치의 진료실로 팩스', "Fax to your doctor's office")}</b><small>${faxed ? t('요청했어요. 보내면 알려 드릴게요.', "Requested. We'll tell you when it's sent.") : t('미국 병원은 팩스를 많이 써요. 코디네이터가 대신 보내 드려요.', 'Many US clinics still use fax. A coordinator sends it for you.')}</small></span></button></div>
    <button class="btn sec ss-x" data-act="sclose">${t('닫기', 'Close')}</button></div>`;
  });
  $('.screen').appendChild(w);
  if (anim !== false) requestAnimationFrame(() => requestAnimationFrame(() => w.classList.add('on')));
  const first = w.querySelector('.ss-t'); if (first) first.focus({ preventScroll: true });
}
function closeShare() { $$('.screen .ssw').forEach(n => n.remove()); }
let DLNS;
async function savePDF() {
  const blob = letterPDF(), name = pdfName();
  if (window.claude && typeof window.claude.use === 'function') {
    if (DLNS === undefined) { try { DLNS = await window.claude.use('downloads'); } catch (e) { DLNS = null; } }
    if (DLNS) {
      try { await DLNS.save({ filename: name, data: blob }); inPhone(() => ptoast(t('PDF를 저장했어요.', 'PDF saved.'))); }
      catch (e) {
        const c = e && e.code;
        if (c === 'declined') return;
        if (c === 'rate_limited') { inPhone(() => ptoast(t('저장 창이 이미 열려 있어요. 잠시 후 다시 눌러 주세요.', 'A save prompt is already open. Try again in a moment.'))); return; }
        if (c === 'host_unavailable') { inPhone(() => ptoast(t('이 앱에서는 저장이 안 돼요. 브라우저나 컴퓨터에서 열어 주세요.', 'This app cannot save files. Open the demo in a browser or on a computer.'))); return; }
        inPhone(() => ptoast(t('여기서는 PDF를 저장할 수 없어요. 보내기를 써 주세요.', 'Saving is not available here. Use Send instead.')));
      }
      return;
    }
  }
  const url = URL.createObjectURL(blob), a = document.createElement('a');
  a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 5000);
  inPhone(() => ptoast(t('PDF를 저장했어요.', 'PDF saved.')));
}
const isPhoneUA = () => /iPhone|iPad|Android/i.test(navigator.userAgent || '');
function openURL(u) { const a = document.createElement('a'); a.href = u; a.rel = 'noopener'; document.body.appendChild(a); a.click(); a.remove(); }
async function shareVia(kind) {
  const nm = S.p.nameEn || 'Member', subj = `Preventive care request: ${nm}`;
  const note = inPhone(() => t('주치의께 드릴 검진 요청서예요. 진료 때 보여 주세요.', 'My preventive care request for the doctor. Please show it at the visit.'));
  if (kind === 'msgr') {
    const m = inPhone(messenger);
    try {
      const file = new File([letterPDF()], pdfName(), { type: 'application/pdf' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: subj, text: note }); return; }
    } catch (err) { if (err && err.name === 'AbortError') return; }
    inPhone(() => ptoast(t(`데모 화면이에요. 실제 앱에서는 ${m} 공유 창이 열리고 요청서 PDF가 함께 가요.`, `Demo only. In the real app, ${m} opens with the PDF attached.`)));
  } else if (kind === 'sms') {
    if (isPhoneUA()) openURL(`sms:?&body=${encodeURIComponent(`${note} ${shareLink()}`)}`);
    inPhone(() => ptoast(t('문자에는 PDF 대신 7일 동안 열리는 링크가 가요.', 'Texts carry a link that opens for 7 days instead of the PDF.')));
  } else if (kind === 'mail') {
    let body = `${note}\n\n${letterText()}`; if (body.length > 1800) body = body.slice(0, 1800) + '...\n\n' + shareLink();
    openURL(`mailto:?subject=${encodeURIComponent(subj)}&body=${encodeURIComponent(body)}`);
    inPhone(() => ptoast(t('메일 앱에 요청서를 담았어요.', 'The request is ready in your mail app.')));
  } else if (kind === 'link') {
    const done = () => inPhone(() => ptoast(t('링크를 복사했어요. 7일 뒤 만료돼요.', 'Link copied. It expires in 7 days.')));
    try { navigator.clipboard.writeText(shareLink()).then(done, done); } catch (err) { done(); }
  } else if (kind === 'fax') {
    S.faxed = Object.assign({}, S.faxed, { [S.persona]: true }); openShare(false);
    inPhone(() => ptoast(t('팩스 요청을 받았어요. 코디네이터가 진료실 번호를 확인하고 보내요.', "Fax requested. A coordinator confirms the clinic's number and sends it.")));
  }
}
/* ---------- booking: plan benefits, visit plan, clinics ---------- */
const PLANS = {
  MA: { name: { ko: '메디케어 어드밴티지 HMO (가상 예시)', en: 'Medicare Advantage HMO (fictional example)' }, hmo: true, moop: 3900, used: 640, copay: { awv: 0, pcp: 0, spec: 20, lab: 0, img: 30, asc: 175 }, pa: ['43239'] },
  EMP: { name: { ko: '직장 보험 PPO (가상 예시)', en: 'Employer PPO (fictional example)' }, hmo: false, ded: 1500, dedUsed: 600, coins: 0.2, copay: { awv: 0, pcp: 30, spec: 50 }, pa: ['43239'] }
};
const ALLOWED = { 43239: 720, 83013: 90, 87338: 25, 86480: 75, 87177: 20, 83036: 13, 76705: 110, 82105: 22, 87517: 115, 84460: 7, 87350: 15, 86692: 30, 83695: 30, 86753: 40 };
const LANG = { ko: { ko: '한국어', en: 'Korean' }, zh: { ko: '중국어', en: 'Mandarin' }, vi: { ko: '베트남어', en: 'Vietnamese' }, ja: { ko: '일본어', en: 'Japanese' }, es: { ko: '스페인어', en: 'Spanish' }, hi: { ko: '힌디어', en: 'Hindi' } };
const SITES = {
  'Los Angeles': { lang: 'ko', area: { ko: '윌셔', en: 'Wilshire' }, gi: { ko: '올림픽', en: 'Olympic' }, d: [1.2, 2.6, 1.9] },
  'Fort Lee, NJ': { lang: 'ko', area: { ko: '포트리', en: 'Fort Lee' }, gi: { ko: '잉글우드', en: 'Englewood' }, d: [0.8, 3.1, 2.2] },
  'Flushing, NY': { lang: 'zh', area: { ko: '플러싱', en: 'Flushing' }, gi: { ko: '메인 스트리트', en: 'Main Street' }, d: [0.6, 1.4, 1.1] },
  'Garden Grove, CA': { lang: 'vi', area: { ko: '가든그로브', en: 'Garden Grove' }, gi: { ko: '웨스트민스터', en: 'Westminster' }, d: [1.0, 3.4, 2.0] },
  'San Gabriel, CA': { lang: 'zh', area: { ko: '샌개브리얼', en: 'San Gabriel' }, gi: { ko: '알함브라', en: 'Alhambra' }, d: [0.9, 2.8, 1.7] },
  'Torrance, CA': { lang: 'ja', area: { ko: '토런스', en: 'Torrance' }, gi: { ko: '가디나', en: 'Gardena' }, d: [1.4, 3.6, 2.3] },
  'Santa Ana, CA': { lang: 'es', area: { ko: '샌타애나', en: 'Santa Ana' }, gi: { ko: '오렌지', en: 'Orange' }, d: [1.1, 4.2, 2.5] },
  'Edison, NJ': { lang: 'hi', area: { ko: '에디슨', en: 'Edison' }, gi: { ko: '뉴브런즈윅', en: 'New Brunswick' }, d: [1.3, 5.0, 2.7] },
  'Boston, MA': { lang: 'ko', area: { ko: '올스턴', en: 'Allston' }, gi: { ko: '백베이', en: 'Back Bay' }, d: [1.1, 3.4, 2.6] },
  'Duluth, GA': { lang: 'ko', area: { ko: '덜루스', en: 'Duluth' }, gi: { ko: '귀넷', en: 'Gwinnett' }, d: [1.3, 4.1, 2.4] }
};
const IMG = new Set(['76705', '76706', '77080', '77067', '71271']);
function stopOf(it) {
  const cpts = (it.tests || []).map(x => x.cpt);
  if (it.tier === 'urgent') return 'pcp';
  if (it.cov === 'egd' || it.cov === 'colo' || it.cov === 'coloFollow' || cpts.some(c => ['43239', '45378', 'G0121', 'G0105'].includes(c))) return 'gi';
  if (it.cov === 'mdpp') return 'program';
  if (it.cov === 'none') return 'family';
  if (cpts.some(c => IMG.has(c))) return 'img';
  return 'pcp';
}
function coverOf(it, planKey, ded) {
  const P = PLANS[planKey] || PLANS.MA, ma = planKey !== 'EMP', cpts = (it.tests || []).map(x => x.cpt);
  const stop = stopOf(it), steps = [];
  const dx = it.cov === 'egd' && (it.icd || []).some(c => /^(K31|K92|R13|R63|K25|K27)/.test(c));
  if (!['vax0', 'mdpp', 'none', 'vaxD'].includes(it.cov) && (cpts.length || it.cov === 'rx')) steps.push('order');
  if (P.hmo && (stop === 'gi')) steps.push('ref');
  if (cpts.some(c => P.pa.includes(c)) && (it.cov !== 'egd' || dx)) steps.push('pa');
  if (it.cov === 'ldct') steps.push('sdm');
  const allowed = cpts.reduce((s, c) => s + (ALLOWED[c] || 0), 0);
  const deduct = amt => { if (ma) return amt; const fromDed = Math.min(ded.left, amt); ded.left -= fromDed; return Math.round(fromDed + (amt - fromDed) * P.coins); };
  let group = 'cov', amt = 0, note = '';
  if (it.tier === 'urgent') {
    return { group: 'cov', amt: P.copay.pcp, steps: ['soon'], stop: 'pcp', urgent: true, note: t('먼저 이번 주 안에 주치의 진료를 봐요. 내시경 같은 검사는 진료 후 의사가 정하고, 급한 검사는 보험 승인도 빨리 나와요.', 'See your doctor this week first. The doctor decides on tests like endoscopy, and urgent requests get fast plan approval.') };
  }
  switch (it.cov) {
    case 'prev0': case 'hbvScreen': case 'vax0': case 'vaxD': case 'colo': case 'coloFollow': case 'mdpp': case 'none':
      amt = 0; note = it.cov === 'none' ? t('가족분은 각자 보험의 예방 서비스로 받아요.', 'Family members use their own plan, usually $0.') : it.cov === 'colo' ? t('용종을 떼면 일부 본인부담이 생길 수 있어요.', 'Removing a polyp can add a small cost-share.') : it.cov === 'vax0' ? t('2025년부터 의사 처방 없이도 맞을 수 있어요.', 'Since 2025 no doctor order is needed.') : it.cov === 'mdpp' ? t('지역 프로그램에 바로 등록해요.', 'Enroll directly in a local program.') : t('예방 서비스라 네트워크 안이면 본인부담이 없어요.', 'Preventive service: $0 in network.'); break;
    case 'ldct': amt = 0; group = 'talk'; note = t('첫 검사 전에 의사와 상의하는 방문이 필요해요. 그 뒤 검사는 본인부담이 없어요.', 'A shared decision visit comes first. The scan itself is $0.'); break;
    case 'ltbi': if (ma) { amt = P.copay.lab; note = t('검사 사유가 기록되면 보장돼요. 이 플랜은 검사실 본인부담이 없어요.', 'Covered when the reason is documented. This plan has $0 lab copay.'); } else { amt = 0; note = t('예방 서비스라 본인부담이 없어요.', 'Preventive service: $0.'); } break;
    case 'lab': amt = ma ? P.copay.lab : deduct(allowed); note = ma ? t('진단 검사지만 이 플랜은 검사실 본인부담이 없어요.', 'Diagnostic, but this plan has $0 lab copay.') : t('남은 공제액에서 먼저 나가요.', 'Applies to your remaining deductible.'); if (it.id === 'hp_treat') note += t(' 치료약은 약값 본인부담이 따로 있어요.', ' Medicines have a separate pharmacy copay.'); break;
    case 'diag':
      if (stop === 'gi') { amt = ma ? P.copay.asc + P.copay.spec : deduct(allowed) + P.copay.spec; note = t('진단 시술 본인부담이 적용돼요.', 'Diagnostic procedure cost-share applies.'); }
      else { amt = ma ? P.copay.img + P.copay.lab : deduct(allowed); note = t('진단 영상 검사 본인부담이 적용돼요.', 'Diagnostic imaging cost-share applies.'); }
      break;
    case 'egd':
      if (dx) { amt = ma ? P.copay.asc + P.copay.spec : deduct(allowed) + P.copay.spec; note = t('결과지의 장상피화생이 사유로 기록돼서 진단 내시경으로 보장돼요.', 'The intestinal metaplasia on your report makes this a covered diagnostic exam.'); }
      else { group = 'self'; amt = allowed; note = t('위암 검진만을 위한 내시경은 미국 보험에서 보장이 안 될 수 있어요. 의사가 사유를 기록하면 달라질 수 있어요.', 'Endoscopy only for gastric cancer screening may not be covered. A documented reason can change that.'); }
      break;
    case 'rx': group = 'talk'; amt = null; note = t('먹을지 말지 의사와 정해요. 약을 시작하면 약값 본인부담이 있어요.', 'Decide with your doctor. If started, a pharmacy copay applies.'); break;
    case 'notcov': group = 'self'; amt = allowed || null; note = t('미국 지침 밖이라 보통 보장이 안 돼요.', 'Usually not covered in the US.'); break;
    default: amt = ma ? P.copay.pcp : P.copay.pcp; note = t('일반 진료 본인부담이 적용돼요.', 'Office visit copay applies.');
  }
  if (/상의|discuss/i.test(it.title.ko + it.title.en) && group === 'cov' && it.cov === 'lab') { group = 'talk'; note = t('필요한지 먼저 의사와 상의해요. 검사하면 이 플랜은 검사실 본인부담이 없어요.', 'Check with your doctor first. If done, lab copay is $0 on this plan.'); if (!ma) note = t('필요한지 먼저 의사와 상의해요. 검사하면 공제액이 적용돼요.', 'Check with your doctor first. Deductible applies if done.'); }
  return { group, amt, steps, stop, note };
}
const money = v => v == null ? t('약값 별도', 'Rx copay') : v === 0 ? '$0' : `$${fmt(v)}`;
const STEP = { soon: { ko: '이번 주 진료', en: 'Visit this week' }, order: { ko: '주치의 처방', en: 'Doctor order' }, ref: { ko: '전문의 의뢰서', en: 'Referral' }, pa: { ko: '보험 사전승인', en: 'Prior auth' }, sdm: { ko: '상의 방문 먼저', en: 'Decision visit first' } };
const STOP = {
  pcp: { ko: '주치의 연간 웰니스 방문', en: 'Annual wellness visit' },
  img: { ko: '영상 검사', en: 'Imaging' },
  gi: { ko: '소화기내과', en: 'Gastroenterology' },
  program: { ko: '당뇨 예방 프로그램', en: 'Diabetes prevention program' },
  family: { ko: '가족 안내', en: 'Family follow-up' },
  hep: { ko: '간 전문의', en: 'Hepatology' },
  breast: { ko: '유방 영상센터', en: 'Breast imaging center' }
};
function clinicFor(stop, city) {
  const s = SITES[city] || SITES['Los Angeles'], L = tx(LANG[s.lang]);
  if (stop === 'pcp') return { name: t(`퍼시픽 한빛 ${s.area.ko} 클리닉`, `Pacific Hanbit ${s.area.en} Clinic`), mi: s.d[0], lang: L, ok: true, note: t('같은 건물에서 채혈해요.', 'Blood draw in the same building.') };
  if (stop === 'img') return { name: t(`한빛 네트워크 ${s.area.ko} 영상의학센터`, `Hanbit Network ${s.area.en} Imaging`), mi: s.d[2], lang: L, ok: true };
  if (stop === 'gi') return { name: t(`한빛 네트워크 ${s.gi.ko} 소화기내과`, `Hanbit Network ${s.gi.en} GI`), mi: s.d[1], lang: L, ok: false };
  if (stop === 'program') return { name: t(`${s.area.ko} 커뮤니티센터 당뇨 예방 교실`, `${s.area.en} Community Center DPP`), mi: s.d[2], lang: L, ok: true };
  if (stop === 'hep') return { name: t(`한빛 네트워크 ${s.gi.ko} 간센터`, `Hanbit Network ${s.gi.en} Liver Center`), mi: s.d[1], lang: L, ok: false };
  if (stop === 'breast') return { name: t(`한빛 네트워크 ${s.gi.ko} 유방 영상센터`, `Hanbit Network ${s.gi.en} Breast Imaging`), mi: s.d[2], lang: L, ok: false };
  return null;
}
/* things that can be done in Korea before the flight back, with rough self-pay ranges */
const KR_OPT = {
  gim_egd: { need: 4, rec: 'kr', where: { ko: '서울 한빛병원 소화기내과 (검진 받으신 곳)', en: 'Seoul Hanbit Hospital GI clinic (where you had your checkup)' }, when: { ko: '보통 3~5일 안에 잡혀요', en: 'Usually within 3 to 5 days' }, cost: { ko: '약 20만~40만 원, 본인 부담', en: 'About ₩200,000 to ₩400,000, self-pay' }, why: { ko: '지난 내시경을 한 병원이라 비교가 쉽고, 출발 전에 끝나요. 미국에서는 의뢰서와 보험 승인까지 2~4주 걸려요.', en: 'Same hospital as your last scope, so easy to compare, and done before you fly. In the US, referral and approval take 2 to 4 weeks.' }, usWhen: { ko: '귀국 후 의뢰서와 보험 승인까지 2~4주', en: '2 to 4 weeks after return for referral and approval' } },
  egd_screen: { need: 4, rec: 'kr', where: { ko: '서울 한빛병원 건강증진센터', en: 'Seoul Hanbit Hospital Health Center' }, when: { ko: '보통 3~5일 안에 잡혀요', en: 'Usually within 3 to 5 days' }, cost: { ko: '약 10만~20만 원, 본인 부담', en: 'About ₩100,000 to ₩200,000, self-pay' }, why: { ko: '미국 보험은 검진 목적 위내시경을 잘 내주지 않아요. 한국이 훨씬 싸고 빨라요.', en: 'US plans rarely cover screening endoscopy. Korea is much cheaper and faster.' }, usWhen: { ko: '보험이 안 되면 본인 부담', en: 'Self-pay if not covered' } },
  hp_treat: { need: 3, rec: 'kr', where: { ko: '서울 한빛병원 소화기내과', en: 'Seoul Hanbit Hospital GI clinic' }, when: { ko: '숨 검사 당일 결과, 양성이면 바로 약 시작', en: 'Breath test same day; start medicine if positive' }, cost: { ko: '약 7만~15만 원 (검사, 진료, 약 2주), 본인 부담', en: 'About ₩70,000 to ₩150,000 (test, visit, 2 weeks of medicine), self-pay' }, why: { ko: '빨리 시작할수록 좋아요. 약을 다 먹고 4주 뒤 완치 확인 검사는 미국에서 해요.', en: 'Earlier is better. The cure test 4 weeks after the last pill is done in the US.' }, usWhen: { ko: '귀국 후 주치의 첫 방문에서 시작', en: 'Starts at your first US visit' } },
  hp_test: { need: 2, rec: 'kr', where: { ko: '서울 한빛병원 소화기내과', en: 'Seoul Hanbit Hospital GI clinic' }, when: { ko: '숨 검사 당일 결과', en: 'Breath test, same-day result' }, cost: { ko: '약 3만~6만 원, 본인 부담', en: 'About ₩30,000 to ₩60,000, self-pay' }, why: { ko: '양성이면 한국에서 바로 치료를 시작할 수 있어요.', en: 'If positive you can start treatment in Korea right away.' }, usWhen: { ko: '귀국 후 주치의 첫 방문에서', en: 'At your first US visit' } }
};
const HOW = {
  ref: { ko: '주치의가 전문의 의뢰서를 써요. 서류는 저희가 챙겨요.', en: 'Your doctor writes a referral; we handle the paperwork.' },
  pa: { ko: '보험 승인이 필요해요. 보통 1주 걸리고, 승인되면 저희가 예약해요.', en: 'Needs plan approval, usually a week. We book once approved.' },
  sdm: { ko: '첫 검사 전에 의사와 상의하는 짧은 방문이 있어요. 이 방문은 $0이에요.', en: 'A short talk with your doctor comes first. That visit is $0.' }
};
function costPlain(x, planKey, P) {
  const it = x.it;
  if (x.amt == null) return { a: t('약값 따로', 'Rx separate'), w: t('약국에서 약값 본인부담이 있어요 (보통 $0~$40).', 'Pharmacy copay applies, usually $0 to $40.') };
  if (x.amt === 0) return { a: '$0', w: it.cov === 'vax0' || it.cov === 'vaxD' ? t('예방접종이라 내실 돈이 없어요.', 'Vaccine: nothing to pay.') : it.cov === 'mdpp' ? t('메디케어가 내는 프로그램이에요.', 'Medicare pays for this program.') : t('예방 서비스라 내실 돈이 없어요.', 'Preventive: nothing to pay.') };
  if (planKey === 'MA') {
    const parts = [];
    if (x.stop === 'gi' && (it.cov === 'egd' || it.cov === 'diag')) parts.push(t(`시술센터 $${P.copay.asc}`, `$${P.copay.asc} procedure center`), t(`전문의 $${P.copay.spec}`, `$${P.copay.spec} specialist`));
    else if (x.stop === 'img') parts.push(t(`영상 검사 $${P.copay.img}`, `$${P.copay.img} imaging`));
    return { a: `$${fmt(x.amt)}`, w: parts.length ? t(`정해진 금액이에요: ${parts.join(', ')}.`, `Fixed copays: ${parts.join(', ')}.`) : t('정해진 진료비예요.', 'Fixed copay.') };
  }
  const left = P.ded - P.dedUsed;
  return { a: `$${fmt(x.amt)}`, w: t(`올해 공제액(보험이 내기 전에 먼저 내는 돈)이 $${fmt(left)} 남아 있어서, 보험 할인가로 직접 내세요.`, `You still have $${fmt(left)} of your deductible (what you pay before the plan pays), so you pay the plan's discounted price.`) };
}
function rBook(b, f) {
  const r = evalMe(), planKey = S.p.plan === 'EMP' ? 'EMP' : 'MA', P = PLANS[planKey], Pe = persona(), tp = tripOf();
  const its = r.items.filter(i => ['urgent', 'now', 'next'].includes(i.tier));
  const kr = tp.loc === 'kr', krDays = tp.left == null ? 99 : tp.left;
  const krOpt = it => kr && KR_OPT[it.id] && krDays >= KR_OPT[it.id].need ? KR_OPT[it.id] : null;
  if (!S.bookInit) { S.where = {}; its.forEach(i => { const o = krOpt(i); S.where[i.id] = o ? o.rec : 'us'; S.book[i.id] = coverOf(i, planKey, { left: 0 }).group !== 'self' || !!o; }); S.bookInit = true; }
  const ded = { left: planKey === 'EMP' ? P.ded - P.dedUsed : 0 };
  const rows = its.filter(i => i.tier !== 'urgent').map(i => Object.assign({ it: i, kro: krOpt(i) }, coverOf(i, planKey, S.book[i.id] && S.where[i.id] !== 'kr' ? ded : { left: ded.left })));
  const urg = its.filter(i => i.tier === 'urgent');
  const inKr = rows.filter(x => x.kro), inUs = rows.filter(x => !(x.kro && S.where[x.it.id] === 'kr'));
  const ok = S.care ? `<div class="okmsg">${ic('check')}<span>${t('AI가 예약을 잡았어요. 건강 관리 홈에서 날짜와 준비 사항을 볼 수 있어요.', 'The AI booked your visits. See dates and instructions in your care home.')}</span></div>` : S.booked ? `<div class="okmsg">${ic('check')}<span>${t('요청을 받았어요. 코디네이터가 병원과 날짜를 확인해서 카카오톡으로 알려 드릴게요. 데모라 실제로 보내지지는 않아요.', 'Request received. A coordinator will confirm clinics and dates and message you. Demo only: nothing is sent.')}</span></div>` : '';
  const fx = S.prod === 'bridge' ? [] : careFetchable();
  /* where you are */
  const locLine = kr ? (tp.ret ? t(`지금 한국에 계시고, ${jdTxt(tp.ret, true)}에 미국으로 가세요. ${krDays}일 남았어요.`, `You are in Korea and fly back ${jdTxt(tp.ret, true)}. ${krDays} days left.`) : t('지금 한국에 계시고, 미국 가는 날은 아직 몰라요.', 'You are in Korea; flight date not set yet.')) : t('미국 주치의 기준으로 잡아 드려요.', 'We book with your US doctor.');
  const loc = `<div class="bloc">${ic(kr ? 'globe' : 'home')}<span>${locLine}</span>${S.jr ? `<button class="jlink sm" data-act="bkloc">${kr ? t('미국에 돌아왔어요', "I'm back in the US") : t('한국에 있어요', "I'm in Korea")}</button>` : ''}</div>`;
  /* urgent first, depending on where you are */
  const urgHTML = urg.length ? `<section class="burg"><h3>${ic('alert')}${t('먼저, 이번 주 안에 의사를 보셔야 해요', 'First: see a doctor this week')}</h3><ul>${urg.map(i => `<li>${esc(tx(i.title))}</li>`).join('')}</ul>${kr ? `<p>${t('한국에 계시니 미국 갈 때까지 기다리지 마시고 한국에서 바로 진료를 보세요. 증상이 심하면 응급실로 가세요.', 'You are in Korea: do not wait for your flight. See a doctor here now, or go to the ER if it is severe.')}</p><p class="sm">${t('메디케어 어드밴티지는 해외 응급과 긴급 진료를 보장하는 플랜이 많지만 플랜마다 달라요. 저희가 확인해 드릴게요. 영수증과 진료 기록은 꼭 받아 두세요.', 'Many Medicare Advantage plans cover urgent and emergency care abroad, but plans differ. We will check yours. Keep receipts and records.')}</p><div class="bbtns"><button class="btn sm" data-act="bkurg" data-v="kr">${t('검진 병원 진료 잡아 주세요', 'Book the checkup hospital')}</button><button class="btn sec sm" data-act="bkurg" data-v="near">${t('가까운 병원 찾기', 'Find a clinic nearby')}</button></div>` : `<p>${t(`이번 주 주치의 진료를 먼저 잡아 드릴게요. 진료비는 $${P.copay.pcp}예요. 내시경 같은 검사는 의사가 진료 후 정하고, 급한 검사는 보험 승인도 빨리 나와요. 증상이 심하면 응급실로 가세요.`, `We will book your doctor this week first ($${P.copay.pcp}). The doctor decides on tests like endoscopy; urgent requests get fast approval. Go to the ER if severe.`)}</p><div class="bbtns"><button class="btn sm" data-act="bkurg" data-v="us">${t('이번 주 진료 잡아 주세요', 'Book this week')}</button></div>`}</section>` : '';
  /* Korea or US, per item */
  const krCard = x => { const o = x.kro, w = S.where[x.it.id], us = costPlain(x, planKey, P);
    return `<article class="kcard"><div class="kc-h"><b>${esc(tx(x.it.title))}</b></div>
    <div class="kseg" role="radiogroup"><button role="radio" aria-checked="${w === 'kr'}" data-act="bkwhere" data-v="${x.it.id}|kr">${t('한국에서', 'In Korea')}${o.rec === 'kr' ? `<span class="badge b-brand">${t('추천', 'Suggested')}</span>` : ''}</button><button role="radio" aria-checked="${w !== 'kr'}" data-act="bkwhere" data-v="${x.it.id}|us">${t('미국에서', 'In the US')}</button></div>
    ${w === 'kr' ? `<dl class="kdl"><div><dt>${t('어디서', 'Where')}</dt><dd>${esc(tx(o.where))}</dd></div><div><dt>${t('언제', 'When')}</dt><dd>${esc(tx(o.when))}</dd></div><div><dt>${t('내실 돈', 'You pay')}</dt><dd>${esc(tx(o.cost))}</dd></div></dl><p class="kwhy">${esc(tx(o.why))}</p><p class="ksm">${t('미국 보험은 한국 진료를 보통 내주지 않아요. 결과는 안심 AI가 받아서 미국 주치의께 보내요.', 'US plans usually do not pay for care in Korea. We send the results to your US doctor.')}</p>`
    : `<dl class="kdl"><div><dt>${t('언제', 'When')}</dt><dd>${esc(tx(o.usWhen))}</dd></div><div><dt>${t('내실 돈', 'You pay')}</dt><dd>${esc(us.a)}</dd></div></dl><p class="ksm">${esc(us.w)}</p>`}</article>`; };
  /* US visits */
  const sel = inUs.filter(x => S.book[x.it.id]);
  const firstDay = kr && tp.ret ? tp.ret + 4 : 15;
  const SK = ['pcp', 'hep', 'breast', 'img', 'gi', 'program'], stk = x => { const k = S.prod === 'bridge' ? x.stop : careStop(x.it); return SK.includes(k) ? k : 'pcp'; };
  const stops = SK.map(k => ({ k, xs: sel.filter(x => stk(x) === k && x.group !== 'self') })).filter(z => z.xs.length || (z.k === 'pcp' && sel.length));
  const item = x => { const c = costPlain(x, planKey, P), how = x.steps.filter(s => HOW[s]).map(s => tx(HOW[s])); return `<button class="bi" data-act="bk" data-v="${x.it.id}" aria-pressed="${!!S.book[x.it.id]}"><span class="rd"></span><span class="bi-m"><span class="bi-t">${esc(tx(x.it.title))}${x.group === 'talk' ? `<span class="badge b-gray">${t('의사와 상의', 'Discuss first')}</span>` : ''}</span><span class="bi-n">${esc(c.w)}${how.length ? ' ' + esc(how.join(' ')) : ''}</span></span><span class="bi-a ${c.a === '$0' ? 'z' : ''}">${esc(c.a)}</span></button>`; };
  const visit = stops.map((z, n) => { const c = clinicFor(z.k, Pe && Pe.city); if (!c) return ''; const day = firstDay + (z.k === 'pcp' ? 0 : z.k === 'program' ? 7 : z.k === 'breast' || z.k === 'hep' ? 10 : 14);
    const lbl = z.k === 'pcp' ? t('주치의 첫 방문', 'First visit with your doctor') : tx(STOP[z.k]);
    const xs = z.xs.length ? z.xs : [];
    return `<li><span class="vn">${n + 1}</span><div class="vb"><div class="vt"><b>${esc(lbl)}</b><span>${esc(z.k === 'gi' ? t(`${jdTxt(day)} 이후`, `After ${jdTxt(day)}`) : t(`${jdTxt(day)}쯤`, `Around ${jdTxt(day)}`))}</span></div><div class="vc">${esc(c.name)}<small>${c.mi} mi</small></div><div class="vtag"><i class="in">${t('보험 네트워크 안', 'In network')}</i><i class="${c.ok ? 'lv' : 'lu'}">${c.ok ? t(`${c.lang} 진료 확인됨`, `${c.lang} verified`) : t(`${c.lang} 진료 확인 중`, `Checking ${c.lang}`)}</i></div>${z.k === 'pcp' ? `<p>${t('연 1회 웰니스 방문이라 진료비는 $0이에요. 아래 검사 처방과 의뢰서를 이 방문에서 한 번에 받아요.', 'The yearly wellness visit is $0. Orders and referrals for everything below happen here.')}</p>` : ''}<div class="bil">${xs.map(item).join('')}</div></div></li>`; }).join('');
  const self = inUs.filter(x => x.group === 'self');
  const krSum = inKr.filter(x => S.where[x.it.id] === 'kr' && S.book[x.it.id]).length;
  const usTot = sel.filter(x => x.group !== 'self').reduce((a, x) => a + (x.amt || 0), 0);
  b.innerHTML = `${backBtn('toplan', t('안내로 돌아가기', 'Back to plan'))}<h2 class="qt">${t('예약을 도와드릴게요', "We'll help you book")}</h2>${ok}${loc}${urgHTML}
  ${inKr.length ? `<h3 class="bk-h">${t('미국 가시기 전에, 한국에서 할까요?', 'Do these in Korea before you fly?')}<span>${tp.ret ? t(`${krDays}일 남음`, `${krDays} days left`) : ''}</span></h3>${inKr.map(krCard).join('')}` : ''}
  ${kr && !inKr.length && tp.ret && krDays < 3 ? `<p class="jsub">${t('출발까지 시간이 짧아서 모두 미국 돌아가신 뒤로 잡을게요.', 'Your flight is soon, so everything is booked for after you are back.')}</p>` : ''}
  ${sel.length ? `<h3 class="bk-h">${kr ? t('미국 돌아가서', 'Back in the US') : t('이렇게 다녀오시면 돼요', 'Your visits')}<span>${t(`방문 ${stops.length}번`, `${stops.length} visits`)}</span></h3><ol class="visits">${visit}</ol>` : ''}
  ${fx.length ? `<h3 class="bk-h">${t('이미 받으신 검사', 'Tests you already had')}<span>${t('결과는 AI가 받아와요', 'The AI fetches the result')}</span></h3>${fx.map(i => `<div class="bself bfx"><b>${esc(tx(i.title))}</b><span>${t('검사한 병원에 회원님 동의로 결과를 요청하고, 오면 AI가 읽어서 안내에 반영해요.', 'We request the result from the clinic with your consent; the AI reads it and updates your plan.')}</span></div>`).join('')}` : ''}
  ${self.length ? `<h3 class="bk-h">${t('미국 보험이 안 될 수 있어요', 'May not be covered in the US')}</h3>${self.map(x => `<div class="bself"><b>${esc(tx(x.it.title))}</b><span>${esc(x.note)}</span></div>`).join('')}` : ''}
  <div class="bsum"><div><span>${t('한국에서', 'In Korea')}</span><b>${krSum ? t(`${krSum}가지, 본인 부담`, `${krSum}, self-pay`) : t('없음', 'None')}</b></div><div><span>${t('미국에서 내실 돈', 'You pay in the US')}</span><b>$${fmt(usTot)}</b></div></div>
  <p class="fine">${t('금액은 예시 플랜 기준 예상이에요. 실제 금액과 보험 승인은 코디네이터가 확인해서 알려 드려요. 병원 이름은 예시예요.', 'Amounts are estimates on an example plan. A coordinator confirms costs and approvals. Clinic names are examples.')}</p>`;
  const nReq = sel.length + krSum + fx.length;
  f.innerHTML = S.prod === 'bridge' ? `<button class="btn" data-act="booksend" ${S.booked || !nReq ? 'disabled' : ''}>${S.booked ? t('보냈어요', 'Sent') : t(`${nReq}가지 예약 요청`, `Request ${nReq} bookings`)}</button>`
    : S.care ? `<button class="btn" data-act="ctohome">${ic('home')}${t('건강 관리 홈으로', 'Go to care home')}</button>` : `<button class="btn" data-act="bkpref" ${!nReq ? 'disabled' : ''}>${ic('spark')}${t(`AI에게 ${nReq}건 예약 맡기기`, `Have the AI book ${nReq}`)}</button>`;
}

/* ============================================================ inspector */
function renderInspector() {
  const r = evalMe(), st = S.p.country ? qState() : null;
  const fired = S.p.country ? r.trace.filter(z => z.fired).length : 0;
  const act = S.p.country ? r.items.filter(i => i.tier !== 'done') : [];
  const rows = S.p.country ? riskRows(r) : [];
  const known = Object.keys(S.p.ansSrc || {}).length + (S.p.record ? 1 : 0);
  const tabs = (S.jr ? [['jr', t('회원 여정', 'Journey'), null]] : (S.cv || S.cvLast) ? [['call', t('통화', 'Call'), null]] : []).concat(S.care ? [['loop', t('관리 루프', 'Care loop'), S.care.appts.length]] : [], S.rd && S.rd.meta ? [['read', t('결과지 판독', 'Report reading'), null]] : [], [['voi', t('다음 질문', 'Next question'), st && st.phase === 'voi' ? st.ranked.filter(z => z.voi >= A.PARAMS.voiStop.v).length : null], ['risk', t('위험', 'Risk'), rows.length || null], ['plan', t('안내 변화', 'Plan'), act.length || null], ['src', t('데이터 출처', 'Sources'), known || null]]);
  $('#insp').innerHTML = `<div class="insp-h"><div><h2>${t('엔진이 보는 것', 'What the engine sees')}</h2><p>${t('회원 화면 뒤에서 일어나는 계산이에요. 데모용 화면이에요.', 'The calculation behind the member screen. Demo view.')}</p></div><span class="badge b-gray">${t(`규칙 ${A.RULES.length}개 중 ${fired}개 작동`, `${fired} of ${A.RULES.length} rules fired`)}</span></div>
  <div class="tabs" role="tablist">${tabs.map(([k, n, c]) => `<button role="tab" data-act="itab" data-v="${k}" aria-selected="${S.itab === k}">${esc(n)}${c != null ? `<span class="ct">${c}</span>` : ''}</button>`).join('')}</div>
  <div class="insp-b" role="tabpanel">${(({ voi: iVoi, risk: iRisk, plan: iPlan, src: iSrc, jr: iJr, read: iRead, loop: iLoop, call: () => iCall() || '' })[S.itab] || iVoi)(r, st)}</div>`;
}
function iVoi(r, st) {
  if (!S.p.country && !(S.p.partial && S.p.partial.country)) return `<p class="ilead">${t('태어난 나라를 알면 계산을 시작해요.', 'Starts once birth country is known.')}</p>${fixedList()}`;
  if (!st || st.phase === 'basic' || st.phase === 'safety' || st.phase === 'history') return `<p class="ilead">${t('기본 정보와 지금 증상은 항상 먼저 물어요. 그다음부터는 남은 질문마다 가능한 답을 모두 넣어 보고, 다음 진료 안내를 바꿀 가능성이 가장 큰 질문을 골라요.', 'Basics and warning symptoms always come first. After that, every remaining question is tried with each possible answer, and the one most likely to change the next-visit plan is asked.')}</p>${fixedList()}`;
  if (st.phase === 'tests') {
    const rows = A.scrRows(Object.assign(clone(S.p), { _asOf: AS_OF }));
    return `<p class="ilead">${t('지금 안내에 들어갈 검사만 골라 받은 적이 있는지 한 화면에 물어요. 중요한 순서이고, 결과지나 보험 기록에 이미 있는 검사는 빠져요. 결과에 따라 다음 질문이 열려요.', 'One screen asks about only the tests the current plan would recommend, most important first; tests already in a report or plan record are left out. Results can open the next question.')}</p>
    <ul class="ilist">${rows.map(r => `<li><span class="dot"></span><span><b>${esc(tx(A.SCR[r.k].label(S.p)))}</b><br><small>${t('지금 안내', 'Current plan')}: ${esc(r.title ? tx(r.title) : t('예전 소견 확인', 'Past findings check'))}</small></span><span class="v">${r.w}</span></li>`).join('')}</ul>`;
  }
  const stop = A.PARAMS.voiStop.v, live = st.ranked.filter(z => z.voi >= stop), low = st.ranked.filter(z => z.voi < stop);
  const tt = ids => ids.map(id => A.itemTitle(id)).filter(Boolean).slice(0, 2).map(x => tx(x)).join(', ');
  const skip = low.length ? `<p class="skipl"><b>${t('묻지 않을 질문', 'Will not ask')}</b> ${low.map(z => esc(ql(z.id))).join(', ')}<br>${t('어떤 답이 나와도 다음 진료 안내가 바뀌지 않아요.', 'No answer would change the next-visit plan.')}</p>` : '';
  if (!st.q) {
    const nAsk = S.log.filter(e => !e.upload).length, nPlan = Object.keys(S.p.ansSrc || {}).length;
    const nRec = S.p.record ? A.QUESTIONS.filter(q => { try { return q.when(S.p) && q.done(S.p) && S.p.answers[q.id] === undefined && !(S.p.ansSrc || {})[q.id] && !FIXED.includes(q.id); } catch (e) { return false; } }).length : 0;
    return `<div class="stopx">${ic('check')}<span>${t('질문을 마쳤어요.', 'Questions done.')} ${low.length ? t(`남은 ${low.length}개는 안내를 바꿀 수 없어서 묻지 않았어요.`, `The ${low.length} left could not change the plan, so they were skipped.`) : ''}</span></div><div class="minis" style="border-top:0;margin-top:4px"><div><b>${nAsk}</b><span>${t('회원이 답한 질문', 'Answered by the member')}</span></div><div><b>${nPlan}</b><span>${t('보험사 데이터로 해결', 'From plan data')}</span></div><div><b>${nRec}</b><span>${t('한국 결과지로 해결', 'From the Korean report')}</span></div></div>${skip}`;
  }
  return `<p class="ilead">${t(`답에 따라 다음 진료 안내가 바뀔 확률이에요. ${Math.round(stop * 100)}% 미만은 묻지 않아요.`, `Chance the answer changes the next-visit plan. Under ${Math.round(stop * 100)}% is skipped.`)}</p>${live.slice(0, 7).map(z => { const cur = st.q && z.id === st.q.id; return `<div class="vq ${cur ? 'cur' : ''}"><span class="nm">${esc(ql(z.id))}${cur ? `<span class="badge b-brand">${t('지금 질문', 'Asking')}</span>` : ''}</span><span class="bar"><i style="width:${Math.max(3, z.voi * 100).toFixed(0)}%"></i></span><span class="pc">${Math.round(z.voi * 100)}%</span>${z.touched.length ? `<span class="ch">${t('바뀔 수 있는 안내', 'Could change')}: ${esc(tt(z.touched))}</span>` : ''}</div>`; }).join('')}${skip}`;
}
function fixedList() {
  return `<ul class="ilist">${FIXED.map(id => { const q = A.QUESTIONS.find(z => z.id === id); const appl = S.p.country ? q.when(S.p) : true; const d = q.done(S.p); const src = S.p.ansSrc && S.p.ansSrc[id]; return `<li style="${appl ? '' : 'opacity:.5'}"><span class="dot ${d ? 'next' : 'done'}"></span><span>${esc(ql(id))}</span><span class="x">${src ? srcChip('plan') : d ? `<span class="tier next">${ic('check', 'sm')}</span>` : ''}</span></li>`; }).join('')}</ul>`;
}
function iRisk(r) {
  const rows = riskRows(r);
  if (!rows.length) return `<p class="ilead">${t('태어난 나라와 해를 알면 위험을 계산해요.', 'Risk appears once birth country and year are known.')}</p>`;
  return `<p class="ilead">${t('답할 때마다 다시 계산돼요. 항목을 누르면 무엇이 얼마나 반영됐는지 보여요.', 'Recomputed after every answer. Open a row to see each factor.')}</p>${riskKey()}<div class="irisk">${riskRowsHTML(r)}</div>`;
}
function iPlan(r) {
  const act = S.p.country ? r.items.filter(i => i.tier !== 'done') : [];
  const prev = S.prevIds;
  const order = ['urgent', 'now', 'next', 'routine', 'info'];
  const list = act.length ? order.filter(tr => act.some(i => i.tier === tr)).map(tr => `<div class="isub">${esc(tx(TIER[tr]))}</div><ul class="ilist">${act.filter(i => i.tier === tr).map(i => `<li class="${prev && !prev.has(i.id) ? 'new' : ''}"><span class="dot ${i.tier}"></span><span>${esc(tx(i.title))}</span>${GAP.has(i.diff) ? `<span class="x seal sm" title="${esc(tx(DIFFS[i.diff]))}">${SEAL()}</span>` : ''}</li>`).join('')}</ul>`).join('') : `<p class="empty">${t('아직 없어요', 'Nothing yet')}</p>`;
  const chip = (it, k) => `<span class="badge ${k === 'a' ? 'b-brand' : k === 'm' ? 'b-amber' : 'b-gray'}">${k === 'a' ? '+' : k === 'm' ? '↕' : '−'} ${esc(tx(it.title))}</span>`;
  const log = S.log.length ? `<ul class="tl">${S.log.slice(0, 10).map(e => `<li><div class="q">${esc(e.q)}</div><div class="a">${esc(e.a)}</div>${e.added.length + e.moved.length + e.removed.length ? `<div class="ch">${e.added.map(i => chip(i, 'a')).join('')}${e.moved.map(i => chip(i, 'm')).join('')}${e.removed.map(i => chip(i, 'r')).join('')}</div>` : ''}</li>`).join('')}</ul>` : `<p class="empty">${t('아직 없어요', 'Nothing yet')}</p>`;
  return `<div class="isub">${t('지금까지 만들어진 안내', 'Plan so far')}</div>${list}<div class="isub" style="margin-top:22px">${t('답할 때마다 바뀐 것', 'What each answer changed')}</div>${log}`;
}
function iSrc(r) {
  const S2 = S.p.ansSrc || {};
  const plan = Object.entries(S2).map(([k, s]) => `<li>${srcChip('plan')}<span><b style="color:var(--ink-1);font-weight:600">${esc(ql(k))}</b><br><span class="muted">${esc(tx(s))}</span></span></li>`).join('');
  const part = Object.entries(S.p.partial || {}).map(([k, s]) => `<li><span class="badge b-amber">${t('확인만', 'Confirm')}</span><span><b style="color:var(--ink-1);font-weight:600">${esc(ql(k))}</b><br><span class="muted">${esc(tx(s))}</span></span></li>`).join('');
  const recSkip = S.p.record ? A.QUESTIONS.filter(q => { try { return q.when(S.p) && q.done(S.p) && S.p.answers[q.id] === undefined && !S2[q.id] && !FIXED.includes(q.id); } catch (e) { return false; } }) : [];
  const rec = S.p.record ? `<li>${srcChip('record')}<span><b style="color:var(--ink-1);font-weight:600">${esc(S.p.record.source)}, ${esc(S.p.record.date)}</b><br><span class="muted">${t(`${S.p.record.lines.filter(x => x.found.length).length}개 항목 인식. 덕분에 건너뛴 질문: `, `${S.p.record.lines.filter(x => x.found.length).length} findings read. Questions skipped: `)}${recSkip.map(q => esc(ql(q.id))).join(', ') || t('없음', 'none')}</span></span></li>` : '';
  const fired = new Set(S.p.country ? r.trace.filter(z => z.fired).map(z => z.rule) : []);
  return `<div class="isub">${t('보험사 데이터로 이미 아는 것', 'Known from plan data')}</div>${plan ? `<ul class="srcl">${plan}</ul>` : `<p class="empty">${planFile() ? t('보험사 데이터 연결이 꺼져 있어요.', 'Plan data is switched off.') : t('이 회원은 보험사 데이터가 없어요.', 'No plan data for this member.')}</p>`}
  ${part ? `<div class="isub" style="margin-top:20px">${t('일부만 알아서 확인만 하는 것', 'Partly known, confirm only')}</div><ul class="srcl">${part}</ul>` : ''}
  <div class="isub" style="margin-top:20px">${t('한국 결과지', 'Korean report')}</div>${rec ? `<ul class="srcl">${rec}</ul>` : `<p class="empty">${t('아직 올리지 않았어요.', 'Not uploaded yet.')}</p>`}
  <div class="isub" style="margin-top:20px">${t('작동한 규칙', 'Rules fired')}</div><div class="rchips">${A.RULES.map(rl => { const z = r.trace.find(q => q.rule === rl.id); return `<span class="${fired.has(rl.id) ? 'on' : ''}" title="${esc(z ? z.note : '')}">${esc(tx(rl.name))}</span>`; }).join('')}</div>`;
}
