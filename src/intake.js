/* ============================================================ intake v2 screens
   One profile screen for the basics, a progress bar by stage, and plan-screen checks ("이미 받으셨어요?")
   that replace up-front questions about past tests. */
const PROF = ['country', 'birthYear', 'sex', 'arrivalYear', 'bmi'];
const STAGES = [
  { k: 'prof', ko: '기본 정보', en: 'About you', ids: PROF.concat(['record']) },
  { k: 'sym', ko: '지금 증상', en: 'Symptoms', ids: ['symptoms'] },
  { k: 'hx', ko: '해당 사항', en: 'History', ids: ['hx'] },
  { k: 'more', ko: '자세히', en: 'Details', ids: [] },
  { k: 'plan', ko: '내 안내', en: 'Your plan', ids: [] }
];
function stageOf(q) { if (!q) return STAGES.length - 1; const i = STAGES.findIndex(s => s.ids.includes(q.id)); if (i >= 0) return i; return A.SCR_ORDER && S.p.answers && S.p.answers.scr ? STAGES.length - 2 : STAGES.findIndex(s => s.k === 'hx'); }
function stepsHTML(q) {
  const cur = stageOf(q);
  return `<ol class="isteps" aria-label="${t('진행 단계', 'Progress')}">${STAGES.map((s, i) => `<li class="${i < cur ? 'done' : i === cur ? 'on' : ''}" ${i === cur ? 'aria-current="step"' : ''}><i></i><span>${esc(t(s.ko, s.en))}</span></li>`).join('')}</ol>`;
}
// screens still ahead, at most: fixed screens not done yet (the basics count as one) plus the engine's own estimate
function leftScreens() {
  const st = qState(); if (!st.q) return 0;
  if (st.phase === 'follow' || st.phase === 'voi') return Math.max(1, Math.min(st.left || 1, qBudget() - qAsked()));
  const probe = Object.assign(clone(S.p), { country: S.p.country || (S.prof && S.prof.country) || 'KR' });
  const pend = id => { const q = A.QUESTIONS.find(z => z.id === id); try { return q && q.when(probe) && !q.done(S.p); } catch (e) { return false; } };
  const path = A.intakePath(S.p), budget = A.PARAMS[{ report: 'qBudgetReport', plan: 'qBudgetPlan', none: 'qBudgetNone' }[path]].v;
  return Math.min((PROF.some(pend) ? 1 : 0) + ['record', 'symptoms', 'hx', 'scr'].filter(pend).length + budget + 1, (PROF.some(pend) ? 1 : 0) + Math.max(1, qBudget() - qAsked()));
}

/* ---------- profile: the basics on one screen ---------- */
function profPending() {
  const probe = Object.assign(clone(S.p), { country: (S.prof && S.prof.country) || S.p.country || 'KR' });
  return PROF.filter(id => { const q = A.QUESTIONS.find(z => z.id === id); try { return q.when(probe) && !q.done(S.p); } catch (e) { return false; } });
}
function profDraft() {
  if (S.prof && S.prof.for === S.persona) return S.prof;
  const P = persona(), part = S.p.partial && S.p.partial.country;
  S.prof = { for: S.persona, country: S.p.country || (part && P ? P.country : null), birthYear: S.p.birthYear || null, sex: S.p.sex || null, arrivalYear: S.p.arrivalYear || null, height: '', weight: '', hwSkip: false };
  return S.prof;
}
function rProfile(b, f) {
  const d = profDraft(), pend = profPending(), C = A.QUESTIONS.find(z => z.id === 'country');
  const has = id => pend.includes(id);
  const part = S.p.partial && S.p.partial.country;
  const chips = (k, opts) => `<div class="pchips">${opts.map(o => `<button class="pchip" data-act="pset" data-k="${k}" data-v="${esc(String(o.v))}" aria-pressed="${String(d[k]) === String(o.v)}">${esc(o.label)}</button>`).join('')}</div>`;
  const year = (k, def, min, max) => `<div class="stepper sm"><button data-act="pyr" data-k="${k}" data-v="-1" aria-label="${t('1년 빼기', 'Minus one year')}">−</button><input id="p-${k}" data-pk="${k}" type="number" inputmode="numeric" min="${min}" max="${max}" value="${d[k] || def}"><button data-act="pyr" data-k="${k}" data-v="1" aria-label="${t('1년 더하기', 'Plus one year')}">+</button></div>`;
  const cOpts = resolveQL(C).options;
  const known = PROF.filter(id => !has(id) && (S.p.ansSrc || {})[id]).map(id => ql(id));
  b.innerHTML = `${backBtn()}${stepsHTML(currentQ())}<h2 class="qt">${t('먼저 기본 정보만 알려 주세요', 'First, a few basics')}</h2>
  <p class="jsub">${t('태어난 나라와 해에 따라 필요한 검사가 달라져요. 한 화면이면 끝나요.', 'Birth country and year change which tests you need. One screen.')}</p>
  ${known.length ? `<div class="know">${ic('link')}<span>${t(`보험 기록으로 ${known.join(', ')}은 이미 알아서 묻지 않아요.`, `Plan records already give ${known.join(', ')}.`)}</span></div>` : ''}
  <div class="pform">
  ${has('country') ? `<div class="pf"><label>${t('태어난 나라', 'Birth country')}</label>${part ? `<small class="pnote">${t('보험 기록의 언어와 이름으로 미리 골라 뒀어요. 맞으면 그대로 두세요.', 'Pre-selected from your plan record. Keep it if right.')}</small>` : ''}${chips('country', cOpts)}</div>` : ''}
  ${has('birthYear') ? `<div class="pf"><label for="p-birthYear">${t('태어난 해', 'Birth year')}</label>${year('birthYear', 1960, 1930, 2007)}</div>` : ''}
  ${has('sex') ? `<div class="pf"><label>${t('성별', 'Sex')}</label>${chips('sex', [{ v: 'F', label: t('여성', 'Female') }, { v: 'M', label: t('남성', 'Male') }])}</div>` : ''}
  ${has('arrivalYear') ? `<div class="pf"><label for="p-arrivalYear">${t('미국에 온 해', 'Year you moved to the US')}</label>${year('arrivalYear', 1995, 1950, 2026)}<small class="pnote">${t('어린 시절을 어디서 보냈는지에 따라 B형간염, 헬리코박터, 결핵 위험이 달라져요.', 'Where you spent childhood changes hepatitis B, H. pylori and TB risk.')}</small></div>` : ''}
  ${has('bmi') ? `<div class="pf"><label>${t('키와 몸무게', 'Height and weight')}</label><div class="hw"><label>${t('키 (cm)', 'Height (cm)')}<input id="p-height" data-pk="height" type="number" inputmode="decimal" value="${esc(d.height)}" ${d.hwSkip ? 'disabled' : ''}></label><label>${t('몸무게 (kg)', 'Weight (kg)')}<input id="p-weight" data-pk="weight" type="number" inputmode="decimal" value="${esc(d.weight)}" ${d.hwSkip ? 'disabled' : ''}></label></div>
    <button class="pskip" data-act="phw" aria-pressed="${d.hwSkip}">${t('잘 모르겠어요', "I'm not sure")}</button><small class="pnote">${t('아시아계는 BMI 23부터 당뇨 검사를 해요.', 'Asian Americans are tested for diabetes from BMI 23.')}</small></div>` : ''}
  </div>
  ${persona() ? `<button class="demo" data-act="pdemo">${ic('spark', 'sm')}${t('데모: 예시 정보 채우기', 'Demo: fill example')}</button>` : ''}
  <p class="perr" id="perr" role="alert"></p>`;
  f.innerHTML = `<button class="btn" data-act="psubmit">${t('다음', 'Next')}</button>`;
}
function profRead() {
  const d = profDraft();
  ['birthYear', 'arrivalYear', 'height', 'weight'].forEach(k => { const i = $('#p-' + k); if (i) d[k] = i.value; });
  return d;
}
function profAct(act, el) {
  const d = profRead(), k = el.dataset.k, v = el.dataset.v;
  if (act === 'pset') { d[k] = v; renderPhone(); return true; }
  if (act === 'pyr') { d[k] = String((+d[k] || (k === 'birthYear' ? 1960 : 1995)) + (+v)); renderPhone(); return true; }
  if (act === 'phw') { d.hwSkip = !d.hwSkip; renderPhone(); return true; }
  if (act === 'pdemo') { const P = persona(); if (P) { Object.assign(d, { country: P.country, birthYear: P.birthYear, sex: P.sex, arrivalYear: P.arrivalYear, height: P.answers.height || P.claims.height || 158, weight: P.answers.weight || 58 }); renderPhone(); } return true; }
  if (act === 'psubmit') { profSubmit(); return true; }
  return false;
}
function profSubmit() {
  const d = profRead(), pend = profPending();
  const err = m => { const e = $('#perr'); if (e) e.textContent = m; };
  const by = +d.birthYear, ay = +d.arrivalYear;
  if (pend.includes('country') && !d.country) return err(t('태어난 나라를 골라 주세요.', 'Pick your birth country.'));
  if (pend.includes('birthYear') && !(by >= 1930 && by <= 2007)) return err(t('태어난 해를 확인해 주세요.', 'Check your birth year.'));
  if (pend.includes('sex') && !d.sex) return err(t('성별을 골라 주세요.', 'Pick your sex.'));
  const byr = by || S.p.birthYear;
  if (pend.includes('arrivalYear') && !(ay >= Math.max(1950, byr || 1950) && ay <= 2026)) return err(t('미국에 온 해를 확인해 주세요. 태어난 해보다 늦어야 해요.', 'Check the year you moved. It must be after your birth year.'));
  if (pend.includes('bmi') && !d.hwSkip && !(+d.height >= 120 && +d.height <= 210 && +d.weight >= 30 && +d.weight <= 200)) return err(t('키와 몸무게를 확인해 주세요. 모르시면 "잘 모르겠어요"를 눌러 주세요.', 'Check height and weight, or tap "I\'m not sure".'));
  snapshot();
  const before = evalMe(), Q = id => A.QUESTIONS.find(z => z.id === id), parts = [];
  for (const id of PROF) {
    if (!pend.includes(id)) continue;
    const q = Q(id);
    if (!q.when(Object.assign(clone(S.p), id === 'arrivalYear' ? { country: d.country || S.p.country } : {}))) continue;
    const v = id === 'country' ? d.country : id === 'birthYear' ? by : id === 'sex' ? d.sex : id === 'arrivalYear' ? ay : (d.hwSkip ? null : { height: +d.height, weight: +d.weight });
    q.apply(S.p, v);
    parts.push(id === 'bmi' ? (v ? `${v.height} cm, ${v.weight} kg` : t('키, 몸무게 모름', 'Height and weight unknown')) : labelOf(q, v));
  }
  noteChange('profile', t('기본 정보', 'Basics'), parts.join(', '), before);
  S.screen = currentQ() ? (currentQ().id === 'record' && false ? 'q' : 'q') : 'plan';
  renderPhone(); renderInspector();
}


/* ---------- tests already done (intake v3): one screen with only the tests this member's plan calls for.
   Each row takes when, and for tests whose result changes the plan, what was found. Blank rows are fine:
   they come back on the plan screen as one-tap checks. */
const SCR_KEY_OF = Object.fromEntries(Object.entries(A.SCR).map(([k, d]) => [d.q, k]));
function scrDraft() { if (!S.scrD || S.scrD.for !== S.persona + '|' + (S.p.answers.scr ? 'done' : 'open')) S.scrD = { for: S.persona + '|' + (S.p.answers.scr ? 'done' : 'open'), v: {}, s: {} }; S.scrD.s = S.scrD.s || {}; return S.scrD; }
// "done since the report" rows: on the tests screen, or on their own screen when there are no test rows
const SINCE_OPTS = [{ v: 'done', ko: '했어요', en: 'Done' }, { v: 'notyet', ko: '아직이에요', en: 'Not yet' }, { v: 'unknown', ko: '모르겠어요', en: 'Not sure' }];
function sinceKeys() { const st = qState(); return st.q && st.q.id === 'since' ? (st.rows || []) : (st.since || []); }
function sinceInfo() { return A.sinceRows(Object.assign(clone(S.p), { _asOf: AS_OF })) || []; }
function sinceRowHTML(id, v, info) {
  const r = info.find(x => x.id === id); if (!r) return '';
  return `<section class="srow${v ? ' on' : ''}" aria-label="${esc(tx(r.q))}"><div class="srh"><b>${esc(tx(r.q))}</b><small>${esc(t('결과지 안내: ', 'From your report: '))}${esc(tx(r.title))}</small></div>
  <div class="pchips">${SINCE_OPTS.map(o => schip('sincew', id, o, v === o.v)).join('')}</div></section>`;
}
function sinceBlock(d) {
  const ks = sinceKeys(); if (!ks.length) return '';
  const info = sinceInfo(), dt = S.p.record && S.p.record.date ? `${S.p.record.date.slice(0, 4)}년 ${+S.p.record.date.slice(5, 7)}월` : '';
  return `<h3 class="shd">${t('결과지 이후에 하신 것', 'Done since your report')}</h3><p class="jsub">${t(`결과지${dt ? '(' + dt + ')' : ''}는 그날의 기록이에요. 그 뒤에 이미 받으신 검사나 치료가 있으면 알려 주세요. 안내가 그만큼 바뀌어요.`, 'A report is a snapshot. Tell us what you already did after it and the plan changes accordingly.')}</p>
  <div class="srows">${ks.map(id => sinceRowHTML(id, d.s[id], info)).join('')}</div>`;
}
function rSince(b, f) {
  const d = scrDraft(), q = currentQ(), ks = sinceKeys();
  b.innerHTML = `${backBtn()}${stepsHTML(q)}<div class="qleft">${t(`많아야 ${leftScreens()}개 남았어요`, `At most ${leftScreens()} more`)}</div>
  <h2 class="qt">${t('결과지 이후에 이미 하신 게 있나요?', 'Anything already done since the report?')}</h2>${rdQBanner(q)}${sinceBlock(d).replace(/^<h3[^>]*>[^<]*<\/h3>/, '')}`;
  const n = ks.filter(k => d.s[k]).length;
  f.innerHTML = `<button class="btn" data-act="sincego">${n ? t(`${n}개 답했어요, 다음`, `${n} answered, next`) : t('잘 모르겠어요, 다음', 'Not sure, next')}</button>`;
}
function scrKeys() { const st = qState(); return st.rows || A.scrRows(Object.assign(clone(S.p), { _asOf: AS_OF })).map(r => r.k); }
const schip = (act, k, o, on) => `<button class="pchip" data-act="${act}" data-k="${k}" data-v="${esc(o.v)}" aria-pressed="${!!on}">${esc(tx(o))}</button>`;
function scrRowHTML(k, e, acts) {
  const R = A.scrRowView(S.p, k), res = e.w ? R.res(e.w) : null;
  return `<section class="srow${e.w ? ' on' : ''}" aria-label="${esc(tx(R.label))}"><div class="srh"><b>${esc(tx(R.label))}</b>${R.hint ? `<small>${esc(tx(R.hint))}</small>` : ''}</div>
  <div class="pchips">${R.opts.map(o => schip(acts[0], k, o, e.w === o.v)).join('')}</div>
  ${res ? `<div class="pchips sub"><span class="srl">${t('결과는요?', 'What was found?')}</span>${res.map(o => schip(acts[1], k, o, e.r === o.v)).join('')}</div>` : ''}</section>`;
}
function rScr(b, f) {
  const d = scrDraft(), keys = scrKeys(), q = currentQ(), trg = scrWhyLine();
  b.innerHTML = `${backBtn()}${stepsHTML(q)}<div class="qleft">${t(`많아야 ${leftScreens()}개 남았어요`, `At most ${leftScreens()} more`)}</div>
  <h2 class="qt">${t('이미 받으신 검사를 알려 주세요', 'Tell us about tests you already had')}</h2>
  <p class="jsub">${t(`지금 필요한 검사 ${keys.length}개만 여쭤봐요. 받으셨으면 빼거나 시기를 맞추고, 결과에 따라 다음 질문이 달라져요.`, `Only the ${keys.length} tests you need now. Ones you had drop off or get retimed, and results change the next questions.`)}</p>
  ${trg ? `<div class="know">${ic('link')}<span>${esc(trg)}</span></div>` : ''}${rdQBanner(q)}
  <div class="srows">${keys.map(k => scrRowHTML(k, d.v[k] || {}, ['scrw', 'scrr'])).join('')}</div>
  ${sinceBlock(d)}
  ${persona() ? `<button class="demo" data-act="scrdemo">${ic('spark', 'sm')}${t('데모: 예시 답 채우기', 'Demo: fill example')}</button>` : ''}`;
  const n = keys.filter(k => d.v[k] && d.v[k].w).length + sinceKeys().filter(k => d.s[k]).length;
  f.innerHTML = `<button class="btn" data-act="scrgo">${n ? t(`${n}개 답했어요, 다음`, `${n} answered, next`) : t('잘 모르겠어요, 다음', 'Not sure, next')}</button>`;
}
// what picked these rows, in the member's terms: age and sex, birth country, family history, a report or plan record
function scrWhyLine() {
  const p = S.p, C = A.COUNTRIES[p.country] || A.COUNTRIES.OTHER, age = p.birthYear ? 2026 - p.birthYear : null, parts = [];
  if (age) parts.push(t(`${age}세 ${p.sex === 'F' ? '여성' : '남성'}`, `${p.sex === 'F' ? 'woman' : 'man'} of ${age}`));
  if (p.country && p.country !== 'US' && p.country !== 'US_ASIAN') parts.push(t(`${C.name.ko} 출생`, `born in ${C.name.en}`));
  const fh = (p.answers.fh || []).filter(x => x !== 'none');
  if (fh.length) parts.push(t('가족력', 'family history'));
  if (p.record) parts.push(t('올리신 결과지', 'your report'));
  else if (p.ansSrc && Object.keys(p.ansSrc).length) parts.push(t('보험 기록', 'plan records'));
  const lastK = parts.length ? parts[parts.length - 1] : '', code = lastK ? lastK.charCodeAt(lastK.length - 1) - 0xAC00 : -1, eul = code >= 0 && code < 11172 && code % 28 ? '을' : '를';
  const sep = ['zh', 'zht', 'ja'].includes(LL()) ? '、' : ', ';
  return parts.length ? t(`${parts.join(', ')}${eul} 보고 고른 검사예요. 결과지나 기록에 이미 있는 검사는 뺐어요.`, `Picked from: ${parts.join(sep)}. Tests already in your records are left out.`) : '';
}
function keepScroll(fn) { const b = $('#pbody'), y = b ? b.scrollTop : 0; fn(); const b2 = $('#pbody'); if (b2) { b2.style.scrollBehavior = 'auto'; b2.scrollTop = y; b2.style.scrollBehavior = ''; } }
function scrAct(act, el) {
  const d = scrDraft(), k = el.dataset.k, v = el.dataset.v;
  if (act === 'scrw') { const e = d.v[k] || {}; d.v[k] = e.w === v ? {} : { w: v }; keepScroll(renderPhone); return true; }
  if (act === 'scrr') { const e = d.v[k] || {}; e.r = e.r === v ? undefined : v; d.v[k] = e; keepScroll(renderPhone); return true; }
  if (act === 'scrdemo') { const P = persona(); if (P) { d.v = A.scrFromAnswers(scrKeys(), P.answers); d.s = Object.assign({}, d.s, A.sinceFromAnswers(sinceKeys(), P.answers)); keepScroll(renderPhone); } return true; }
  if (act === 'scrgo') { scrSubmit(); return true; }
  if (act === 'sincew') { d.s[k] = d.s[k] === v ? undefined : v; keepScroll(renderPhone); return true; }
  if (act === 'sincego') { sinceSubmit(); return true; }
  return false;
}
function scrSubmit() {
  const d = scrDraft(), keys = scrKeys(), q = A.QUESTIONS.find(z => z.id === 'scr');
  snapshot(); const before = evalMe();
  const sk = sinceKeys(), info = sk.length ? sinceInfo() : [];
  q.apply(S.p, Object.assign({ _rows: keys, since: Object.fromEntries(sk.filter(k => d.s[k]).map(k => [k, d.s[k]])) }, d.v));
  const said = keys.filter(k => d.v[k] && d.v[k].w).map(k => { const R = A.scrRowView(S.p, k), e = d.v[k], o = R.opts.find(z => z.v === e.w), rr = e.r && (R.res(e.w) || []).find(z => z.v === e.r); return `${tx(R.label)}: ${tx(o)}${rr ? ' (' + tx(rr) + ')' : ''}`; })
    .concat(sk.filter(k => d.s[k]).map(k => { const r = info.find(x => x.id === k); return `${r ? tx(r.q) : k} ${tx(SINCE_OPTS.find(o => o.v === d.s[k]))}`; }));
  noteChange('scr', t('이미 받은 검사', 'Tests already done'), said.join(', ') || t('모두 모름', 'All unknown'), before);
  S.scrD = null;
  S.screen = currentQ() ? 'q' : 'plan';
  renderPhone(); renderInspector();
}

function sinceSubmit() {
  const d = scrDraft(), ks = sinceKeys(), info = sinceInfo(), q = A.QUESTIONS.find(z => z.id === 'since');
  snapshot(); const before = evalMe();
  q.apply(S.p, Object.assign({ _rows: ks }, Object.fromEntries(ks.filter(k => d.s[k]).map(k => [k, d.s[k]]))));
  const said = ks.filter(k => d.s[k]).map(k => { const r = info.find(x => x.id === k); return `${r ? tx(r.q) : k} ${tx(SINCE_OPTS.find(o => o.v === d.s[k]))}`; });
  noteChange('since', t('결과지 이후', 'Since the report'), said.join(', ') || t('모두 모름', 'All unknown'), before);
  S.scrD = null; S.screen = currentQ() ? 'q' : 'plan';
  renderPhone(); renderInspector();
}

/* ---------- plan-screen checks: the past-test questions moved out of the intake ---------- */
const ASK_LABEL = {
  mammo: { ko: '최근 2년 안에 받으셨어요?', en: 'Had one in the last 2 years?' }, colo: { ko: '이미 받으셨어요?', en: 'Already had one?' },
  egd: { ko: '최근에 받으셨어요?', en: 'Had one recently?' }, cervix: { ko: '이미 받으셨어요?', en: 'Already had one?' },
  hbv: { ko: '이미 결과를 아세요?', en: 'Already know your result?' }, hp: { ko: '이미 검사나 치료를 받으셨어요?', en: 'Already tested or treated?' },
  tb: { ko: '이미 검사하셨어요?', en: 'Already tested?' }, dm: { ko: '최근에 검사하셨어요?', en: 'Tested recently?' },
  ldctAns: { ko: '1년 안에 받으셨어요?', en: 'Had one this year?' }, dxaAns: { ko: '이미 받으셨어요?', en: 'Already had one?' }, hcvAns: { ko: '이미 검사하셨어요?', en: 'Already tested?' }
};
const BASIS = {
  record: { ko: '결과지 근거', en: 'From your report', c: 'b-brand' }, plan: { ko: '보험 기록 근거', en: 'From plan records', c: 'b-indigo' },
  answer: { ko: '답하신 내용', en: 'From your answers', c: 'b-gray' }, estimate: { ko: '출생국과 나이 기준', en: 'Birth country and age', c: 'b-amber' }
};
function basisChip(it) { const b = BASIS[it.basis]; return b ? `<span class="badge ${b.c}">${esc(t(b.ko, b.en))}</span>` : ''; }
function askBtn(it) { const L = ASK_LABEL[it.ask]; return it.ask && L && !S.jr ? `<button class="askq" data-act="askq" data-v="${it.ask}">${ic('check', 'sm')}${esc(t(L.ko, L.en))}</button>` : (it.ask && L ? `<button class="askq" data-act="askq" data-v="${it.ask}">${ic('check', 'sm')}${esc(t(L.ko, L.en))}</button>` : ''); }
function openAsk(qid) {
  const q = A.QUESTIONS.find(z => z.id === qid); if (!q || q.done(S.p)) return;
  if (SCR_KEY_OF[qid]) { S.askD = { k: SCR_KEY_OF[qid], qid, w: null, r: null }; return askSheet(); }
  const r = resolveQL(q);
  inPhone(() => {
    closeShare();
    const w = document.createElement('div'); w.className = 'ssw on';
    w.innerHTML = `<div class="ss-back" data-act="sclose"></div><div class="ss" role="dialog" aria-modal="true" aria-labelledby="ask-h"><div class="ss-grab"></div><h3 id="ask-h">${esc(r.text)}</h3><p class="fine">${t('답하시면 그 검사를 빼거나 시기를 맞춰 드려요.', 'Your answer removes the test or fixes its timing.')}</p>
    <div class="opts">${r.options.map(o => `<button class="opt" data-act="askans" data-q="${qid}" data-v="${esc(JSON.stringify(o.v))}"><span class="rd"></span>${esc(o.label)}</button>`).join('')}</div></div>`;
    $('.screen').appendChild(w);
  });
}
function askSheet() {
  const D = S.askD, R = A.scrRowView(S.p, D.k);
  inPhone(() => {
    closeShare();
    const w = document.createElement('div'); w.className = 'ssw on';
    w.innerHTML = `<div class="ss-back" data-act="sclose"></div><div class="ss" role="dialog" aria-modal="true" aria-labelledby="ask-h"><div class="ss-grab"></div><h3 id="ask-h">${esc(tx(R.label))}</h3><p class="fine">${t('답하시면 그 검사를 빼거나 시기를 맞춰 드려요. 결과에 따라 이어지는 질문이 있을 수 있어요.', 'Your answer removes the test or fixes its timing; a result can open one more question.')}</p>
    ${scrRowHTML(D.k, { w: D.w, r: D.r }, ['askw', 'askr'])}</div>`;
    $('.screen').appendChild(w);
  });
}
function askPick(act, el) {
  const D = S.askD; if (!D) return;
  if (act === 'askw') { D.w = el.dataset.v; D.r = null; if (A.scrRowView(S.p, D.k).res(D.w)) return askSheet(); }
  else D.r = el.dataset.v;
  snapshot(); const before = evalMe(), R = A.scrRowView(S.p, D.k), o = R.opts.find(z => z.v === D.w), rr = D.r && (R.res(D.w) || []).find(z => z.v === D.r);
  A.scrApplyOne(S.p, D.k, D.w, D.r || undefined); closeShare();
  noteChange(D.qid, tx(R.label), `${tx(o)}${rr ? ' (' + tx(rr) + ')' : ''}`, before);
  S.askD = null;
  const nx = A.nextQuestionVOI(clone(S.p), AS_OF, {});
  S.screen = 'plan'; renderPhone(); renderInspector();
  if (nx.q && nx.phase === 'follow' && ASK_FOLLOW.has(nx.q.id)) openAsk(nx.q.id);
  else inPhone(() => ptoast(t('안내를 고쳤어요', 'Plan updated')));
}
function askAnswer(qid, v) {
  const q = A.QUESTIONS.find(z => z.id === qid); if (!q) return;
  snapshot(); const before = evalMe();
  q.apply(S.p, v); closeShare();
  noteChange(qid, A.resolveQ(q, S.p, S.lang).text, labelOf(q, v), before);
  // a follow-up that only exists now (for example the polyp question after a recent colonoscopy) is asked the same way
  const nx = A.nextQuestionVOI(clone(S.p), AS_OF, {});
  S.screen = 'plan'; renderPhone(); renderInspector();
  if (nx.q && nx.phase === 'follow' && ASK_FOLLOW.has(nx.q.id)) openAsk(nx.q.id);
  else inPhone(() => ptoast(t('안내를 고쳤어요', 'Plan updated')));
}
const ASK_FOLLOW = new Set(['egdFinding', 'coloPolyp', 'hbvCare', 'hbvInterval']);

// one line on top of the plan: what it was built from, and that unanswered past tests are confirmed below
function planMadeHTML() {
  const nQ = S.log.filter(e => !e.upload).length, src = [];
  if (S.p.record) src.push(t('결과지', 'your report'));
  if (S.p.ansSrc && Object.keys(S.p.ansSrc).length) src.push(t('보험 기록', 'plan records'));
  const r = evalMe(), nAsk = r.items.filter(i => i.ask && ['now', 'next', 'routine'].includes(i.tier)).length;
  const ro = src.length ? (src[src.length - 1] === t('결과지', 'your report') ? '로' : '으로') : '으로';
  return `<div class="pmade">${ic('spark', 'sm')}<span>${t(`답 ${nQ}번${src.length ? '과 ' + src.join(', ') : ''}${ro} 만든 안내예요.`, `Built from ${nQ} answer${nQ === 1 ? '' : 's'}${src.length ? ' and ' + src.join(', ') : ''}.`)}${nAsk ? t(` 이미 받으신 검사가 있으면 "이미 받으셨어요?"를 눌러 주세요. 그 검사는 빠져요.`, ` If you already had a test, tap "Already had one?" and it drops off.`) : ''}</span></div>`;
}

// a line above a question saying why it is asked now: the earlier answer or record that brought it up,
// or for an extra question, which plan items the answer can change
function trigHTML(q) {
  if (S.cv || !q) return '';
  if (rdQBanner(q)) return '';
  const tr = A.triggerOf(q.id, S.p);
  if (tr) return `<div class="trg">${ic('link', 'sm')}<span>${esc(tx(tr))}</span></div>`;
  const st = qState();
  if (st.phase === 'voi' && st.touched && st.touched.length) {
    const names = [...new Set(st.touched.map(id => A.itemTitle(id)).filter(Boolean).map(tx))].slice(0, 2);
    if (names.length) return `<div class="trg">${ic('spark', 'sm')}<span>${esc(t(`답에 따라 바뀌는 안내: ${names.join(', ')}`, `Your answer can change: ${names.join(', ')}`))}</span></div>`;
  }
  return '';
}
