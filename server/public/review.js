/* Staff console. Wording follows the console style (합니다체).
     reviewer     review queue: each reading against the original pages, row by row; translations; acknowledgements;
                  release, re-read or reject. Released notes. Code approval.
     coordinator  members and where each one is, the message outbox, QR links, help requests, survey answers
     analyst      pilot metrics (no health data)
     admin        all of the above and the audit chain
   Sign-in: staff token plus the authenticator code. The session token stays in sessionStorage for this tab only and
   goes out in the Authorization header; a 401 returns to the sign-in screen. */
'use strict';
(function () {
  const $ = id => document.getElementById(id);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  let SESSION = null, ME = null, TAB = null;
  try { SESSION = sessionStorage.getItem('ansim.staff.session'); } catch (e) { }

  async function api(method, path, json, raw) {
    const h = { Authorization: 'Bearer ' + SESSION };
    if (json) h['Content-Type'] = 'application/json';
    const r = await fetch(path, { method, headers: h, body: json ? JSON.stringify(json) : undefined, cache: 'no-store' });
    if (r.status === 401 && path !== '/api/staff/login') { signOut('세션이 끝났습니다. 다시 로그인해 주십시오.'); throw { status: 401, code: 'staff_session' }; }
    if (raw) { if (!r.ok) throw { status: r.status, code: 'http' }; return r.blob(); }
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign({ status: r.status }, data, { code: data.error });
    return data;
  }
  const ERR = {
    staff_auth: '토큰이 맞지 않습니다.', otp_required: '인증 앱의 6자리 코드를 입력해 주십시오.', otp_invalid: '코드가 맞지 않거나 이미 쓴 코드입니다. 다음 코드를 입력해 주십시오.',
    otp_setup: '이 계정에는 인증 앱이 등록되어 있지 않습니다. 관리자에게 staff-totp 발급을 요청해 주십시오.', locked: '코드를 다섯 번 틀려 15분 동안 잠겼습니다.',
    role: '이 역할로는 볼 수 없습니다.', range: '값이 가능한 범위를 벗어났습니다.', icd: 'ICD-10-CM 형식이 아닙니다.', value: '값이 비어 있습니다.', not_in_review: '검토 중인 결과지가 아닙니다.',
    not_read: '아직 판독되지 않았습니다.', rate_limited: '요청이 많습니다. 잠시 후 다시 시도해 주십시오.', identity_required: '이름이 필요합니다.', phone_invalid: '휴대전화 번호 형식을 확인해 주십시오.',
    center: '센터 코드는 영문, 숫자, -, _ 로 입력해 주십시오.', translation_text: '번역은 영어로만 입력해 주십시오.', not_ready: '아직 발송할 수 없습니다. 남은 확인 항목을 먼저 처리해 주십시오.',
    originals_erased: '원본이 이미 파기되어 다시 판독할 수 없습니다.', not_needed: '보낼 필요가 없어진 알림입니다 (이미 올렸거나 답했거나 철회).', staff_session: '세션이 끝났습니다.'
  };
  const say = e => ERR[e && e.code] || `오류가 발생했습니다 (${esc((e && (e.code || e.status)) || '알 수 없음')})`;
  const fmt = s => s ? new Date(s).toLocaleString('ko-KR', { dateStyle: 'short', timeStyle: 'short' }) : '';

  /* ---------- sign-in ---------- */
  function signOut(text) {
    SESSION = null; ME = null; try { sessionStorage.removeItem('ansim.staff.session'); } catch (e) { }
    $('app').classList.add('hidden'); $('who').innerHTML = ''; $('login').classList.remove('hidden');
    if (text) { $('login-err').textContent = text; $('login-err').classList.remove('hidden'); }
  }
  async function enter() {
    if (!SESSION) { $('login').classList.remove('hidden'); return; }
    try { ME = await api('GET', '/api/staff/me'); } catch (e) { if (e && e.status !== 401) { $('login').classList.remove('hidden'); $('login-err').textContent = '서버에 연결할 수 없습니다. 잠시 후 다시 시도해 주십시오.'; $('login-err').classList.remove('hidden'); } return; }
    $('login').classList.add('hidden'); $('app').classList.remove('hidden');
    $('who').innerHTML = `<span>${esc(ME.name)} (${esc(ROLE_KO[ME.role])})</span><button id="logout">로그아웃</button>`;
    $('logout').onclick = async () => { try { await api('POST', '/api/staff/logout'); } catch (e) { } signOut('로그아웃했습니다.'); };
    const tabs = TABS.filter(t => t.roles.includes(ME.role));
    $('tabs').innerHTML = tabs.map(t => `<button data-t="${t.id}">${t.ko}</button>`).join('');
    $('tabs').onclick = e => { const b = e.target.closest('button'); if (b) go(b.dataset.t); };
    go(tabs[0].id);
  }
  $('login-go').onclick = async () => {
    $('login-err').classList.add('hidden');
    try {
      const r = await api('POST', '/api/staff/login', { token: $('tok').value.trim(), otp: $('otp').value.trim() || null });
      SESSION = r.session; try { sessionStorage.setItem('ansim.staff.session', SESSION); } catch (e) { }
      $('tok').value = ''; $('otp').value = '';
      enter();
    } catch (e) { $('login-err').textContent = say(e); $('login-err').classList.remove('hidden'); }
  };
  $('otp').addEventListener('keydown', e => { if (e.key === 'Enter') $('login-go').click(); });
  // the session ends after 30 idle minutes; checking a long report against the images makes no requests, so while
  // someone is actually working (a key, click or scroll in the last 10 minutes, tab visible) the console checks in
  let ACTIVE = Date.now();
  ['keydown', 'click', 'scroll', 'mousemove', 'touchstart'].forEach(t => window.addEventListener(t, () => { ACTIVE = Date.now(); }, { passive: true }));
  setInterval(() => { if (SESSION && document.visibilityState === 'visible' && Date.now() - ACTIVE < 10 * 60000) api('GET', '/api/staff/me').catch(() => { }); }, 4 * 60000);
  const ROLE_KO = { admin: '관리자', reviewer: '검토 담당', coordinator: '코디네이터', analyst: '분석' };
  const TABS = [
    { id: 'queue', ko: '검토 대기열', roles: ['reviewer', 'admin'], fn: queue },
    { id: 'done', ko: '발송 완료', roles: ['reviewer', 'admin'], fn: done },
    { id: 'members', ko: '회원과 알림', roles: ['coordinator', 'admin'], fn: members },
    { id: 'surveys', ko: '설문 응답', roles: ['coordinator', 'admin'], fn: surveys },
    { id: 'metrics', ko: '파일럿 지표', roles: ['analyst', 'coordinator', 'admin'], fn: metrics },
    { id: 'codes', ko: '코드 승인', roles: ['reviewer', 'admin'], fn: codes },
    { id: 'audit', ko: '접근 기록', roles: ['admin'], fn: audit }
  ];
  function go(id, arg) {
    TAB = id;
    [...$('tabs').children].forEach(b => b.classList.toggle('on', b.dataset.t === id));
    const t = TABS.find(x => x.id === id);
    $('view').innerHTML = '<p class="mut">불러오는 중입니다...</p>';
    t.fn(arg).catch(e => { if (e && e.status === 401) return; $('view').innerHTML = `<p class="err">${say(e)}</p>`; });
  }
  const STATUS_KO = { queued: '판독 대기', reading: '판독 중', review: '검토 대기', failed: '판독 실패', released: '발송 완료', rejected: '반려', erased: '파기됨' };
  const PRI = { urgent: ['먼저 검토', 'bad'], high: ['높음', 'o'], routine: ['보통', 'mut'] };
  const TIER_KO = { urgent: '바로', now: '지금', next: '다음' };
  const openBlob = async path => { const b = await api('GET', path, null, true); window.open(URL.createObjectURL(b), '_blank', 'noopener'); };

  /* ---------- queue ---------- */
  async function queue() {
    const list = await api('GET', '/api/review/queue');
    $('view').innerHTML = `<h1>검토 대기열</h1><p class="mut">파일럿은 shadow 모드입니다. 모든 결과지를 담당자가 원본과 한 줄씩 대조하고 번역을 확인한 뒤 발송합니다. "자동 발송 가능"은 게이트가 검토 없이 내보냈을지를 기록한 값입니다. 목표 처리 시간은 영업일 2일입니다.</p>
      <table class="grid"><thead><tr><th>결과지</th><th>회원</th><th>상태</th><th>우선순위</th><th>자동 발송 가능</th><th>업로드</th><th>판독</th></tr></thead><tbody>
      ${list.map(r => `<tr class="click" data-id="${esc(r.id)}"><td>${esc(r.id)}</td><td>${esc(r.member)}</td><td>${esc(STATUS_KO[r.status] || r.status)}${r.error ? ` <span class="tag b">${esc(r.error)}</span>` : ''}</td>
        <td>${r.priority ? `<span class="pill ${PRI[r.priority][1]}">${PRI[r.priority][0]}</span>` : ''}</td><td>${r.status === 'review' ? (r.wouldAuto ? '예' : '아니오') : ''}</td><td>${fmt(r.created_at)}</td><td>${fmt(r.read_at)}</td></tr>`).join('') || '<tr><td colspan="7" class="mut">대기 중인 결과지가 없습니다.</td></tr>'}
      </tbody></table>`;
    $('view').querySelectorAll('tr.click').forEach(tr => tr.onclick = () => report(tr.dataset.id, 'queue').catch(showErr));
  }
  const showErr = e => { if (e && e.status === 401) return; $('view').innerHTML = `<p class="err">${say(e)}</p><p><button class="btn sec small" id="back2">대기열로</button></p>`; $('back2').onclick = () => go('queue'); };
  async function done() {
    const list = await api('GET', '/api/review/done');
    $('view').innerHTML = `<h1>발송 완료와 반려</h1><table class="grid"><thead><tr><th>결과지</th><th>회원</th><th>상태</th><th>발송</th></tr></thead><tbody>
      ${list.map(r => `<tr class="click" data-id="${esc(r.id)}"><td>${esc(r.id)}</td><td>${esc(r.member)}</td><td>${esc(STATUS_KO[r.status] || r.status)}</td><td>${fmt(r.released_at || r.updated_at)}</td></tr>`).join('') || '<tr><td colspan="4" class="mut">아직 없습니다.</td></tr>'}</tbody></table>`;
    $('view').querySelectorAll('tr.click').forEach(tr => tr.onclick = () => report(tr.dataset.id, 'done').catch(showErr));
  }

  /* ---------- one report ---------- */
  async function report(id, from) {
    $('view').innerHTML = '<p class="mut">불러오는 중입니다...</p>';
    let d;
    try { d = await api('GET', `/api/review/reports/${id}`); } catch (e) { if (e.code === 'not_read') return failed(id, e); throw e; }
    const unmapped = new Map(d.unmapped.filter(u => u.i != null).map(u => [u.i, u]));
    const editable = d.status === 'review';
    const open = d.rows.filter(x => !x.reviewed), openCrit = open.filter(x => x.critical), openPlain = open.filter(x => !x.critical);
    const rowHtml = x => {
      const flag = x.reasons.length || x.risks.length || unmapped.has(x.row), ok = !!x.reviewed;
      const why = [...x.reasons.map(r => `<span class="tag r">${esc(r.ko)}</span>`), ...x.risks.map(r => `<span class="tag b">${esc(r.ko)}</span>`), ...x.why.map(w => `<span class="tag">${esc(w)}</span>`),
        x.fixedFrom ? `<span class="tag">2차 판독이 ${esc(x.fixedFrom)}에서 고침</span>` : '', x.added ? '<span class="tag">2차 판독에서 추가</span>' : '', x.editedFrom ? `<span class="tag c">수정 전 ${esc(x.editedFrom)}</span>` : '', ok ? `<span class="tag c">확인 ${esc(x.reviewed.name || '')}</span>` : ''].join('');
      const codes = [x.loinc ? `<span class="tag c">LOINC ${esc(x.loinc)}</span>` : '', ...x.codes.filter(c => c.icd).map(c => `<span class="tag ${c.status === 'approved' ? 'c' : ''}" title="${esc(c.en)}">${esc(c.icd)}${c.via === 'lexicon' ? ' 사전' : c.via === 'reviewer' ? ' 지정' : ''}</span>`)].join('');
      const valueCell = !editable ? esc(x.value) : x.text ? `<textarea data-row="${x.row}" data-orig="${esc(x.value)}" rows="3" style="width:100%;min-width:220px">${esc(x.value)}</textarea>` : `<input type="text" data-row="${x.row}" data-orig="${esc(x.value)}" value="${esc(x.value)}">`;
      const assign = editable && unmapped.has(x.row) ? `<div class="row" style="margin-top:6px"><input type="text" list="icdlist" placeholder="ICD-10-CM (선택)" data-assign="${x.row}" style="max-width:150px"><input type="text" placeholder="영문 소견명" data-assign-name="${x.row}"></div>` : '';
      return `<tr class="${x.critical ? 'crit ' : ''}${flag && !ok ? 'flag' : ok ? 'done' : ''}"><td>${esc(x.page || '')}</td><td><b>${esc(x.term || x.label)}</b><br><span class="mut">${esc(x.label)}${x.date ? ' (' + esc(x.date) + ')' : ''}</span>${x.critical ? '<br><span class="tag r">개별 확인</span>' : ''}</td>
        <td>${valueCell}${assign}</td><td>${esc(x.unit || '')}</td><td>${esc(x.ref || '')}</td><td>${esc(x.flag || '')}</td><td>${why}</td><td>${codes}</td>
        <td>${editable && !ok ? `<label><input type="checkbox" data-confirm="${x.row}"> 원본과 같음</label><br><label class="mut"><input type="checkbox" data-drop="${x.row}"> 결과 아님(제외)</label>` : ''}</td></tr>`;
    };
    const trRow = t => `<tr class="${t.confirmed ? 'done' : t.problems.length ? 'flag' : ''}"><td style="width:38%">${esc(t.ko)}<br><span class="tag">${t.kind === 'name' ? '이름' : '문장'}</span></td>
      <td>${editable && !t.confirmed ? `<textarea data-tr="${esc(t.k)}" data-orig="${esc(t.en || '')}" rows="3" style="width:100%">${esc(t.en || '')}</textarea>` : esc(t.en || '')}</td>
      <td>${t.problems.map(p => `<span class="tag b">${esc(p.ko)}</span>`).join('') || (t.en ? '<span class="tag c">점검 통과</span>' : '')}${t.confirmed ? `<br><span class="tag c">확인 ${esc(t.by || '')}</span>` : ''}</td>
      <td>${editable && !t.confirmed ? `<label><input type="checkbox" data-trok="${esc(t.k)}"> 원문과 같은 뜻</label>` : ''}</td></tr>`;
    const ackLabel = { pages: `읽지 못한 쪽(${esc((d.exam.failed || []).join(', '))}쪽)을 원본에서 확인했습니다. 빠진 결과가 없거나, 다시 판독할 필요가 없습니다.`, identity: '결과지의 성별이나 출생 연도가 회원 정보와 다릅니다. 회원에게 확인해 본인 결과지임을 확인했습니다.' };
    const needAck = (d.blockers.find(b => b.code === 'ack') || {}).ack || [];
    const pri = d.priority ? `<span class="pill ${PRI[d.priority][1]}">${PRI[d.priority][0]}</span>` : '';
    const mp = d.member_profile, mismatch = (d.exam.sex && mp.sex && d.exam.sex !== mp.sex) || (d.exam.birthYear && mp.birthYear && d.exam.birthYear !== mp.birthYear);
    const s = d.summary;
    $('view').innerHTML = `<p><button class="btn sec small" id="back">${from === 'done' ? '발송 완료 목록으로' : '대기열로'}</button></p>
      <h1>${esc(d.id)} ${pri} <span class="pill mut">${esc(STATUS_KO[d.status] || d.status)}</span></h1>
      <p class="mut">회원 ${esc(d.member)} | 회원 입력 ${esc(mp.birthYear)}년생 ${mp.sex === 'F' ? '여성' : '남성'} | 결과지 ${esc(d.exam.birthYear || '?')}년생 ${d.exam.sex === 'F' ? '여성' : d.exam.sex === 'M' ? '남성' : '?'}${mismatch ? ' <span class="tag b">다름</span>' : ''} | 판독 버전 ${d.version} | 엔진 ${esc(d.versions && d.versions.engine)} | 호출 ${d.cost ? d.cost.calls : 0}회, $${d.cost ? d.cost.usd : 0}</p>
      <div class="card"><b>${esc(d.exam.center)}</b> ${esc(d.exam.type)} | 검진일 ${esc(d.exam.date || '없음')}${d.exam.verify ? ` | 2차 판독 ${d.exam.verify.asked}건 확인, ${d.exam.verify.fixed}건 수정, ${d.exam.verify.added}건 추가` : ''}
        ${d.report_reasons.length ? `<p>${d.report_reasons.map(r => `<span class="tag r">${esc(r.ko)}</span>`).join('')}</p>` : ''}${d.exam.unread && d.exam.unread.length ? `<p class="mut">읽기 어려운 부분: ${esc(d.exam.unread.join(', '))}</p>` : ''}
        ${d.exam.trError ? `<p class="err">번역 호출이 실패했습니다 (${esc(d.exam.trError)}). 아래 번역 칸에 직접 입력하거나 다시 판독을 요청해 주십시오.</p>` : ''}
        ${d.originals_erased_at ? `<p class="mut">원본은 ${fmt(d.originals_erased_at)}에 파기되었습니다.</p>` : ''}</div>
      ${editable ? (d.blockers.length ? `<div class="blk"><b>발송 전에 남은 일</b><br>${d.blockers.map(b => esc(b.ko)).join(' | ')}</div>` : '<div class="okk"><b>모든 항목과 번역을 확인했습니다.</b> 아래에서 발송할 수 있습니다.</div>') : ''}
      ${editable && needAck.length ? `<div class="card">${needAck.map(a => `<label class="ck"><input type="checkbox" data-ack="${a}"><span>${ackLabel[a]}</span></label>`).join('')}</div>` : ''}
      <div class="cols"><div class="pages" id="pages">${d.pages.map(p => `<div class="pg">${p.n}쪽${p.strip > 1 ? ` (${p.strip})` : ''}</div><img data-page="${esc(p.id)}" alt="${p.n}쪽">`).join('') || '<p class="mut">원본 이미지가 없습니다.</p>'}</div>
      <div><datalist id="icdlist"></datalist>
        <h2>결과 항목 (${d.rows.length - open.length}/${d.rows.length} 확인)</h2>
        <p class="mut">왼쪽 원본과 한 줄씩 비교합니다. 주황 표시 "개별 확인"은 양성과 음성, 등급, 판독 문장, 결과지에 표시된 값, 점검에 걸린 값이므로 하나씩 확인합니다. 값이 다르면 고쳐 적습니다.</p>
        <table class="grid"><thead><tr><th>쪽</th><th>항목</th><th>값</th><th>단위</th><th>참고치</th><th>표시</th><th>확인 사유</th><th>코드</th><th></th></tr></thead><tbody>${d.rows.map(rowHtml).join('')}</tbody></table>
        ${editable && openPlain.length ? `<p><label><input type="checkbox" id="plain-all"> 개별 확인이 아닌 나머지 ${openPlain.length}개도 원본과 모두 같습니다</label></p>` : ''}
        <h2>번역 (${d.translation.filter(t => t.confirmed).length}/${d.translation.length} 확인)</h2>
        <p class="mut">노트에 들어가는 한국어 문장입니다. 숫자, 크기, 등급, 좌우, "없음", "의심", "권유"가 빠짐없이 옮겨졌는지 봅니다. 고칠 때는 영어로만 적습니다.</p>
        <table class="grid tr"><thead><tr><th>한국어 원문</th><th>영어 번역</th><th>점검</th><th></th></tr></thead><tbody>${d.translation.map(trRow).join('') || '<tr><td colspan="4" class="mut">번역할 문장이 없습니다.</td></tr>'}</tbody></table>
        ${editable ? `<div class="field"><label for="cm">검토 메모 (선택)</label><input id="cm" type="text"></div><p id="ed-err" class="err hidden" role="alert"></p><button class="btn" id="save">확인과 수정 저장</button>` : ''}
        <h2>회원에게 보일 한국어 정리</h2>
        <div class="card">${s.physician ? `<p><b>검진 의사 소견</b> ${esc(s.physician)}</p>` : ''}<p><b>표시된 항목</b> ${s.flagged.map(f => `${esc(f.name)} ${esc(f.value)}${f.unit ? ' ' + esc(f.unit) : ''} (${esc(f.flag)})`).join(', ') || '없음'}</p>
          <p><b>주치의께 여쭤볼 질문</b></p><ol>${s.questions.map(q => `<li>${esc(q.ko)}</li>`).join('')}</ol></div>
        <h2>주치의 노트 (${d.note.status === 'final' ? '확정' : '초안'})</h2><pre class="note">${esc(d.note.text)}</pre>
        <p><button class="btn sec small" id="note-open">노트 인쇄용으로 열기</button></p>
        <details class="card"><summary>엔진 내부 참고 (회원과 노트에 나가지 않습니다)</summary><p class="mut">파일럿 범위는 정리와 번역입니다. 아래는 엔진이 미국 기준으로 계산한 항목으로, 지표 집계와 보험사 단계 준비에만 씁니다.</p>
          ${d.internal_plan.map(p => `<div class="item"><b>${esc(TIER_KO[p.tier] || p.tier)} | ${esc(p.title)}</b></div>`).join('') || '<p class="mut">없음</p>'}</details>
        ${d.status === 'failed' ? `<div class="card"><p><b>판독 실패</b> ${esc(d.error || '')}</p><p class="mut">다시 판독하다 실패했습니다. 아래는 이전 판독입니다. 다시 판독을 요청하거나 반려합니다.</p><button class="btn sec" id="f-reread">다시 판독 요청</button><button class="btn sec" id="f-reject">반려</button></div>` : ''}
        ${editable ? `<div class="card"><p><b>판정</b></p><p class="mut">발송하면 회원 화면에 정리와 노트가 보이고, 회원에게 준비 알림이 갑니다. 원본은 30일 뒤 자동으로 파기됩니다.</p><div class="field"><label for="sg">판정 메모 (선택)</label><input id="sg" type="text"></div><p id="sg-err" class="err hidden" role="alert"></p>
          <button class="btn" id="release" ${d.blockers.length ? 'disabled' : ''}>확인 완료, 발송</button><button class="btn sec" id="reread">다시 판독 요청</button><button class="btn sec" id="reject">반려 (회원에게 다시 올려 달라고 안내)</button></div>` : ''}
        <h2>검토 이력</h2>${d.reviews.map(v => `<div class="item"><b>${esc(v.action)} | ${esc(v.reviewer)}</b><span class="mut">${fmt(v.at)} ${esc(v.comment || '')}</span></div>`).join('') || '<p class="mut">없음</p>'}
      </div></div>`;
    $('back').onclick = () => go(from || 'queue');
    // page images through the authenticated API
    for (const img of $('view').querySelectorAll('img[data-page]')) api('GET', `/api/review/pages/${img.dataset.page}`, null, true).then(b => { img.src = URL.createObjectURL(b); }).catch(() => { img.alt = '이미지를 불러오지 못했습니다'; });
    $('note-open').onclick = () => openBlob(`/api/review/reports/${id}/note`).catch(e => alert(say(e)));
    if (d.status === 'failed') {
      $('f-reread').onclick = async () => { try { await api('POST', `/api/review/reports/${id}/sign`, { decision: 'reread' }); go('queue'); } catch (e) { alert(say(e)); } };
      $('f-reject').onclick = async () => { try { await api('POST', `/api/review/reports/${id}/sign`, { decision: 'reject' }); go('queue'); } catch (e) { alert(say(e)); } };
    }
    if (!editable) return;
    api('GET', '/api/codes').then(c => { $('icdlist').innerHTML = c.codes.filter(x => x.system === 'ICD-10-CM').map(x => `<option value="${esc(x.code)}">${esc(x.context || x.display || '')}</option>`).join(''); }).catch(() => { });
    const collect = () => {
      const edits = [], assign = [], translations = [], ack = [];
      $('view').querySelectorAll('[data-row]').forEach(i => { if (i.value.trim() !== i.dataset.orig.trim()) edits.push({ row: +i.dataset.row, action: 'set', value: i.value.trim() }); });
      $('view').querySelectorAll('input[data-confirm]:checked').forEach(i => { if (!edits.some(e => e.row === +i.dataset.confirm)) edits.push({ row: +i.dataset.confirm, action: 'confirm' }); });
      if ($('plain-all') && $('plain-all').checked) openPlain.forEach(x => { if (!edits.some(e => e.row === x.row)) edits.push({ row: x.row, action: 'confirm' }); });
      $('view').querySelectorAll('input[data-drop]:checked').forEach(i => { const k = edits.findIndex(e => e.row === +i.dataset.drop); if (k >= 0) edits.splice(k, 1); edits.push({ row: +i.dataset.drop, action: 'drop' }); });
      $('view').querySelectorAll('input[data-assign]').forEach(i => { if (i.value.trim()) assign.push({ row: +i.dataset.assign, icd: i.value.trim().toUpperCase(), display: ($('view').querySelector(`input[data-assign-name="${i.dataset.assign}"]`) || {}).value || '' }); });
      $('view').querySelectorAll('textarea[data-tr]').forEach(t => {
        const k = t.dataset.tr, changed = t.value.trim() !== t.dataset.orig.trim(), ok = $('view').querySelector(`input[data-trok="${k}"]`).checked;
        if (changed) translations.push({ k, en: t.value.trim() }); else if (ok) translations.push({ k });
      });
      $('view').querySelectorAll('input[data-ack]:checked').forEach(i => ack.push(i.dataset.ack));
      return { edits, assign, translations, ack, empty: !edits.length && !assign.length && !translations.length && !ack.length };
    };
    $('save').onclick = async () => {
      const { edits, assign, translations, ack, empty } = collect();
      if (empty) { $('ed-err').textContent = '확인하거나 고친 내용이 없습니다.'; $('ed-err').classList.remove('hidden'); return; }
      try { await api('POST', `/api/review/reports/${id}/edit`, { edits, assign, translations, ack, comment: $('cm').value || null }); report(id, from); }
      catch (e) { $('ed-err').textContent = say(e); $('ed-err').classList.remove('hidden'); }
    };
    const sign = decision => async () => {
      if (decision === 'release' && !collect().empty) { $('sg-err').textContent = '저장하지 않은 확인이나 수정이 있습니다. 먼저 "확인과 수정 저장"을 눌러 주십시오.'; $('sg-err').classList.remove('hidden'); return; }
      if (decision === 'release' && !confirm('모든 항목과 번역을 원본과 대조했습니다. 회원에게 정리와 노트를 보낼까요?')) return;
      if (decision === 'reject' && !confirm('반려하면 회원에게 결과지를 다시 올려 달라고 안내합니다. 반려할까요?')) return;
      try { await api('POST', `/api/review/reports/${id}/sign`, { decision, comment: $('sg').value || null }); go('queue'); }
      catch (e) { $('sg-err').textContent = say(e) + (e.blockers ? ` (${e.blockers.map(b => b.ko).join(', ')})` : ''); $('sg-err').classList.remove('hidden'); }
    };
    $('release').onclick = sign('release'); $('reread').onclick = sign('reread'); $('reject').onclick = sign('reject');
  }
  function failed(id, e) {
    $('view').innerHTML = `<p><button class="btn sec small" id="back">대기열로</button></p><h1>${esc(id)}</h1><p>${esc(STATUS_KO[e.status] || e.status || '')} ${e.error ? `<span class="tag b">${esc(e.error)}</span>` : ''}</p>
      <p class="mut">판독 결과가 없습니다. 일시적 문제였다면 다시 판독을 요청하고, 결과지 문제라면 반려해 회원에게 다시 올려 달라고 안내합니다. 회원이 "안심팀에 맡기기"를 눌렀다면 회원과 알림 탭에 표시됩니다.</p>
      <button class="btn sec" id="reread">다시 판독 요청</button><button class="btn sec" id="reject">반려</button>`;
    $('back').onclick = () => go('queue');
    $('reread').onclick = async () => { try { await api('POST', `/api/review/reports/${id}/sign`, { decision: 'reread' }); go('queue'); } catch (x) { alert(say(x)); } };
    $('reject').onclick = async () => { try { await api('POST', `/api/review/reports/${id}/sign`, { decision: 'reject' }); go('queue'); } catch (x) { alert(say(x)); } };
  }

  /* ---------- coordinator: members and messages ---------- */
  const KIND_KO = { welcome: '등록 환영 (개인 링크)', upload_reminder: '결과지 올리기 알림', result_ready: '노트 준비 알림', survey: '4주 설문', survey_reminder: '설문 다시 알림', link: '새 링크 요청' };
  const STAGE = m => m.status === 'erased' ? '파기됨' : !m.report ? '결과지 기다림' : ({ queued: '판독 대기', reading: '판독 중', review: '검토 중', failed: '판독 실패', released: m.pcp ? '주치의 방문' : m.survey ? '설문 응답' : '노트 발송', rejected: '다시 올리기 요청' })[m.report.status] || m.report.status;
  async function members() {
    const [ob, list] = await Promise.all([api('GET', '/api/staff/outbox'), api('GET', '/api/staff/members')]);
    const qrImg = svg => `<img alt="QR" src="data:image/svg+xml;base64,${btoa(unescape(encodeURIComponent(svg)))}">`;
    $('view').innerHTML = `<h1>회원과 알림</h1>
      <div class="card"><h2>보낼 알림 (${ob.due.length})</h2><p class="mut">${ob.channel === 'twilio' ? '문자는 Twilio로 자동 발송됩니다. 여기에는 세 번 실패한 알림만 남습니다.' : '자동 문자 발송을 쓰지 않는 설정입니다. 알림을 열어 문구를 팀 휴대폰 문자나 카카오톡으로 보낸 뒤 "보냈어요"를 누릅니다. 문구에는 건강정보가 없고, 링크는 열 때마다 새로 만들어집니다.'}</p>
        <table class="grid"><thead><tr><th>종류</th><th>회원</th><th>예정</th><th>오류</th><th></th></tr></thead><tbody>
        ${ob.due.map(n => `<tr><td>${esc(KIND_KO[n.kind] || n.kind)}</td><td>${esc(n.member_id)}</td><td>${fmt(n.due_at)}</td><td>${esc(n.last_error || '')}</td><td><button class="btn small" data-msg="${esc(n.id)}">열기</button></td></tr>`).join('') || '<tr><td colspan="5" class="mut">지금 보낼 알림이 없습니다.</td></tr>'}</tbody></table>
        <div id="msg-out"></div>
        <details><summary>예정된 알림 ${ob.scheduled.length}개</summary><table class="grid"><tbody>${ob.scheduled.map(n => `<tr><td>${esc(KIND_KO[n.kind] || n.kind)}</td><td>${esc(n.member_id)}</td><td>${fmt(n.due_at)}</td></tr>`).join('')}</tbody></table></details></div>
      <div class="card"><h2>회원 (${list.length})</h2><p class="mut">가명 번호로만 보입니다. 이름과 번호는 "연락처"를 누를 때만 보이고 그 열람은 기록됩니다.</p>
        <table class="grid"><thead><tr><th>회원</th><th>센터</th><th>등록</th><th>단계</th><th>도움 요청</th><th></th></tr></thead><tbody>
        ${list.map(m => `<tr class="${m.help ? 'flag' : ''}"><td>${esc(m.id)}</td><td>${esc(m.center || '')}</td><td>${fmt(m.created_at)}</td><td>${esc(STAGE(m))}${m.outbox ? ` <span class="tag r">알림 ${m.outbox}</span>` : ''}</td><td>${m.help ? '<span class="tag b">연락 필요</span>' : ''}</td>
          <td>${m.status === 'active' ? `<button class="btn sec small" data-idn="${esc(m.id)}">연락처</button><button class="btn sec small" data-link="${esc(m.id)}">새 링크 보내기</button>${m.report && m.report.status === 'released' ? `<button class="btn sec small" data-note="${esc(m.report.id)}">노트(이름 포함)</button>` : ''}<button class="btn sec small" data-ev="${esc(m.id)}" data-rep="${esc(m.report ? m.report.id : '')}">기록</button>` : ''}</td></tr>`).join('') || '<tr><td colspan="6" class="mut">아직 회원이 없습니다.</td></tr>'}</tbody></table>
        <div id="mem-out"></div></div>
      <div class="card"><h2>센터 공용 QR</h2><p class="mut">검진센터 안내문에 넣는 QR 하나입니다. 찍은 사람이 동의하면서 이름과 연락처를 직접 입력하고, 그때 회원이 만들어집니다. 180일간 유효합니다.</p>
        <div class="row"><div class="field"><label>센터 코드</label><input id="c-center" value="center1"></div></div><button class="btn small" id="c-go">만들기</button><div id="c-out"></div></div>
      <div class="card"><h2>개인 QR (전화로 등록한 분)</h2><p class="mut">전화로 등록을 도와드린 분께 문자로 보낼 개인 링크입니다.</p>
        <div class="row"><div class="field"><label>센터</label><input id="m-center" value="center1"></div><div class="field"><label>이름</label><input id="m-name"></div><div class="field"><label>영문 이름 (선택)</label><input id="m-name-en" placeholder="SOONJA KIM"></div><div class="field"><label>휴대전화</label><input id="m-phone" placeholder="617-555-0101 / 010-1234-5678"></div></div>
        <button class="btn small" id="m-go">발급</button><div id="m-out"></div></div>`;
    const out = (el, r, extra) => { $(el).innerHTML = `<div class="qr row" style="margin-top:10px">${qrImg(r.svg)}<div><p>${extra || ''}</p><p class="mut" style="word-break:break-all">${esc(r.url)}</p><button class="btn sec small" data-copy="${esc(r.url)}">주소 복사</button></div></div>`; $(el).querySelector('[data-copy]').onclick = e => navigator.clipboard.writeText(e.target.dataset.copy); };
    $('view').querySelectorAll('[data-msg]').forEach(b => b.onclick = async () => {
      try {
        const n = await api('GET', `/api/staff/outbox/${b.dataset.msg}`);
        $('msg-out').innerHTML = `<div class="card"><p><b>${esc(KIND_KO[n.kind] || n.kind)}</b> | ${esc(n.name || '')} ${esc(n.toPretty || '번호 없음')}</p><pre class="note">${esc(n.text)}</pre>
          <p><a class="btn small" href="sms:${esc(n.to || '')}?&body=${encodeURIComponent(n.text)}">휴대폰 문자 앱으로 열기</a><button class="btn sec small" id="mc">문구 복사</button><button class="btn small" id="ms">보냈어요</button><button class="btn sec small" id="mx">보내지 않기</button></p></div>`;
        $('mc').onclick = () => navigator.clipboard.writeText(n.text);
        $('ms').onclick = async () => { try { await api('POST', `/api/staff/outbox/${n.id}/sent`); go('members'); } catch (e) { alert(say(e)); } };
        $('mx').onclick = async () => { try { await api('POST', `/api/staff/outbox/${n.id}/cancel`); go('members'); } catch (e) { alert(say(e)); } };
      } catch (e) { if (e.code === 'not_needed') go('members'); else $('msg-out').innerHTML = `<p class="err">${say(e)}</p>`; }
    });
    $('view').querySelectorAll('[data-idn]').forEach(b => b.onclick = async () => { try { const i = await api('GET', `/api/staff/members/${b.dataset.idn}/identity`); $('mem-out').innerHTML = `<div class="card"><b>${esc(b.dataset.idn)}</b> ${esc(i.name || '')}${i.nameEn ? ` (${esc(i.nameEn)})` : ''} ${esc(i.phonePretty || '')}</div>`; } catch (e) { $('mem-out').innerHTML = `<p class="err">${say(e)}</p>`; } });
    $('view').querySelectorAll('[data-link]').forEach(b => b.onclick = async () => { try { await api('POST', `/api/staff/members/${b.dataset.link}/link`); go('members'); } catch (e) { alert(say(e)); } });
    $('view').querySelectorAll('[data-note]').forEach(b => b.onclick = () => openBlob(`/api/review/reports/${b.dataset.note}/note?name=1`).catch(e => alert(say(e))));
    $('view').querySelectorAll('[data-ev]').forEach(b => b.onclick = () => {
      $('mem-out').innerHTML = `<div class="card"><p><b>${esc(b.dataset.ev)}</b> 기록 추가 (설문 대신 전화로 들은 내용)</p><div class="row"><div class="field"><label>종류</label><select id="e-type"><option value="note_delivered">노트 전달</option><option value="pcp_booked">주치의 예약</option><option value="pcp_visit">주치의 방문</option><option value="followup_done">추가 검사 완료</option></select></div><div class="field"><label>날짜</label><input id="e-at" type="date"></div></div><button class="btn small" id="e-go">기록</button><span id="e-out" class="mut"></span></div>`;
      $('e-go').onclick = async () => { try { await api('POST', '/api/events', { type: $('e-type').value, member: b.dataset.ev, report: b.dataset.rep || null, at: $('e-at').value || null }); $('e-out').textContent = ' 기록했습니다.'; } catch (e) { $('e-out').textContent = ' ' + say(e); } };
    });
    $('m-go').onclick = async () => { try { const r = await api('POST', '/api/staff/members', { center: $('m-center').value, identity: { name: $('m-name').value, nameEn: $('m-name-en').value, phone: $('m-phone').value }, profile: {} }); out('m-out', r, `회원 번호 <b>${esc(r.member)}</b>`); } catch (e) { $('m-out').innerHTML = `<p class="err">${say(e)}</p>`; } };
    $('c-go').onclick = async () => { try { out('c-out', await api('POST', '/api/staff/center-qr', { center: $('c-center').value }), '센터 공용 QR (안내문에 인쇄)'); } catch (e) { $('c-out').innerHTML = `<p class="err">${say(e)}</p>`; } };
  }

  /* ---------- surveys ---------- */
  const SV_KO = { shown: { yes: '보여 드림', not_yet: '아직', no_pcp: '주치의 없음' }, reaction: { used: '노트로 결정', read: '참고', not_read: '안 봄', unknown: '모름' }, new_info: { yes: '있음', no: '없음', unknown: '모름' }, followup: { done: '받음', scheduled: '예약', none: '없음', unknown: '모름' } };
  async function surveys() {
    const list = await api('GET', '/api/staff/surveys');
    $('view').innerHTML = `<h1>설문 응답</h1><p class="mut">노트 발송 4주 뒤 설문입니다. 의견란은 암호화해 보관하며, 파일럿이 끝나면 파기됩니다.</p>
      <table class="grid"><thead><tr><th>회원</th><th>응답</th><th>노트 전달</th><th>방문 월</th><th>주치의 반응</th><th>새 정보</th><th>추가 검사</th><th>도움</th><th>의견</th></tr></thead><tbody>
      ${list.map(s => { const a = s.answers || {}; return `<tr><td>${esc(s.member)}</td><td>${fmt(s.at)}</td><td>${esc(SV_KO.shown[a.shown] || '')}</td><td>${esc(a.visit || '')}</td><td>${esc(SV_KO.reaction[a.reaction] || '')}</td><td>${esc(SV_KO.new_info[a.new_info] || '')}</td><td>${esc(SV_KO.followup[a.followup] || '')}</td><td>${esc(a.helpful || '')}</td><td>${esc(a.comment || '')}</td></tr>`; }).join('') || '<tr><td colspan="9" class="mut">아직 응답이 없습니다.</td></tr>'}</tbody></table>`;
  }

  /* ---------- metrics ---------- */
  async function metrics() {
    const f = await api('GET', '/api/metrics/funnel'), p = f.pilot, a = f.accuracy;
    const v = (x, unit) => x == null ? '-' : x + (unit || '');
    const kpi = (label, val, sub) => `<div class="kpi"><b>${val}</b><span>${esc(label)}</span>${sub ? `<br><span>${esc(sub)}</span>` : ''}</div>`;
    $('view').innerHTML = `<h1>파일럿 지표</h1><p class="mut">가명 회원 번호, 시각, 숫자로만 계산합니다. 건강정보와 이름은 들어가지 않으므로 외부 보고에 그대로 쓸 수 있습니다.</p>
      <div class="kpis">${kpi('등록', f.members)}${kpi('결과지 보유율 (동의 대비 업로드)', v(p.uploadRate, '%'))}${kpi('노트 발송률 (업로드 대비)', v(p.releaseRate, '%'))}${kpi('주치의 전달률 (발송 대비)', v(p.pcpRate, '%'))}
        ${kpi('추적 검사 완료율 (발송 대비)', v(p.followupRate, '%'))}${kpi('주치의가 몰랐던 내용 (설문)', v(p.newToPcpRate, '%'))}${kpi('검토 시간 중앙값', v(p.reviewMinutesMedian, '분'))}${kpi('결과지당 AI 비용', p.costPerReportUsd == null ? '-' : '$' + p.costPerReportUsd)}
        ${kpi('판독 수정 비율 (실제 양식 정확도)', v(a.rowsCorrectedPct, '%'), `${a.rowsChecked}행 중 수치 ${a.corrected.numeric}, 양성/음성 ${a.corrected.polarity}, 판독 문장 ${a.corrected.reading}`)}${kpi('번역 수정', `${a.translationsRewritten}/${a.translationsChecked}`)}
        ${kpi('결과지당 표시 항목', v(p.flaggedPerReport))}${kpi('엔진 내부 항목 (참고)', v(p.internalItemsPerReport), '회원에게 나가지 않음')}</div>
      <table class="grid"><thead><tr><th>단계</th><th>인원</th><th>이전 단계 대비</th><th>시작 대비</th><th>이전 단계에서 걸린 시간 (중앙값)</th></tr></thead><tbody>
      ${f.steps.map(s => `<tr><td>${esc(s.ko)}</td><td>${s.n}</td><td>${s.fromPrev == null ? '' : s.fromPrev + '%'}</td><td>${s.fromStart == null ? '' : s.fromStart + '%'}</td><td>${s.medianHoursFromPrev == null ? '' : s.medianHoursFromPrev < 48 ? s.medianHoursFromPrev + '시간' : Math.round(s.medianHoursFromPrev / 24 * 10) / 10 + '일'}</td></tr>`).join('')}</tbody></table>
      <div class="card"><p>설문 ${f.survey.answered}건: 주치의에게 보여 드림 ${f.survey.shownToPcp}, 아직 ${f.survey.notYet}, 주치의 없음 ${f.survey.noPcp} | 주치의가 노트로 결정 ${f.survey.pcpUsedNote}, 참고 ${f.survey.pcpReadNote} | 도움 평균 ${v(f.survey.helpfulAvg)}점</p>
      <p class="mut">판독 ${f.review.read}건 중 게이트가 자동 발송했을 건 ${f.review.wouldAuto}건 | 도움 요청 ${f.side.help_requested}, 판독 실패 ${f.side.read_failed}, 동의 철회 ${f.side.withdraw}, 원본 파기 ${f.side.originals_erased} | 등록부터 주치의 방문까지 중앙값 ${v(f.endToEndMedianDays, '일')}</p></div>
      ${ME.role !== 'coordinator' ? '<button class="btn sec small" id="csv">CSV 내려받기</button>' : ''}`;
    if ($('csv')) $('csv').onclick = async () => { const b = await api('GET', '/api/metrics/funnel.csv', null, true); const x = document.createElement('a'); x.href = URL.createObjectURL(b); x.download = 'ansim_pilot_funnel.csv'; x.click(); };
  }

  /* ---------- codes ---------- */
  async function codes(filter) {
    filter = filter || 'pending';
    const c = await api('GET', '/api/codes');
    const rows = c.codes.filter(x => filter === 'all' || x.status === filter);
    const counts = ['pending', 'approved', 'rejected'].map(s => [s, c.codes.filter(x => x.status === s).length]);
    const KO = { pending: '승인 대기', approved: '승인', rejected: '반려', all: '전체' };
    $('view').innerHTML = `<h1>코드 승인</h1><p class="mut">노트에 참고용으로 붙는 LOINC와 ICD-10-CM 코드입니다. 승인 전 코드는 노트에 * 로 표시됩니다. 자문의가 CMS ICD-10-CM 코드 파일과 LOINC 공식 이름으로 확인한 뒤 승인합니다.</p>
      <nav class="tabs" id="cf">${['pending', 'approved', 'rejected', 'all'].map(s => `<button data-f="${s}" class="${s === filter ? 'on' : ''}">${KO[s]} ${s === 'all' ? c.codes.length : counts.find(x => x[0] === s)[1]}</button>`).join('')}</nav>
      <table class="grid"><thead><tr><th>체계</th><th>코드</th><th>쓰이는 곳</th><th>출처</th><th>메모</th><th>상태</th><th></th></tr></thead><tbody>
      ${rows.map(x => `<tr><td>${esc(x.system)}</td><td><b>${esc(x.code)}</b></td><td>${esc(x.context || '')}</td><td class="mut">${esc((x.from || []).join(', '))}</td>
        <td><input type="text" data-note="${esc(x.system)}|${esc(x.code)}" value="${esc(x.note || '')}"></td><td>${esc(KO[x.status] || x.status)}${x.reviewer ? `<br><span class="mut">${esc(x.reviewer)}</span>` : ''}</td>
        <td><button class="btn small" data-d="approved" data-k="${esc(x.system)}|${esc(x.code)}">승인</button><button class="btn sec small" data-d="rejected" data-k="${esc(x.system)}|${esc(x.code)}">반려</button></td></tr>`).join('')}
      </tbody></table>
      <h2>소견 사전 (엔진이 코드를 붙이지 않는 판독 문장)</h2><table class="grid"><thead><tr><th>id</th><th>대상</th><th>문장 패턴</th><th>코드</th><th>이름</th></tr></thead><tbody>
      ${c.lexicon.map(e => `<tr><td>${esc(e.id)}</td><td>${esc((e.keys || ['결과 이름']).join(', '))}</td><td class="mut">${esc(e.match)}</td><td>${esc(e.icd || e.loinc)}</td><td>${esc(e.display)}</td></tr>`).join('')}</tbody></table>`;
    $('cf').onclick = e => { const b = e.target.closest('button'); if (b) go('codes', b.dataset.f); };
    $('view').querySelectorAll('button[data-d]').forEach(b => b.onclick = async () => {
      const [system, code] = b.dataset.k.split('|'), note = ($('view').querySelector(`input[data-note="${b.dataset.k}"]`) || {}).value || '';
      try { await api('POST', '/api/codes/decide', { system, code, status: b.dataset.d, note }); go('codes', filter); } catch (e) { alert(say(e)); }
    });
  }

  /* ---------- audit ---------- */
  async function audit() {
    const a = await api('GET', '/api/admin/audit');
    $('view').innerHTML = `<h1>접근 기록</h1><div class="card">${a.verify.ok ? `<span class="pill">해시 체인 정상</span> ${a.verify.checked}건 확인, 마지막 해시 <code>${esc(a.verify.head.slice(0, 16))}</code>` : `<span class="pill bad">해시 체인 손상</span> ${a.verify.brokenAt}번째 기록부터 맞지 않습니다`}</div>
      <h2>담당자 계정</h2><table class="grid"><thead><tr><th>id</th><th>이름</th><th>역할</th><th>인증 앱</th><th>만든 날</th><th>상태</th></tr></thead><tbody>${a.staff.map(s => `<tr><td>${esc(s.id)}</td><td>${esc(s.name)}</td><td>${esc(ROLE_KO[s.role] || s.role)}</td><td>${s.totp ? '등록' : '<span class="tag b">없음</span>'}</td><td>${fmt(s.created_at)}</td><td>${s.disabled_at ? '중지' : '사용'}</td></tr>`).join('')}</tbody></table>
      <h2>최근 기록</h2><table class="grid"><thead><tr><th>#</th><th>시각</th><th>누가</th><th>역할</th><th>무엇을</th><th>대상</th></tr></thead><tbody>
      ${a.recent.map(r => `<tr><td>${r.seq}</td><td>${fmt(r.at)}</td><td>${esc(r.actor)}</td><td>${esc(r.role || '')}</td><td>${esc(r.action)}</td><td>${esc(r.target || '')}</td></tr>`).join('')}</tbody></table>`;
  }

  enter();
})();
