/* ============================================================ Ansim Bridge pilot: QR at a Korean checkup center, one sign-up screen, the member uploads the results
   The pilot runs before there is a company: no insurer or center data feed, no partner plans, no alimtalk. The center only
   hands out the QR; the member uploads the report; texts (and a plain KakaoTalk channel if they add it) carry reminders. */
const JR_CENTER = { ko: '서울 한빛병원 건강증진센터', en: 'Seoul Hanbit Hospital Health Center' };
const JR_REC_DATE = '2026-11-12';
const JR_TEAM = { ko: '안심 파일럿 팀', en: 'Ansim pilot team' };
const jrOn = () => S.prod === 'bridge';
const jrInit = () => ({ day: 0, setup: false, now: false, pcc: '+1', pnum: '', phone: null, kakao: true, cons: { pi: 0, sens: 0, xfer: 0, call: 1 }, uploaded: false, fromCall: false, byPhone: false, partial: null, city: null, ins: null, loc: 'us' });
const JD = d => new Date(Date.UTC(2026, 10, 12 + d));
function jdTxt(d, dow) {
  const x = JD(d);
  if (ko()) return `${x.getUTCMonth() + 1}월 ${x.getUTCDate()}일${dow ? ` (${'일월화수목금토'[x.getUTCDay()]})` : ''}`;
  return x.toLocaleDateString(LOCALE[LL()] || 'en-US', Object.assign({ month: 'short', day: 'numeric', timeZone: 'UTC' }, dow ? { weekday: 'short' } : {}));
}
// the pilot books everything in the US; the Korea-or-US split of the earlier design is gone
function tripOf() { return { loc: 'us', ret: null, left: null, today: 11, unknown: false }; }
// the report answers most questions; Bridge may ask only these, and at most Q_BUDGET.bridge screens of them
const BR_Q = ['birthYear', 'sex', 'symptoms', 'hx', 'hp', 'fh', 'fhGastricDetail', 'fhCrcDetail', 'fhBreastDetail', 'fhHbvWho', 'egd', 'egdFinding', 'colo', 'coloPolyp', 'hbvCare', 'hbvInterval', 'smoke', 'packYears', 'quitYear', 'dm', 'tb', 'since'];
function brTrim() { if (S.prod !== 'bridge') return; S.p.country = S.p.country || 'KR'; S.p.planDone = S.p.planDone || {}; A.QUESTIONS.forEach(q => { if (!BR_Q.includes(q.id)) S.p.planDone[q.id] = true; }); }
const brPaid = () => true;
const jrTitle = () => ({ jqr: t('안심 브릿지', 'Ansim Bridge'), jreg: t('결과 알림 받기', 'Get notified'), jhome: t('안심 브릿지', 'Ansim Bridge'), jdoc: t('한국어 의사 찾기', 'Find a doctor'), jphone: t('전화로 등록', 'Register by phone') })[S.screen] || '';
const jrApp = () => (S.jr && S.jr.kakao ? t('카카오톡', 'KakaoTalk') : t('메시지', 'Messages'));
const jrNm = () => { const P = persona(); return P ? (nat() ? P.name : P.nameEn) : ''; };

/* ---------- QR landing ---------- */
function rJqr(b, f) {
  const J = S.jr;
  b.innerHTML = `<div class="jq">${J.partial ? `<div class="know">${ic('phone')}<span>${t('통화가 중간에 끝나서 아직 등록되지 않았어요. 화면으로 하면 1분이면 끝나요.', 'The call ended early, so you are not registered yet. On screen it takes a minute.')}</span></div>` : ''}
  <div class="jco"><span class="jqr">${ic('qr')}</span><span>${esc(tx(JR_CENTER))}<small>${t('검진 안내문의 QR로 열렸어요', 'Opened from the QR on your checkup sheet')}</small></span></div>
  <h2>${t('검진 결과를 미국 의사가 바로 볼 수 있게 정리해 드려요', 'We turn your checkup results into something your US doctor can use')}</h2>
  <p class="lead">${t('결과지를 올리면 쉬운 한국어 설명과 미국 주치의용 영어 노트를 드려요. 한국어 하는 의사 찾기와 예약도 도와드려요.', 'Upload your report and get a plain-language explanation and an English note for your US doctor. We also help you find a Korean-speaking doctor and book.')}</p>
  <ol class="jsteps"><li><b>${t('지금, 알림 등록', 'Now: sign up')}</b><span>${t('번호와 동의만, 1분', 'Number and consent, one minute')}</span></li><li><b>${t('결과가 나오면 결과지 올리기', 'When results arrive: upload')}</b><span>${t('PDF나 사진', 'PDF or photos')}</span></li><li><b>${t('설명과 영어 노트 받기', 'Get the explanation and note')}</b><span>${t('원하면 의사 찾기와 예약까지', 'Doctor search and booking if you want')}</span></li></ol>
  <p class="fine">${t('파일럿 기간에는 무료예요. 검진센터는 이 QR만 안내하고, 결과를 저희에게 보내지 않아요.', 'Free during the pilot. The center only hands out this QR; it does not send us your results.')}</p>
  <button class="jlink" data-act="jhave">${t('결과지가 벌써 있어요', 'I already have my report')}</button></div>`;
  f.innerHTML = `<button class="btn sec" data-act="jbyphone">${ic('phone')}${t('전화로 할게요', 'By phone')}</button><button class="btn" data-act="jgo" data-v="jreg">${t('결과 알림 받기', 'Get notified')}</button>`;
}
/* ---------- one screen: number and consent ---------- */
const JR_CONS = () => [
  ['pi', t('(필수) 개인정보 수집과 이용', '(Required) Personal data'), t('이름과 휴대폰 번호. 결과 알림과 영문 노트의 이름 칸에만 써요. 주민번호는 저장하지 않아요.', 'Your name and mobile number, used only for reminders and the name on your English note. Your ID number is not kept.')],
  ['sens', t('(필수) 건강정보 처리', '(Required) Health data'), t('올려 주신 결과지의 검사 결과와 소견. 결과지 정리와 영문 노트에만 쓰고, 진단하거나 위험을 예측하지 않아요.', 'Results and findings on the report you upload, used only to organize and translate it. No diagnosis or risk prediction.')],
  ['xfer', t('(필수) 미국으로 보내기 (국외 이전)', '(Required) Transfer to the US'), t(`받는 곳 ${tx(JR_TEAM)}. 일을 맡기는 곳: Anthropic(AI로 결과지를 읽고 영어로 옮김)과 클라우드 업체(서버, 미국). 결과지 원본은 노트를 보내 드린 뒤 30일 안에, 나머지는 파일럿이 끝나면 지워요.`, `Recipient: ${tx(JR_TEAM)}. Processors: Anthropic (AI reading and translation) and a cloud provider (servers in the US). The original report is deleted within 30 days after your note; everything else when the pilot ends.`)],
  ['call', t('(선택) 결과지를 못 올리시면 AI 전화 한 번', '(Optional) One AI call if no report arrives'), t('한국어로 걸어요. 언제든 끌 수 있어요.', 'In Korean. Turn off anytime.')]
];
const jrPhoneOK = J => J.pnum.replace(/\D/g, '').length >= 7;
const jrReqOK = J => J.cons.pi && J.cons.sens && J.cons.xfer;
const jrCanGo = J => jrReqOK(J) && (J.now || jrPhoneOK(J));
function rJreg(b, f) {
  const J = S.jr, c = J.cons, all = jrReqOK(J) && c.call;
  b.innerHTML = `${backBtn('jhomeqr', t('처음 화면', 'Start'))}<h2 class="qt">${J.now ? t('올리기 전에 동의만 받을게요', 'Just consent before you upload') : t('결과가 나오면 알려 드릴게요', 'We will tell you when results are ready')}</h2>
  <div class="jlab">${J.now ? t('휴대폰 번호 (선택, 다음 알림용)', 'Mobile number (optional, for follow-ups)') : t('알림 받을 휴대폰 번호', 'Mobile number for reminders')}</div>
  <div class="jtelrow"><div class="jseg sm" role="radiogroup" aria-label="${t('국가 번호', 'Country code')}"><button role="radio" aria-checked="${J.pcc === '+1'}" data-act="jpcc" data-v="+1">+1</button><button role="radio" aria-checked="${J.pcc === '+82'}" data-act="jpcc" data-v="+82">+82</button></div><div class="jtel"><input id="jtel" type="tel" inputmode="tel" autocomplete="tel-national" value="${esc(J.pnum)}" placeholder="${J.pcc === '+1' ? '213 555 0148' : '10 1234 5678'}" aria-label="${t('휴대폰 번호', 'Mobile number')}"></div></div>
  <button class="jchip jkk" role="switch" aria-checked="${J.kakao ? 'true' : 'false'}" data-act="jkakao">${ic('chat', 'sm')}${t('안심 AI 카카오톡 채널도 추가', 'Also add the Ansim AI KakaoTalk channel')}</button>
  <div class="jcons"><button class="jall" role="checkbox" aria-checked="${all ? 'true' : 'false'}" data-act="jconall"><span class="jck">${all ? ic('check', 'sm') : ''}</span>${t('모두 동의', 'Agree to all')}</button>
  ${JR_CONS().map(([k, l, sub]) => `<button class="jopt" role="checkbox" aria-checked="${c[k] ? 'true' : 'false'}" data-act="jcon1" data-v="${k}"><span class="jck">${c[k] ? ic('check', 'sm') : ''}</span><span class="jtx"><b>${l}</b><small>${sub}</small></span></button>`).join('')}</div>
  ${jrCanGo(J) ? '' : `<button class="demo" data-act="jregfill">${ic('spark', 'sm')}${t('데모: 예시로 채우기', 'Demo: fill in')}</button>`}`;
  f.innerHTML = `<button class="btn" data-act="jreg" ${jrCanGo(J) ? '' : 'disabled'}>${J.now ? t('동의하고 올리기', 'Agree and upload') : t('동의하고 알림 받기', 'Agree and get notified')}</button>`;
  const i = $('#jtel'); if (i) i.addEventListener('input', () => { J.pnum = i.value; const btn = $('[data-act=jreg]'); if (btn) btn.disabled = !jrCanGo(J); });
}
/* ---------- by phone: leave a number, the coordinator calls back ---------- */
function rJphone(b, f) {
  const J = S.jr, ok = jrPhoneOK(J);
  b.innerHTML = `${backBtn('jhomeqr', t('처음 화면', 'Start'))}<h2 class="qt">${t('전화로 도와 드릴게요', 'We will call you')}</h2><p class="jsub">${t('번호를 남기시면 AI 코디네이터가 바로 한국어로 전화드려요. 1분이면 끝나요.', 'Leave a number and the AI coordinator calls you in Korean right away. About a minute.')}</p>
  <div class="jtelrow"><div class="jseg sm" role="radiogroup" aria-label="${t('국가 번호', 'Country code')}"><button role="radio" aria-checked="${J.pcc === '+1'}" data-act="jpcc" data-v="+1">+1</button><button role="radio" aria-checked="${J.pcc === '+82'}" data-act="jpcc" data-v="+82">+82</button></div><div class="jtel"><input id="jtel" type="tel" inputmode="tel" autocomplete="tel-national" value="${esc(J.pnum)}" placeholder="${J.pcc === '+1' ? '213 555 0148' : '10 1234 5678'}" aria-label="${t('전화번호', 'Phone number')}"></div></div>
  ${ok ? '' : `<button class="demo" data-act="jpfill">${ic('spark', 'sm')}${t('데모: 예시 번호 넣기', 'Demo: sample number')}</button>`}
  <p class="fine">${t('통화는 녹음돼요. 동의하지 않으시면 이 번호는 지워요.', 'Calls are recorded. If you do not agree, the number is deleted.')}</p>`;
  f.innerHTML = `<button class="btn" data-act="jpcall" ${ok ? '' : 'disabled'}>${ic('phone')}${t('지금 전화 받기', 'Call me now')}</button>`;
  const i = $('#jtel'); if (i) i.addEventListener('input', () => { J.pnum = i.value; const btn = $('[data-act=jpcall]'); if (btn) btn.disabled = !jrPhoneOK(J); });
}
/* ---------- waiting for results ---------- */
function rJhome(b, f) {
  const J = S.jr, ready = J.day >= 7;
  const steps = [[t('알림 등록', 'Signed up'), true], [t('결과 나오기', 'Results ready'), ready], [t('결과지 올리기', 'Upload'), J.uploaded], [t('설명과 영어 노트', 'Explanation and note'), J.uploaded]];
  const via = J.kakao ? t('문자와 카카오톡으로', 'by text and KakaoTalk') : t('문자로', 'by text');
  b.innerHTML = `${J.byPhone ? `<div class="know ok">${ic('phone')}<span>${t('전화로 등록했어요. 동의 내용은 문자로 보내 드렸어요.', 'Registered by phone. Your consent was sent by text.')}</span></div>` : ''}
  <div class="jstat ${ready ? 'ready' : ''}"><div class="dt">${esc(jdTxt(J.day, true))}</div><h3>${ready ? t('결과가 나왔을 거예요', 'Your results should be ready') : t('결과를 기다리고 있어요', 'Waiting for your results')}</h3>
  <p>${ready ? t('받으신 PDF나 결과지 사진을 올려 주세요. 1분이면 정리해 드려요.', 'Upload the PDF or a photo of the report. It takes about a minute.') : t(`보통 일주일 뒤 ${jdTxt(7, true)}쯤 나와요. 나오면 ${via} 알려 드릴게요. 지금은 하실 게 없어요.`, `Usually a week, around ${jdTxt(7, true)}. We will let you know ${via}. Nothing to do for now.`)}</p></div>
  <ol class="jtrack">${steps.map(([nm, d], i) => `<li class="${d ? 'done' : (steps.findIndex(s => !s[1]) === i ? 'cur' : '')}"><span class="dot"></span>${esc(nm)}</li>`).join('')}</ol>`;
  f.innerHTML = ready ? `<button class="btn" data-act="jup">${ic('file')}${t('결과지 올리기', 'Upload report')}</button>`
    : `<button class="btn sec" data-act="jup">${t('벌써 받았어요', 'I have it already')}</button><button class="btn" data-act="jday" data-v="7">${ic('spark')}${t('데모: 결과 나온 날로', 'Demo: results day')}</button>`;
}
/* ---------- lock screen with reminders ---------- */
function jrNotes() {
  const J = S.jr, nm = jrNm(), out = [];
  if (J.day >= 7) out.push({ d: 7, txt: t(`${nm} 님, ${tx(JR_CENTER)} 검진 결과가 나왔을 거예요. 받으신 PDF나 결과지 사진을 여기에 올려 주세요. 1분이면 정리해 드려요.`, `${nm}, your results from ${tx(JR_CENTER)} should be ready. Upload the PDF or a photo here; it takes about a minute.`) });
  if (J.day >= 9) out.push({ d: 9, txt: t('아직 결과지가 안 올라왔어요. 사진 찍기가 어려우시면 "도움"이라고 답해 주세요.', 'No report yet. If photos are hard, reply "help".') });
  return out.reverse();
}
function rJlock(b) {
  const J = S.jr, notes = jrNotes();
  b.innerHTML = `<div class="lock"><div class="lk-d">${esc(jdTxt(J.day, true))}</div><div class="lk-t">${J.day >= 9 ? '10:06' : '9:13'}</div>
  <div class="lk-n">${notes.map(n => `<button class="lk-card" data-act="jnote"><span class="lk-h"><span class="lk-app">${SYM(20)}${esc(jrApp())}</span><span>${n.d === J.day ? t('지금', 'now') : esc(jdTxt(n.d))}</span></span><b>${t('안심 AI', 'Ansim AI')}</b><span class="lk-x">${esc(n.txt)}</span></button>`).join('')}</div>
  <div class="lk-hint">${t('알림을 누르면 열려요', 'Tap a notification to open it')}</div></div>`;
}
/* ---------- doctor search: where you live and what insurance, nothing else ---------- */
const JR_CITY = [['Los Angeles', 'LA', 'Los Angeles'], ['Garden Grove, CA', '오렌지카운티', 'Orange County'], ['Flushing, NY', '뉴욕 플러싱', 'Flushing, NY'], ['Fort Lee, NJ', '뉴저지 포트리', 'Fort Lee, NJ'], ['Boston, MA', '보스턴', 'Boston'], ['Duluth, GA', '애틀랜타', 'Atlanta']];
const JR_INS = [['medicare', '메디케어', 'Medicare'], ['emp', '회사 보험', 'Employer plan'], ['aca', '오바마케어', 'ACA marketplace'], ['medicaid', '메디케이드, 메디캘', 'Medicaid, Medi-Cal'], ['none', '보험 없어요', 'No insurance'], ['dk', '잘 모르겠어요', 'Not sure']];
const jrInsName = k => { const r = JR_INS.find(x => x[0] === k); return r ? t(r[1], r[2]) : ''; };
function rJdoc(b, f) {
  const J = S.jr, chip = (act, k, label, on) => `<button class="pchip" aria-pressed="${on}" data-act="${act}" data-v="${esc(k)}">${esc(label)}</button>`;
  b.innerHTML = `${backBtn('toplan', t('안내로 돌아가기', 'Back to plan'))}<h2 class="qt">${t('두 가지만 알려 주세요', 'Just two things')}</h2><p class="jsub">${t('가까운 한국어 의사를 찾고, AI가 병원에 전화해서 보험이 되는지 확인한 뒤 예약해요.', 'We find Korean-speaking doctors nearby; the AI calls to check your insurance and books.')}</p>
  <div class="jlab">${t('어디 사세요?', 'Where do you live?')}</div><div class="pchips">${JR_CITY.map(([k, ko2, en]) => chip('jcity', k, t(ko2, en), J.city === k)).join('')}</div>
  <div class="jlab">${t('미국 보험은요?', 'Your US insurance?')}</div><div class="pchips">${JR_INS.map(([k, ko2, en]) => chip('jins', k, t(ko2, en), J.ins === k)).join('')}</div>
  ${J.ins === 'none' ? `<div class="know">${ic('info')}<span>${t('보험이 없어도 괜찮아요. 소득에 따라 할인되는 지역 보건센터나 현금가가 낮은 곳으로 찾아 드려요.', 'That is fine. We look for community health centers with income-based discounts or low cash prices.')}</span></div>` : J.ins === 'dk' ? `<div class="know">${ic('info')}<span>${t('괜찮아요. 병원에는 AI가 전화로 확인해요. 보험카드가 있으면 나중에 사진만 보내 주세요.', 'That is fine. The AI checks with the clinic by phone. Send a photo of your card later if you have one.')}</span></div>` : ''}
  ${J.city && J.ins ? '' : `<button class="demo" data-act="jdocfill">${ic('spark', 'sm')}${t('데모: LA, 메디케어', 'Demo: LA, Medicare')}</button>`}`;
  f.innerHTML = `<button class="btn" data-act="jdocgo" ${J.city && J.ins ? '' : 'disabled'}>${ic('spark')}${t('AI에게 예약 맡기기', 'Have the AI book')}</button>`;
}
// every item that needs a visit goes to the booking run; without insurance, self-pay items are booked too
function jrBookAll() {
  const r = evalMe(); S.book = {}; S.where = {};
  r.items.filter(i => ['urgent', 'now', 'next'].includes(i.tier)).forEach(i => { S.book[i.id] = true; S.where[i.id] = 'us'; });
  S.bookInit = true;
}
/* ---------- inspector: the journey behind the screens ---------- */
function iJr() {
  const J = S.jr; if (!J) return '';
  const at = S.screen;
  const row = (state, d, title, body) => `<li class="${state}"><span class="dot"></span><div><div class="jt"><b>${title}</b>${d != null ? `<span>${esc(jdTxt(d, true))}</span>` : ''}</div>${body ? `<p>${body}</p>` : ''}</div></li>`;
  const items = [
    row(J.setup || at !== 'jqr' ? 'done' : 'cur', 0, t('검진센터 안내문의 QR', 'QR on the checkup sheet'), t('센터는 QR만 안내해요. 결과를 저희에게 보내지 않고, 고객 정보도 넘기지 않아요.', 'The center only hands out the QR. It sends no results and no customer data.')),
    row(J.setup ? 'done' : at === 'jreg' || at === 'jphone' || at === 'call' || at === 'incall' ? 'cur' : '', 0, t('번호와 동의, 한 화면', 'Number and consent, one screen'), t(`받는 곳은 ${tx(JR_TEAM)}로 적었어요. 법인 설립 전이라 개인 운영팀이 받는 구조이고, 동의서 문구는 법률 검토가 필요해요. 알림톡은 사업자 인증이 필요해서 문자와 일반 카카오톡 채널로 보내요.`, `The recipient is ${tx(JR_TEAM)}: before incorporation, the pilot team itself receives the data, and the consent text needs legal review. Alimtalk needs a verified business, so reminders go by text and a plain KakaoTalk channel.`)),
    row(J.day >= 7 || J.uploaded ? 'done' : '', 7, t('결과 나오는 날 알림', 'Results-day reminder'), ''),
    row(J.day >= 9 || J.uploaded ? 'done' : '', 9, t('아직이면 한 번 더', 'Second reminder'), t('"도움"이라고 답하면 팀이 사진 올리는 걸 도와요.', 'Replying "help" brings a person from the team.')),
    J.cons.call ? row(J.fromCall ? 'done' : '', 11, t('그래도 없으면 AI 전화 한 번', 'Then one AI call'), t('결과지를 받았는지 묻고, 통화 중에 사진을 받아요.', 'Asks whether the report came and takes photos during the call.')) : '',
    row(J.uploaded ? 'done' : at === 'upload' || at === 'review' ? 'cur' : '', null, t('결과지 올리기와 AI 판독', 'Upload and AI reading'), t('못 읽으면 안심팀이 직접 보고 하루 안에 알려 드려요.', 'If the AI cannot read it, the team reads it within a day.')),
    row(['plan', 'letter'].includes(at) ? 'cur' : '', null, t('한국어 설명과 영어 노트', 'Explanation and English note'), t('질문은 많아야 두 개예요.', 'Two questions at most.')),
    row(['jdoc', 'bkrun', 'care', 'cres', 'cchg', 'clock'].includes(at) ? 'cur' : '', null, t('의사 찾기와 예약', 'Doctor search and booking'), t('사는 곳과 보험 종류만 물어요. 제휴 보험이 없어서 AI가 병원에 전화해 보험을 확인해요.', 'Only where they live and what insurance. With no partner plans, the AI calls the clinic to check coverage.'))
  ].join('');
  const can = J.setup && !J.uploaded;
  const btn = can ? (J.day < 7 ? `<button class="btn sm" data-act="jday" data-v="7">${t('1주일 뒤로', 'Jump 1 week')}</button>` : J.day < 9 ? `<button class="btn sm" data-act="jday" data-v="9">${t('이틀 뒤로 (아직 안 올렸을 때)', 'Jump 2 days (not uploaded)')}</button>` : J.cons.call && J.day < 11 ? `<button class="btn sm" data-act="jday" data-v="11">${t('이틀 뒤로 (그래도 안 올렸을 때)', 'Jump 2 days (still nothing)')}</button>` : '') : '';
  return `${iCall()}<p class="ilead">${t('법인 없이 하는 파일럿 기준의 흐름이에요. 시간을 앞으로 돌려 볼 수 있어요.', 'The flow for a pilot run before incorporation. You can move time forward.')}</p><div class="jbtns">${btn}<button class="btn ghost sm" data-act="restart">${t('처음부터', 'Start over')}</button></div><ol class="jtl">${items}</ol>`;
}
/* ---------- events ---------- */
function jrAct(act, v) {
  const J = S.jr; if (!J) return false;
  const go = s => { S.screen = s; renderPhone(); renderInspector(); };
  const toUpload = () => { S.p.answers.recordChoice = 'upload'; brTrim(); go('upload'); };
  const M = {
    jgo: () => go(v),
    jhome: () => go('jhome'),
    jbyphone: () => go('jphone'),
    jhomeqr: () => { J.now = false; go('jqr'); },
    jhave: () => { J.now = true; go('jreg'); },
    jpcc: () => { J.pcc = v; renderPhone(); },
    jpfill: () => { J.pnum = J.pcc === '+1' ? '213 555 0148' : '10 4821 7730'; renderPhone(); },
    jpcall: () => { if (!jrPhoneOK(J)) return; J.phone = `${J.pcc} ${J.pnum}`; S.cv = cvNew('setup'); go('call'); },
    jkakao: () => { J.kakao = !J.kakao; renderPhone(); },
    jconall: () => { const all = jrReqOK(J) && J.cons.call; Object.keys(J.cons).forEach(k => { J.cons[k] = all ? 0 : 1; }); renderPhone(); },
    jcon1: () => { J.cons[v] = J.cons[v] ? 0 : 1; renderPhone(); },
    jregfill: () => { if (!J.pnum) J.pnum = J.pcc === '+1' ? '213 555 0148' : '10 4821 7730'; Object.keys(J.cons).forEach(k => { J.cons[k] = 1; }); renderPhone(); },
    jreg: () => { if (!jrCanGo(J)) return; J.setup = true; J.partial = null; J.phone = jrPhoneOK(J) ? `${J.pcc} ${J.pnum}` : null; brTrim(); if (J.now) toUpload(); else { go('jhome'); inPhone(() => ptoast(t('등록했어요. 결과가 나오면 알려 드릴게요.', 'Signed up. We will tell you when results are ready.'))); } },
    jup: () => toUpload(),
    jday: () => { J.day = +v; if (J.day >= 11 && J.cons.call) { S.cv = cvNew('remind'); go('call'); } else go('jlock'); },
    jnote: () => toUpload(),
    jcity: () => { J.city = v; renderPhone(); },
    jins: () => { J.ins = v; renderPhone(); },
    jdocfill: () => { J.city = J.city || 'Los Angeles'; J.ins = J.ins || 'medicare'; renderPhone(); },
    jdocgo: () => { if (!J.city || !J.ins) return; jrBookAll(); S.cprefs = carePrefs(); careStart(); }
  };
  if (!M[act]) return false;
  M[act](); return true;
}
