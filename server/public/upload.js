/* Member page (opened from the center QR, a personal link, or a link in a text message).
   Center QR: intro, then name, phone, expected result date and consent on one screen; the member gets a personal link
   and a text on the day results should be out. With results in hand: birth year and sex, then photos or PDF.
   Photos are cropped to the paper, evened out and cut into strips in the browser by the demo's own rdIntake
   (reader_core.js), so the server receives the same page images the demo reader sends to the model.
   After review: the report organized in Korean, the English note to show the US physician, questions to ask; four
   weeks later a short survey. Anything that fails offers "안심팀에 맡기기" so no one is stuck.
   Links: the token lives in the URL fragment (never in a server log). A personal link is kept on this phone
   (localStorage) until it expires or the member removes it; the center QR is kept for this tab only, so a reload
   does not lose the form. A link is forgotten only when the server says it is invalid, never on a passing error.
   The 2-hour member session renews itself from the link. Wording is 해요체. */
'use strict';
(function () {
  const $ = id => document.getElementById(id);
  const SECTIONS = ['s-load', 's-bad', 's-intro', 's-consent', 's-done', 's-profile', 's-upload', 's-helped', 's-status', 's-survey', 's-link'];
  const show = (id, keepScroll) => { SECTIONS.forEach(s => $(s).classList.toggle('hidden', s !== id)); $('f-act').classList.toggle('hidden', !SESSION); if (!keepScroll) window.scrollTo(0, 0); paintNew(); };
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const ERR = {
    image_type: '사진 형식을 읽을 수 없어요. JPG나 PNG 사진, 또는 PDF로 올려 주세요.', format: '사진 형식을 읽을 수 없어요. 다른 사진으로 올려 주세요.',
    empty: '읽을 수 있는 쪽이 없어요. 결과지가 잘 보이게 다시 찍어 주세요.', too_large: '파일이 너무 커요. 몇 장씩 나눠 올려 주세요.',
    profile_invalid: '출생 연도와 성별을 확인해 주세요.', profile_required: '출생 연도와 성별을 먼저 알려 주세요.', consent_required: '필수 항목에 모두 동의해 주세요.',
    identity_required: '이름을 입력해 주세요.', phone_invalid: '휴대폰 번호를 확인해 주세요. 미국 번호 10자리나 010으로 시작하는 한국 번호를 넣어 주세요.',
    date: '날짜를 확인해 주세요. 오늘부터 120일 안의 날짜만 고를 수 있어요.', pilot_ended: '파일럿이 끝나서 더 이상 받을 수 없어요. 그동안 고마웠어요.',
    rate_limited: '잠시 후 다시 해 주세요.', network: '인터넷 연결이 끊겼어요. 연결을 확인하고 다시 해 주세요.', token_expired: '링크가 만료되었어요. 휴대폰 번호로 새 링크를 받으실 수 있어요.',
    session: '시간이 지나 다시 들어와야 해요. 문자로 받으신 링크를 다시 눌러 주세요.', survey_not_due: '이미 답해 주셨어요. 고마워요.', survey_answer: '첫 질문에 답해 주세요.',
    too_many_uploads: '올리다 만 결과지가 많아요. 잠시 뒤에 다시 해 주시거나 안심팀에 맡겨 주세요.',
    password: '비밀번호가 걸린 PDF예요. 검진센터 앱이나 홈페이지에서 비밀번호 없이 다시 저장하시거나, 결과지를 사진으로 찍어 올려 주세요.'
  };
  const msg = e => ERR[e && (e.name === 'PasswordException' ? 'password' : (e.code || e.error))] || '문제가 생겼어요. 잠시 후 다시 해 주세요.';
  const KEY = 'ansim.link', CQ = 'ansim.cq';
  const DEAD = ['token_format', 'token_signature', 'token_type', 'token_expired'];

  /* ---------- links ---------- */
  const claims = t => { try { return JSON.parse(atob(String(t).split('.')[0].replace(/-/g, '+').replace(/_/g, '/'))); } catch (e) { return {}; } };
  const live = t => !!t && (claims(t).exp || 0) * 1000 > Date.now();
  const keep = t => { try { if (claims(t).typ === 'qr' && live(t)) localStorage.setItem(KEY, t); } catch (e) { } };
  function forget() { try { localStorage.removeItem(KEY); } catch (e) { } }
  const m = /[#&]t=([^&]+)/.exec(location.hash || '');
  const frag = m ? decodeURIComponent(m[1]) : null;
  if (m) history.replaceState(null, '', location.pathname);
  // a new link opened while this page is already open only changes the fragment: start again with it
  window.addEventListener('hashchange', () => { if (/[#&]t=/.test(location.hash)) location.reload(); });
  let STORED = null, CENTER = null;
  try { const t = localStorage.getItem(KEY); if (live(t)) STORED = t; else if (t) localStorage.removeItem(KEY); } catch (e) { }
  try { const c = sessionStorage.getItem(CQ); if (live(c)) CENTER = c; } catch (e) { }
  if (frag && claims(frag).typ === 'cq') { CENTER = frag; try { sessionStorage.setItem(CQ, frag); } catch (e) { } }
  if (frag && claims(frag).typ === 'qr' && live(frag)) { STORED = frag; keep(frag); }
  // a personal link wins; the center QR on a phone that is already registered opens the member's own page
  // (registering someone else is the button "가족 등 다른 분 등록하기")
  let QR = (frag && claims(frag).typ === 'qr') ? frag : STORED || CENTER, SESSION = null, START = null, NOW = false;
  window.ANSIM_SESSION = () => SESSION;   // for the print page this page opens (same origin only)

  async function api(method, path, o) {
    o = o || {};
    const h = {};
    if (o.qr) h['X-Ansim-Token'] = QR;
    if (o.session) h.Authorization = 'Bearer ' + SESSION;
    let body;
    if (o.blob) { body = o.blob; h['Content-Type'] = o.blob.type || 'application/octet-stream'; } else if (o.json) { body = JSON.stringify(o.json); h['Content-Type'] = 'application/json'; }
    let r;
    try { r = await fetch(path, { method, headers: h, body, cache: 'no-store' }); } catch (e) { throw { code: 'network' }; }
    // the member session lasts 2 hours; the link it came from lasts 30 days: renew once and try again
    if (r.status === 401 && o.session && !o.renewed && QR && claims(QR).typ === 'qr') {
      try { const st = await api('GET', '/api/m/start', { qr: true }); if (st.session) { SESSION = st.session; START = Object.assign(START || {}, st); return api(method, path, Object.assign({}, o, { renewed: true })); } } catch (e) { /* fall through */ }
    }
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign({ status: r.status }, data, { code: o.session && r.status === 401 ? 'session' : data.error });
    return data;
  }
  const fail = (el, e) => { $(el).textContent = msg(e); $(el).classList.remove('hidden'); };
  // dates on this phone's calendar, not UTC (an evening in the US is already "tomorrow" in UTC)
  const ymd = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const addDays = n => { const d = new Date(); d.setDate(d.getDate() + n); return ymd(d); };
  const dateKo = iso => { const [y, mo, d] = String(iso).slice(0, 10).split('-').map(Number); return `${mo}월 ${d}일`; };

  /* ---------- start ---------- */
  async function start() {
    show('s-load');
    if (!QR) { bad('링크가 필요해요', '검진센터 안내문의 QR을 찍으시거나, 등록하셨다면 휴대폰 번호로 새 링크를 받으세요.'); return; }
    try { START = await api('GET', '/api/m/start', { qr: true }); }
    catch (e) {
      const dead = DEAD.includes(e.code) || e.status === 410;
      if (dead) {
        // only the link that failed is dropped; a good stored link is tried next
        if (QR === STORED) { forget(); STORED = null; }
        if (QR === CENTER) { CENTER = null; try { sessionStorage.removeItem(CQ); } catch (x) { } }
        const next = [STORED, CENTER].find(t => t && t !== QR);
        if (next) { QR = next; return start(); }
        if (e.status === 410) return bad('이 링크는 더 이상 쓸 수 없어요', '동의를 철회하셨거나 파일럿 기간이 끝났어요.');
        if (e.code === 'token_expired') return bad('링크가 만료되었어요', ERR.token_expired);
        return bad('링크를 열 수 없어요', '링크가 잘못되었어요. 문자로 받으신 링크를 다시 눌러 주세요.');
      }
      return bad('잠시 연결이 안 돼요', e.code === 'network' ? ERR.network : '잠시 후 다시 해 주세요.', true);
    }
    if (START.contact) $('f-contact').innerHTML = ` | 문의 <a href="mailto:${esc(START.contact)}">${esc(START.contact)}</a>`;
    if (START.pilotOver && !START.consented) return bad('파일럿이 끝났어요', ERR.pilot_ended);
    if (START.center) return intro();
    if (!START.consented) return consentScreen();
    SESSION = START.session;
    route();
  }
  function bad(title, text, retry) { $('bad-title').textContent = title; $('bad-msg').textContent = text; $('bad-retry').classList.toggle('hidden', !retry); show('s-bad'); }
  $('bad-retry').onclick = () => start();
  function route() {
    const p = START.profile || {}, reports = START.reports || [];
    if (reports.length || START.survey) return statusScreen();
    if (!NOW && p.resultDue && p.resultDue > ymd(new Date())) return doneScreen();
    if (!p.birthYear || !p.sex) return profileScreen();
    uploadScreen();
  }
  // someone else on this phone (a spouse who had a checkup too): the center QR again
  function paintNew() { const on = !!(CENTER && QR !== CENTER && SESSION); document.querySelectorAll('.x-new').forEach(b => b.classList.toggle('hidden', !on)); }
  document.querySelectorAll('.x-new').forEach(b => b.onclick = () => { QR = CENTER; SESSION = null; START = null; NOW = false; start(); });

  /* ---------- intro (center QR) ---------- */
  function intro() {
    $('i-go').onclick = () => { NOW = false; consentScreen(); };
    $('i-now').onclick = () => { NOW = true; consentScreen(); };
    $('i-lost').onclick = linkScreen;
    show('s-intro');
  }

  /* ---------- registration and consent ---------- */
  let DUE = null, DUE_PICK = null;
  function consentScreen() {
    const c = START.consent;
    $('c-head').textContent = NOW ? '올리기 전에 등록과 동의만 받을게요' : START.center ? '결과가 나오면 알려 드릴게요' : '동의를 받을게요';
    $('c-who').classList.toggle('hidden', !START.center);
    $('c-when').classList.toggle('hidden', NOW || !START.center);
    $('c-title').textContent = c.title; $('c-intro').textContent = c.intro; $('c-withdraw').textContent = c.withdraw;
    $('c-items').innerHTML = c.items.map(it => `<div class="card citem"><label class="ck"><input type="checkbox" data-id="${esc(it.id)}" data-req="${it.required ? 1 : 0}"><span><b>${esc(it.title)}</b></span></label>
      <details><summary>자세히 보기</summary><table class="kv">${it.rows.map(r => `<tr><th>${esc(r[0])}</th><td>${esc(r[1])}</td></tr>`).join('')}</table></details></div>`).join('');
    const boxes = [...document.querySelectorAll('#c-items input')];
    const needDate = () => START.center && !NOW && DUE_PICK === 'pick' && !DUE;
    const sync = () => { $('c-go').disabled = !boxes.filter(b => b.dataset.req === '1').every(b => b.checked) || needDate(); $('c-all').checked = boxes.every(b => b.checked); };
    boxes.forEach(b => b.addEventListener('change', sync));
    $('c-all').checked = false; $('c-all').onchange = () => { boxes.forEach(b => { b.checked = $('c-all').checked; }); sync(); };
    // the day results should be out: a text that morning with the upload link
    DUE = null; DUE_PICK = null;
    const chips = [...document.querySelectorAll('#c-due button')];
    const pick = v => {
      DUE_PICK = v;
      chips.forEach(b => { b.classList.toggle('on', b.dataset.d === v); b.setAttribute('aria-pressed', b.dataset.d === v ? 'true' : 'false'); });
      $('c-date').classList.toggle('hidden', v !== 'pick');
      DUE = v === 'pick' ? ($('c-date').value || null) : v === 'unk' ? addDays(14) : addDays(+v);
      $('c-due-msg').textContent = v === 'unk' ? '2주 뒤에 한 번 여쭤볼게요. 그 전에 받으시면 언제든 올려 주세요.' : DUE ? `${dateKo(DUE)} 아침에 결과지 올리기 링크를 문자로 보내 드려요.` : '날짜를 골라 주세요.';
      sync();
    };
    chips.forEach(b => b.onclick = () => pick(b.dataset.d));
    $('c-date').min = addDays(0); $('c-date').max = addDays(120);
    $('c-date').onchange = () => pick('pick');
    if (START.center && !NOW) pick('14');
    $('c-go').textContent = NOW ? '동의하고 결과지 올리기' : START.center ? '동의하고 알림 받기' : '동의하고 계속하기';
    $('c-go').onclick = async () => {
      $('c-go').disabled = true; $('c-err').classList.add('hidden');
      const answers = Object.fromEntries(boxes.map(b => [b.dataset.id, b.checked]));
      const body = { answers, resultDue: !NOW && START.center ? DUE : null };
      if (START.center) body.identity = { name: $('c-name').value, nameEn: $('c-name-en').value, phone: $('c-phone').value };
      try {
        const r = await api('POST', '/api/m/consent', { qr: true, json: body });
        SESSION = r.session;
        // center QR: from now on this page works with the member's own link
        if (r.personal) { QR = r.personal; STORED = r.personal; keep(QR); }
        START = await api('GET', '/api/m/start', { qr: true });
        SESSION = START.session || SESSION;
        route();
      }
      catch (e) { fail('c-err', e); sync(); }
    };
    sync();
    show('s-consent');
  }
  function doneScreen() {
    const due = (START.profile || {}).resultDue;
    $('d-when').innerHTML = due ? `<b>${esc(dateKo(due))} 아침에 결과지 올리기 링크를 문자로 보내 드릴게요.</b>` : '<b>결과가 나오면 이 화면에서 올려 주세요.</b>';
    $('d-now').onclick = () => { NOW = true; route(); };
    show('s-done');
  }

  /* ---------- profile ---------- */
  function profileScreen() {
    const p = START.profile || {}; let sex = p.sex || null;
    if (p.birthYear) $('p-by').value = p.birthYear;
    const seg = [...document.querySelectorAll('#p-sex button')];
    const paint = () => seg.forEach(b => { b.classList.toggle('on', b.dataset.v === sex); b.setAttribute('aria-pressed', b.dataset.v === sex ? 'true' : 'false'); });
    seg.forEach(b => b.onclick = () => { sex = b.dataset.v; paint(); }); paint();
    $('p-go').onclick = async () => {
      $('p-err').classList.add('hidden');
      const body = { birthYear: +$('p-by').value, sex };
      try { await api('POST', '/api/m/profile', { session: true, json: body }); START.profile = Object.assign({}, START.profile, body); NOW = true; route(); }
      catch (e) { fail('p-err', e); }
    };
    show('s-profile');
  }

  /* ---------- upload ---------- */
  let FILES = [], BUSY = false;
  function uploadScreen() { $('u-back').classList.toggle('hidden', !(START.reports || []).length); show('s-upload'); }
  $('u-back').onclick = () => statusScreen();
  function paintFiles() {
    $('u-thumbs').innerHTML = FILES.map((f, i) => /pdf/i.test(f.type) || /\.pdf$/i.test(f.name) ? `<div class="pdf">PDF ${i + 1}</div>` : `<div style="background-image:url('${URL.createObjectURL(f)}')">${i + 1}</div>`).join('');
    $('u-count').textContent = FILES.length ? `${FILES.length}개 골랐어요. 결과지의 모든 장을 골랐는지 확인해 주세요.` : '';
    $('u-go').disabled = BUSY || !FILES.length; $('u-clear').classList.toggle('hidden', !FILES.length || BUSY);
    ['u-cam', 'u-pick'].forEach(id => { $(id).disabled = BUSY; });
  }
  const add = list => { if (BUSY) return; FILES = FILES.concat([...list]).slice(0, 30); $('u-fail').classList.add('hidden'); paintFiles(); };
  $('u-cam').onclick = () => $('f-cam').click(); $('u-pick').onclick = () => $('f-pick').click();
  $('f-cam').onchange = e => { add(e.target.files); e.target.value = ''; };
  $('f-pick').onchange = e => { add(e.target.files); e.target.value = ''; };
  $('u-clear').onclick = () => { FILES = []; paintFiles(); $('u-fail').classList.add('hidden'); };
  const step = (t, frac) => { $('u-step').textContent = t; $('u-bar').style.width = Math.round(frac * 100) + '%'; };
  async function upload() {
    if (BUSY) return;
    BUSY = true; paintFiles(); $('u-fail').classList.add('hidden'); $('u-prog').classList.remove('hidden');
    try {
      step('결과지를 정리하고 있어요...', 0.05);
      // eslint-disable-next-line no-undef
      const intake = await rdIntake(FILES, (kind, i, n) => step(kind === 'pdf' ? `PDF를 펼치고 있어요 (${i || 0}/${n || '?'})` : `사진을 정리하고 있어요 (${i || 0}/${n || '?'})`, 0.05 + 0.25 * ((i || 0) / (n || 1))), 6);
      const up = await api('POST', '/api/m/uploads', { session: true });
      const all = intake.pages.flatMap(pg => pg.blobs.map((b, j) => ({ n: pg.n, s: j + 1, b })));
      for (let k = 0; k < all.length; k++) {
        step(`올리고 있어요 (${k + 1}/${all.length})`, 0.3 + 0.65 * (k / all.length));
        await api('PUT', `/api/m/uploads/${up.id}/pages/${all[k].n}/${all[k].s}`, { session: true, blob: all[k].b });
      }
      const text = Object.fromEntries(intake.pages.filter(pg => pg.text).map(pg => [pg.n, pg.text]));
      await api('POST', `/api/m/uploads/${up.id}/submit`, { session: true, json: { text } });
      step('다 올렸어요', 1);
      FILES = [];
      START.reports = [{ status: 'reading' }];
      BUSY = false; paintFiles();
      statusScreen();
    } catch (e) { BUSY = false; paintFiles(); $('u-err').textContent = msg(e); $('u-fail').classList.remove('hidden'); }
    finally { $('u-prog').classList.add('hidden'); }
  }
  $('u-go').onclick = upload; $('u-retry').onclick = upload;
  const askHelp = reason => async () => {
    try { await api('POST', '/api/m/help', { session: true, json: { reason } }); show('s-helped'); }
    catch (e) { alert(msg(e)); }
  };
  $('u-help').onclick = askHelp('upload_failed');
  $('h-back').onclick = () => route();

  /* ---------- status and results ---------- */
  const LABEL = {
    reading: ['AI가 결과지를 읽고 있어요', '', '몇 분이면 끝나요. 그다음 담당자가 원본과 대조해요.'],
    review: ['담당자가 원본과 대조하고 있어요', 'o', '한 줄씩 원본과 맞춰 본 뒤 보내 드려요. 보통 영업일 2일 안에 끝나고, 끝나면 문자로 알려 드려요.'],
    released: ['정리가 끝났어요', '', ''],
    rejected: ['결과지를 다시 올려 주세요', 'bad', '결과지가 잘 보이지 않았거나 검진 결과지가 아니었어요. 모든 장이 선명하게 나오게 다시 올려 주세요.'],
    failed: ['읽는 데 문제가 생겼어요', 'bad', '담당자가 확인하고 있어요. 기다리지 않으시려면 안심팀에 맡겨 주세요.']
  };
  let timer = null, SIG = '';
  const flagCls = f => f === '높음' || f === '양성' || f === '이상' ? 'o' : f === '낮음' ? 'b' : '';
  function summaryHtml(r) {
    const s = r.summary;
    const flagged = s.flagged.length ? s.flagged.map(f => `<div class="res"><span>${esc(f.name)}</span><b>${esc(f.value)}${f.unit ? ' ' + esc(f.unit) : ''}</b><span class="pill ${flagCls(f.flag)}">${esc(f.flag)}</span>${f.ref ? `<small>참고치 ${esc(f.ref)}</small>` : ''}</div>`).join('') : '<p class="mut">결과지에 높음, 낮음, 양성으로 표시된 항목이 없어요.</p>';
    const readings = s.readings.length ? s.readings.map(x => `<div class="item"><b>${esc(x.name)}${x.date ? ` (${esc(x.date)})` : ''}</b><span>${esc(x.text)}</span></div>`).join('') : '';
    const questions = s.questions.map(q => `<li><p>${esc(q.ko)}</p><p class="en" lang="en">${esc(q.en)}</p></li>`).join('');
    const guide = (s.guidance || []).map(g => `<li><p>${esc(g.ko)}</p><p class="mut">${esc(g.org)} ${esc(g.year)}, <a href="${esc(g.url)}" target="_blank" rel="noopener">출처</a></p></li>`).join('');
    return `<div class="card"><h2>결과지 정리</h2><p class="mut">${esc(s.exam.center)}${s.exam.date ? `, ${esc(s.exam.date)} 검진` : ''}</p>
      ${s.physician ? `<h3>검진 의사 소견</h3><blockquote>${esc(s.physician)}</blockquote>` : ''}
      <h3>결과지에 표시된 항목</h3>${flagged}
      ${readings ? `<h3>내시경, 영상, 세포 검사 소견</h3>${readings}` : ''}
      <p class="mut">결과지의 다른 항목은 영문 노트에 모두 들어 있어요. 높음, 낮음 표시와 참고치는 한국 검진센터가 결과지에 적은 그대로예요.</p></div>
    <div class="card note-card"><h2>미국 주치의께 보여 드릴 영문 노트</h2>
      <p>주치의 진료 때 이 노트를 보여 드리거나, 인쇄하거나, 환자 포털(MyChart 등) 메시지로 미리 보내 드리세요.</p>
      <button class="btn" data-note="${esc(r.id)}">영문 노트 보기</button></div>
    <div class="card"><h2>주치의께 여쭤볼 질문</h2><p class="mut">영어 문장을 그대로 보여 드리거나 읽어 드리셔도 돼요.</p><ol class="qs">${questions}</ol></div>
    ${guide ? `<div class="card"><h2>미국 공공기관 권고 (참고)</h2><ul class="qs">${guide}</ul></div>` : ''}
    <div class="note-box"><p>이 정리는 결과지를 옮긴 것으로 진단이나 의학적 조언이 아니에요. 결과의 의미와 다음 검사는 주치의와 상의해 주세요.</p><p>가슴 통증, 숨이 참, 갑자기 심한 복통처럼 급한 증상이 있으면 바로 <b>911</b>에 전화하세요.</p></div>`;
  }
  function renderStatus(list) {
    $('st-list').innerHTML = list.slice().reverse().map(r => {
      const [t, cls, sub] = LABEL[r.status] || LABEL.review, d = new Date(r.created_at).toLocaleDateString('ko-KR');
      return `<div class="card"><span class="pill ${cls}">${esc(t)}</span> <span class="mut">${d} 올림</span>${sub ? `<p>${esc(sub)}</p>` : ''}
        ${r.status === 'failed' ? '<button class="btn sec" data-help="reading_failed">안심팀에 맡기기</button>' : ''}${r.status === 'rejected' ? '<button class="btn" data-again="1">다시 올리기</button>' : ''}</div>${r.summary ? summaryHtml(r) : ''}`;
    }).join('');
    $('st-list').querySelectorAll('[data-note]').forEach(b => b.onclick = () => openNote(b.dataset.note));
    $('st-list').querySelectorAll('[data-help]').forEach(b => b.onclick = askHelp(b.dataset.help));
    $('st-list').querySelectorAll('[data-again]').forEach(b => b.onclick = () => uploadScreen());
  }
  // while something is being read or reviewed, check every 15 seconds; redraw only when a status changes, and never
  // move the page (the member may be reading an earlier note)
  function schedule(list) {
    clearTimeout(timer);
    if (!list.some(r => ['reading', 'review'].includes(r.status))) return;
    timer = setTimeout(async () => {
      if ($('s-status').classList.contains('hidden')) return;
      let fresh;
      try { fresh = await api('GET', '/api/m/reports', { session: true }); } catch (e) { return schedule(list); }
      const sig = fresh.map(r => r.id + r.status).join();
      if (sig !== SIG) { SIG = sig; renderStatus(fresh); }
      schedule(fresh);
    }, 15000);
  }
  async function statusScreen() {
    show('s-status');
    $('st-survey').innerHTML = START.survey ? `<div class="card ok"><p><b>노트를 받으신 지 4주가 지났어요.</b> 주치의를 만나셨는지 1분 설문에 답해 주시겠어요?</p><button class="btn" id="sv-open">설문하기</button></div>` : '';
    if (START.survey) $('sv-open').onclick = surveyScreen;
    let list = [];
    try { list = await api('GET', '/api/m/reports', { session: true }); } catch (e) { $('st-list').innerHTML = `<p class="err">${esc(msg(e))}</p>`; return; }
    START.reports = list; SIG = list.map(r => r.id + r.status).join();
    renderStatus(list);
    schedule(list);
  }
  $('st-more').onclick = () => { clearTimeout(timer); NOW = true; const p = START.profile || {}; if (!p.birthYear || !p.sex) profileScreen(); else uploadScreen(); };

  /* ---------- the English note ---------- */
  // fetched when the member taps (that tap is what the pilot counts as "opened")
  const IN_APP = /KAKAOTALK|NAVER\(inapp|Instagram|FBAN|FBAV|Line\//i.test(navigator.userAgent);
  let OPEN = null;
  async function openNote(id) {
    try { OPEN = Object.assign({ id }, await api('GET', `/api/m/reports/${id}/note`, { session: true })); } catch (e) { alert(msg(e)); return; }
    $('nv-frame').srcdoc = OPEN.html;
    $('nv-hint').classList.toggle('hidden', !IN_APP);
    $('nv-share').classList.toggle('hidden', !navigator.share);
    $('note-ov').classList.remove('hidden'); document.body.classList.add('noscroll');
    try { history.pushState({ note: true }, ''); } catch (e) { }
  }
  const closeNote = () => { $('note-ov').classList.add('hidden'); document.body.classList.remove('noscroll'); };
  $('nv-close').onclick = () => { if (history.state && history.state.note) history.back(); else closeNote(); };
  window.addEventListener('popstate', () => { if (!$('note-ov').classList.contains('hidden')) closeNote(); });
  // printing from a page of its own works on iPhone and Android; printing an embedded frame does not everywhere
  $('nv-print').onclick = () => { const w = window.open(`/upload/note.html#r=${encodeURIComponent(OPEN.id)}`, '_blank'); if (!w) location.href = `/upload/note.html#r=${encodeURIComponent(OPEN.id)}`; };
  $('nv-share').onclick = async () => { try { await navigator.share({ title: 'Korean health checkup results (English)', text: OPEN.text }); } catch (e) { /* cancelled */ } };

  /* ---------- survey (4 weeks after the note) ---------- */
  const Q = [
    ['shown', '주치의께 노트를 보여 드리셨나요?', [['yes', '네'], ['not_yet', '아직이요'], ['no_pcp', '주치의가 없어요']]],
    ['visit', '언제 만나셨나요? (선택)', 'month', 'yes'],
    ['reaction', '주치의는 노트를 어떻게 쓰셨나요?', [['used', '보고 검사나 진료를 정했어요'], ['read', '참고만 하셨어요'], ['not_read', '보지 않으셨어요'], ['unknown', '잘 모르겠어요']], 'yes'],
    ['new_info', '노트에 주치의가 몰랐던 내용이 있었나요?', [['yes', '네'], ['no', '아니요'], ['unknown', '잘 모르겠어요']], 'yes'],
    ['followup', '추가 검사나 전문의 진료를 받으셨나요?', [['done', '받았어요'], ['scheduled', '예약했어요'], ['none', '없었어요'], ['unknown', '잘 모르겠어요']]],
    ['helpful', '노트가 얼마나 도움이 됐나요?', [[1, '1'], [2, '2'], [3, '3'], [4, '4'], [5, '5 (아주 많이)']]],
    ['comment', '하고 싶은 말씀 (선택)', 'text']
  ];
  function surveyScreen() {
    const A = {};
    const save = () => { ['visit', 'comment'].forEach(k => { const el = $('sv-' + k); if (el) A[k] = el.value; }); };
    const paint = () => {
      $('sv-q').innerHTML = Q.filter(q => !q[3] || A.shown === q[3]).map(([k, label, opts]) => `<div class="field"><p class="q" id="lbl-${k}">${esc(label)}</p>${opts === 'month' ? `<input type="month" id="sv-${k}" aria-labelledby="lbl-${k}" value="${esc(A[k] || '')}">`
        : opts === 'text' ? `<textarea id="sv-${k}" aria-labelledby="lbl-${k}" maxlength="500" rows="3" placeholder="건강 상태는 적지 않으셔도 돼요">${esc(A[k] || '')}</textarea>`
        : `<div class="chips" role="group" aria-labelledby="lbl-${k}">${opts.map(([v, t]) => `<button type="button" data-k="${k}" data-v="${v}" aria-pressed="${A[k] === v}" class="${A[k] === v ? 'on' : ''}">${esc(t)}</button>`).join('')}</div>`}</div>`).join('');
      $('sv-q').querySelectorAll('button[data-k]').forEach(b => b.onclick = () => { save(); const k = b.dataset.k; A[k] = k === 'helpful' ? +b.dataset.v : b.dataset.v; paint(); });
    };
    paint();
    $('sv-go').onclick = async () => {
      save(); $('sv-err').classList.add('hidden');
      const body = { report: START.survey.report, shown: A.shown, followup: A.followup || null, helpful: A.helpful || null, comment: A.comment || null };
      if (A.shown === 'yes') Object.assign(body, { visit: A.visit || null, reaction: A.reaction || null, new_info: A.new_info || null });
      try { await api('POST', '/api/m/survey', { session: true, json: body }); START.survey = null; await statusScreen(); $('st-survey').innerHTML = '<div class="card ok"><p><b>답해 주셔서 고마워요.</b></p></div>'; }
      catch (e) { fail('sv-err', e); }
    };
    $('sv-later').onclick = () => statusScreen();
    show('s-survey');
  }

  /* ---------- lost link ---------- */
  function linkScreen() {
    $('l-msg').classList.add('hidden');
    $('l-go').onclick = async () => {
      $('l-go').disabled = true;
      try { await api('POST', '/api/m/link', { json: { phone: $('l-phone').value } }); $('l-msg').className = 'card ok'; $('l-msg').textContent = `등록된 번호라면 곧 문자로 새 링크를 보내 드려요.${START && START.contact ? ` 문자가 오지 않으면 ${START.contact}로 연락 주세요.` : ''}`; }
      catch (e) { $('l-msg').className = 'err'; $('l-msg').textContent = msg(e); }
      finally { $('l-go').disabled = false; }
    };
    show('s-link');
  }
  $('bad-link').onclick = linkScreen;
  $('l-back').onclick = () => (QR ? start() : show('s-bad'));

  /* ---------- leaving ---------- */
  $('w-forget').onclick = () => { if (!confirm('이 휴대폰에서 링크를 지울까요? 다시 들어오시려면 문자로 받은 링크가 필요해요.')) return; forget(); STORED = null; QR = null; SESSION = null; bad('이 휴대폰에서 지웠어요', '다시 들어오시려면 문자로 받으신 링크를 누르시거나, 휴대폰 번호로 새 링크를 받으세요.'); };
  $('w-go').onclick = async () => {
    if (!confirm('동의를 철회하면 올리신 결과지와 정리, 영문 노트를 모두 지워요. 되돌릴 수 없어요. 철회할까요?')) return;
    try { await api('POST', '/api/m/withdraw', { session: true }); forget(); STORED = null; QR = null; SESSION = null; bad('동의를 철회했어요', '올리신 정보를 모두 지웠어요. 그동안 이용해 주셔서 고마워요.'); }
    catch (e) { alert(msg(e)); }
  };

  start();
})();
