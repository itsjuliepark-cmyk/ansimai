/* ============================================================ events and routing */
function renderChrome() {
  document.documentElement.lang = S.lang;
  document.title = t('안심 AI 데모', 'Ansim AI demo');
  $('#tab-care').textContent = t('안심 케어', 'Ansim Care'); $('#tab-bridge').textContent = t('안심 브릿지', 'Ansim Bridge');
  $('#tab-member').textContent = t('회원 앱', 'Member app');
  $('#tab-console').textContent = t('보험사 콘솔', 'Plan console');
  $('#seg-care').hidden = S.prod === 'bridge';
  $('#b-sub').textContent = t('데모', 'Demo');
  const br = S.prod === 'bridge';
  $('#b-word').innerHTML = `${WM(20)}<b>${br ? t('브릿지', 'Bridge') : t('케어', 'Care')}</b>`;
  $('.brand').setAttribute('aria-label', br ? t('안심 AI, 안심 브릿지', 'Ansim AI, Ansim Bridge') : t('안심 AI, 안심 케어', 'Ansim AI, Ansim Care'));
  $('#note').innerHTML = `${ic('info', 'sm')}${t('가상 인물과 합성 데이터예요. 의료 조언이 아니에요.', 'Fictional people and synthetic data. Not medical advice.')}`;
  $$('[data-act=lang]').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === S.lang));
  $('#tab-member').setAttribute('aria-pressed', S.view === 'member'); $('#tab-console').setAttribute('aria-pressed', S.view === 'console');
  $('#tab-care').setAttribute('aria-pressed', !br); $('#tab-bridge').setAttribute('aria-pressed', br);
  document.title = br ? t('안심 AI 데모: 안심 브릿지', 'Ansim AI demo: Ansim Bridge') : t('안심 AI 데모: 안심 케어', 'Ansim AI demo: Ansim Care');
}
document.addEventListener('click', e => {
  const el = e.target.closest('[data-act]'); if (!el || el.disabled) return;
  const act = el.dataset.act, v = el.dataset.v;
  if (act.startsWith('cv') && cvAct(act, v)) return;
  if (S.jr && jrAct(act, v, el)) return;
  if (/^p(set|yr|hw|demo|submit)$/.test(act) && profAct(act, el)) return;
  if (/^(scr(w|r|demo|go)|since(w|go))$/.test(act) && scrAct(act, el)) return;
  if (act === 'askw' || act === 'askr') { askPick(act, el); return; }
  if (act === 'askq') { openAsk(v); return; }
  if (act === 'askans') { askAnswer(el.dataset.q, JSON.parse(v)); return; }
  if (careAct(act, v)) return;
  const M = {
    view: () => { location.hash = v; },
    lang: () => { S.lang = v; renderChrome(); renderMember(); if (S.view === 'console') renderConsole(); },
    persona: () => { S.carePer = v; resetMember(v); },
    coopen: () => { S.screen = 'welcome'; renderPhone(); renderInspector(); },
    cocall: () => { S.cv = cvNew('care'); S.screen = 'call'; S.itab = 'call'; renderPhone(); renderInspector(); },
    planlink: () => { S.planLink = !S.planLink; resetMember(S.persona); },
    start: () => { snapshot(); S.screen = 'q'; renderPhone(); renderInspector(); },
    startup: () => startWith(v),
    qmore: () => { snapshot(); S.qMore = true; S.screen = currentQ() ? 'q' : 'plan'; renderPhone(); renderInspector(); },
    editbasics: () => editBasics(),
    multi2: () => { S.multi2 = S.multi2 || []; S.multi2 = S.multi2.includes(v) ? S.multi2.filter(x => x !== v) : S.multi2.concat(v); renderPhone(); },
    combo: () => comboAnswer(S.multi.filter(x => x !== 'none'), (S.multi2 || []).slice()),
    comboex: () => { const qs = currentQ(), qh = A.QUESTIONS.find(z => z.id === 'hx'), es = qs ? exampleAnswer(qs) : undefined, eh = exampleAnswer(qh); S.multi = (es || []).filter(x => x !== 'none'); S.multi2 = (eh || []).slice(); renderPhone(); setTimeout(() => comboAnswer(S.multi.slice(), S.multi2.slice()), 320); },
    back: () => goBack(),
    ans: () => { const q = currentQ(); if (q) answer(q, JSON.parse(v)); },
    multi: () => { if (v === 'none') S.multi = ['none']; else { S.multi = S.multi.filter(x => x !== 'none'); S.multi = S.multi.includes(v) ? S.multi.filter(x => x !== v) : S.multi.concat(v); } renderPhone(); },
    yr: () => { const i = $('#yr'); i.value = (+i.value || 0) + (+v); },
    submit: () => { const q = currentQ(); if (!q) return; if (q.type === 'multi') answer(q, S.multi.slice()); else if (q.type === 'year') { const y = +$('#yr').value; if (y >= q.min && y <= q.max) answer(q, y); else $('#yr').focus(); } else if (q.type === 'hw') answer(q, { height: +$('#hw-h').value, weight: +$('#hw-w').value }); },
    example: () => { const q = currentQ(), ex = exampleAnswer(q); if (ex === undefined) return; if (q.type === 'multi') { S.multi = ex.slice(); renderPhone(); setTimeout(() => answer(q, ex), 320); } else answer(q, ex); },
    read: () => rdRun('sample'),
    rdsample: () => rdRun('sample'),
    rddemo: () => rdDemo(v),
    rdgo: () => rdRun('file'),
    rdstop: () => rdStop(),
    rdteam: () => { const R = rdState(); R.team = true; renderPhone(); },
    revok: () => { S.screen = currentQ() ? 'q' : 'plan'; renderPhone(); renderInspector(); },
    letter: () => { S.screen = 'letter'; renderPhone(); },
    book: () => { S.screen = S.prod === 'bridge' ? (S.care ? 'care' : 'jdoc') : 'book'; renderPhone(); renderInspector(); },
    toplan: () => { S.screen = 'plan'; renderPhone(); },
    restart: () => resetMember(S.persona),
    copy: () => { const txt = letterText(); const done = () => { el.textContent = t('복사했어요', 'Copied'); }; try { navigator.clipboard.writeText(txt).then(done, done); } catch (err) { done(); } },
    pdf: () => savePDF(),
    share: () => openShare(),
    sclose: () => closeShare(),
    smsgr: () => shareVia('msgr'),
    ssms: () => shareVia('sms'),
    smail: () => shareVia('mail'),
    slink: () => shareVia('link'),
    sfax: () => shareVia('fax'),
    plang: () => { S.plang = S.plang === 'viewer' ? 'member' : 'viewer'; renderPhone(); },
    bk: () => { S.book[v] = !S.book[v]; const sc = $('#pbody').scrollTop; renderPhone(); $('#pbody').scrollTop = sc; },
    booksend: () => { S.booked = true; renderPhone(); },
    bkwhere: () => { const [id, w] = v.split('|'); S.where[id] = w; S.book[id] = true; const sc = $('#pbody').scrollTop; renderPhone(); $('#pbody').scrollTop = sc; },
    bkloc: () => { if (S.jr) { S.jr.loc = S.jr.loc === 'kr' ? 'us' : 'kr'; S.bookInit = false; renderPhone(); renderInspector(); } },
    bkurg: () => inPhone(() => ptoast(v === 'near' ? t('가까운 병원 세 곳을 카카오톡으로 보내 드렸어요.', 'We sent three nearby clinics on KakaoTalk.') : v === 'kr' ? t('검진 병원에 진료를 요청했어요. 시간이 잡히면 바로 알려 드릴게요.', 'We asked the checkup hospital for a visit and will confirm the time.') : t('이번 주 주치의 진료를 요청했어요. 시간이 잡히면 알려 드릴게요.', 'We requested a visit this week and will confirm the time.'))),
    itab: () => { S.itab = v; renderInspector(); },
    csec: () => { S.csec = v; if (v !== 'member') S.mtab = 'plan'; renderConsole(); window.scrollTo(0, 0); },
    open: () => { S.sel = +v; S.csec = 'member'; S.mtab = 'plan'; renderConsole(); window.scrollTo(0, 0); },
    pg: () => { S.page += +v; renderConsole(); },
    mtab: () => { S.mtab = v; renderConsole(); },
    wireset: () => { S.wi = null; renderConsole(); },
    preset: () => { S.params = {}; recalibrate(); },
    pdwho: () => { S.pd.who = v; if (!PER.find(p => p.id === v).rawRecord) S.pd.on = Object.assign({}, S.pd.on, { report: 0 }); renderConsole(); },
    pdon: () => { S.pd.on = Object.assign({}, S.pd.on, { [v]: S.pd.on[v] ? 0 : 1 }); renderConsole(); },
    pdstep: () => { const on = Object.assign({}, PD_STEPS[+v][2]); if (!PER.find(p => p.id === S.pd.who).rawRecord) on.report = 0; S.pd.on = on; renderConsole(); },
    pdfile: () => { S.pd.file = v; S.pd.rawOpen = true; renderConsole(); },
    pdraw: () => { S.pd.rawOpen = !el.parentElement.open; },
    lfrac: () => { S.learnFrac = +v; S.learn = null; renderConsole(); },
    rtab: () => { S.rtab = v; renderConsole(); }
  };
  if (M[act]) M[act]();
});
document.addEventListener('change', e => {
  const id = e.target.id;
  if (id === 'rdfile' || id === 'rdcam') { rdPick(e.target.files); return; }
  if (e.target.dataset && e.target.dataset.rdi != null) { rdEdit(+e.target.dataset.rdi, e.target.value); return; }
  if (id === 'f-c' || id === 'f-g' || id === 'f-t') { S.filt[{ 'f-c': 'c', 'f-g': 'g', 'f-t': 't' }[id]] = e.target.value; S.page = 0; renderConsole(); }
  if (id === 'f-s') { S.sort = e.target.value; S.page = 0; renderConsole(); }
  if (id === 'cmp-sel') { S.cmp = e.target.value; S.wi = null; renderConsole(); }
  if (id === 'wi-c') { S.wi = Object.assign({}, S.wi, { country: e.target.value }); $('#cmp-cols').innerHTML = compareCols(); }
  if (e.target.dataset && e.target.dataset.k) { S.params[e.target.dataset.k] = +e.target.value; recalibrate(); }
});
document.addEventListener('input', e => {
  if (e.target.id === 'f-q') { S.filt.q = e.target.value; S.page = 0; const pos = e.target.selectionStart; renderConsole(); const i = $('#f-q'); i.focus(); i.setSelectionRange(pos, pos); }
  if (e.target.id === 'wi-y') { $('#wi-yv').textContent = e.target.value; S.wi = Object.assign({}, S.wi, { birthYear: +e.target.value }); $('#cmp-cols').innerHTML = compareCols(); }
  if (e.target.dataset && e.target.dataset.k) { const b = e.target.parentElement.querySelector('b'); if (b) b.textContent = e.target.dataset.pct === '1' ? Math.round(e.target.value * 100) + '%' : e.target.value; }
});
document.addEventListener('keydown', e => {
  if (e.key === 'Enter' && e.target.matches && e.target.matches('tr.click')) e.target.click();
  if (e.key === 'Enter' && e.target.id === 'yr') { const b = $('[data-act=submit]'); if (b) b.click(); }
  if (e.key === 'Enter' && e.target.dataset && e.target.dataset.pk) { const b = $('[data-act=psubmit]'); if (b) b.click(); }
});
function route() {
  const h = (location.hash || '#member').slice(1), prod = h === 'bridge' ? 'bridge' : 'care';
  S.view = h === 'console' ? 'console' : 'member';
  if (prod !== S.prod) { S.prod = prod; resetMember(prod === 'bridge' ? 'kim' : (S.carePer || 'kim')); }
  $('#member').hidden = S.view !== 'member'; $('#console').hidden = S.view !== 'console';
  renderChrome();
  if (S.view === 'console') renderConsole();
  window.scrollTo(0, 0);
}
window.addEventListener('hashchange', route);
S.prod = (location.hash || '').slice(1) === 'bridge' ? 'bridge' : 'care';
resetMember('kim');
route();
window.__ansim = { S, renderInspector, rdNormalize, cvAnswer, cvParse: { cvDOB, cvMD, cvName, cvYN, cvQParse, cvNorm }, renderPhone, renderMember, currentQ, answer, MLANG, letterText, letterPDF, openShare };
document.addEventListener('keydown', e => { if (e.key === 'Escape' && $('.screen .ssw')) closeShare(); });
