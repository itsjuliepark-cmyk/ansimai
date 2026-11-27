/* ============================================================ console: shell and data */
const PROG = {
  hbv: { n: { ko: 'B형간염', en: 'Hepatitis B' }, d: { ko: '검사, 진료 재연결, 간암 감시, 예방접종', en: 'Screen, re-link, surveillance, vaccinate' }, ids: ['hbv_screen', 'hbv_relink', 'hcc_surv', 'hbv_family', 'hbv_vaccine', 'hbv_complete'], std: ['hbv_once'] },
  stomach: { n: { ko: '위', en: 'Stomach' }, d: { ko: '헬리코박터, 장상피화생, 내시경', en: 'H. pylori, metaplasia staging, endoscopy' }, ids: ['hp_test', 'hp_treat', 'hp_confirm', 'gim_egd', 'atrophy_egd', 'egd_screen', 'gi_neoplasia', 'gc_genetics', 'egd_report', 'gi_alarm'], std: [] },
  tb: { n: { ko: '결핵', en: 'Tuberculosis' }, d: { ko: '잠복결핵 검사와 치료', en: 'Latent TB test and treatment' }, ids: ['igra', 'ltbi_tx', 'tb_symptoms'], std: [] },
  metabolic: { n: { ko: '당뇨와 심혈관', en: 'Diabetes and heart' }, d: { ko: '아시아인 BMI 23 기준, 스타틴, 지방간', en: 'Asian BMI 23 rule, statins, liver fat' }, ids: ['predm', 'dm_screen', 'dm_confirm', 'statin', 'statin_discuss', 'ldl190', 'lpa', 'fib4_mid', 'fib4_high', 'fib4_calc', 'ckd', 'bp_high', 'bp_confirm', 'lipid_panel'], std: ['dm', 'statin'] },
  cancer: { n: { ko: '표준 암 검진', en: 'Standard cancer screening' }, d: { ko: '대장, 유방, 자궁경부, 폐', en: 'Colon, breast, cervix, lung' }, ids: ['crc_due', 'colo_followon', 'mammo_due', 'mammo_short', 'mammo_add', 'mammo_biopsy', 'mammo_us_only', 'cervix_due', 'cervix_catchup', 'cervix_abn', 'ldct', 'brca', 'lynch'], std: ['crc', 'mammo', 'cervix', 'ldct'] },
  other: { n: { ko: '그 밖의 출생국 위험', en: 'Other birth-country risks' }, d: { ko: '간흡충, 샤가스병, 비인두암, 비흡연 폐암', en: 'Liver fluke, Chagas, NPC, never-smoker lung' }, ids: ['fluke', 'chagas', 'npc', 'ldct_tw'], std: [] }
};
function progOf(id) { for (const k in PROG) if (PROG[k].ids.includes(id)) return k; return null; }
const NAV = [
  [{ ko: '운영', en: 'Operations' }, [['overview', 'home', { ko: '개요', en: 'Overview' }], ['worklist', 'list', { ko: '연락 목록', en: 'Worklist' }], ['loop', 'cal', { ko: '예약과 결과 추적', en: 'Booking and follow-through' }]]],
  [{ ko: '데이터와 정확도', en: 'Data and accuracy' }, [['plandata', 'db', { ko: '보험사 데이터와 질문', en: 'Plan data and questions' }], ['targeting', 'target', { ko: '누구부터 연락할지', en: 'Who to call first' }], ['learning', 'loop', { ko: '결과로 학습', en: 'Learning loop' }]]],
  [{ ko: '근거', en: 'Evidence' }, [['compare', 'scale', { ko: '표준 안내와 비교', en: 'Standard vs Ansim AI' }], ['rules', 'book', { ko: '위험 모델과 근거', en: 'Risk model and evidence' }], ['params', 'sliders', { ko: '기준값 조정', en: 'Thresholds' }]]]
];
function renderSide() {
  const cur = S.csec === 'member' ? 'worklist' : S.csec;
  $('#side').innerHTML = `<div class="org"><span class="av">PH</span><div><b>Pacific Hanbit Medical Group</b><span>${t('안심 케어 파일럿', 'Ansim Care pilot')}</span></div></div><nav aria-label="${t('콘솔 메뉴', 'Console')}">${NAV.map(([g, items]) => `<div class="grp">${esc(tx(g))}</div>${items.map(([k, icn, n]) => `<button data-act="csec" data-v="${k}" aria-current="${cur === k ? 'page' : 'false'}">${ic(icn)}${esc(tx(n))}</button>`).join('')}`).join('')}</nav><div class="foot">${t('가상의 의료그룹과 합성 회원 4,000명이에요. 모든 수치는 예시예요.', 'A fictional medical group with 4,000 synthetic members. All figures are illustrative.')}</div>`;
  if (window.innerWidth <= 900) { const cb = $('#side nav [aria-current=page]'); if (cb) cb.scrollIntoView({ inline: 'center', block: 'nearest' }); }
}
function buildCohort(done) {
  const ms = CO.generate(A, 4000, 7), res = new Array(ms.length); let i = 0;
  const step = () => {
    const end = Math.min(ms.length, i + 250);
    for (; i < end; i++) res[i] = A.evaluate(ms[i], { asOf: AS_OF, params: S.params });
    const el = $('#cload'); if (el) el.textContent = t(`합성 회원 ${fmt(ms.length)}명을 엔진에 넣는 중: ${fmt(i)}`, `Running ${fmt(ms.length)} synthetic members through the engine: ${fmt(i)}`);
    if (i < ms.length) setTimeout(step, 0); else { S.cohort = ms; S.res = res; CO.assignTruth(A, ms, res, 99); aggregate(); done && done(); }
  };
  step();
}
function aggregate() {
  const ms = S.cohort, R = S.res, n = ms.length;
  const per = {}; for (const k in PROG) per[k] = { same: 0, gap: 0, std: 0 };
  const cnt = { nowGap: 0, intakeGap: 0, urgent: 0, hbvCare: 0, stomachNow: 0, colE: 0, bcsE: 0, dup: 0, deesc: 0, hbvScreen: 0, dmBmi: 0, mdpp: 0, igraPri: 0 };
  let hbvExp = 0, ltbiExp = 0; const byC = {};
  R.forEach((r, k) => {
    const m = ms[k], c = byC[m.country] = byC[m.country] || { n: 0, nowGap: 0, prog: {} }; c.n++;
    const f = {};
    for (const it of r.items) {
      const pg = progOf(it.id), gap = GAP.has(it.diff);
      if (ACT.has(it.tier) && pg) { if (gap) per[pg].gap++; else per[pg].same++; }
      if ((it.tier === 'now' || it.tier === 'urgent') && gap) { f.nowGap = 1; if (pg) c.prog[pg] = (c.prog[pg] || 0) + 1; }
      if (it.tier === 'urgent') f.urgent = 1;
      if ((it.id === 'hbv_relink' && it.tier === 'now') || (it.id === 'hcc_surv' && it.tier !== 'routine')) f.hbvCare = 1;
      if (['hp_treat', 'hp_test', 'hp_confirm', 'gim_egd', 'gi_neoplasia'].includes(it.id) && it.tier === 'now') f.stomachNow = 1;
      if (it.hedis === 'COL-E' && it.tier === 'done' && it.diff === 'avoided') cnt.colE++;
      if (it.hedis === 'BCS-E' && it.tier === 'done' && it.diff === 'avoided') cnt.bcsE++;
      if (it.diff === 'avoided') cnt.dup++;
      if (it.diff === 'deescalate') cnt.deesc++;
      if (it.id === 'hbv_screen') { cnt.hbvScreen++; hbvExp += r.risk.hbv ? r.risk.hbv.prior : 0; }
      if ((it.id === 'predm' || it.id === 'dm_screen') && it.diff === 'added') f.dmBmi = 1;
      if (it.id === 'predm' && /prevention/.test(it.title.en)) cnt.mdpp++;
      if (it.id === 'igra') { ltbiExp += r.risk.ltbi ? r.risk.ltbi.prior : 0; if (it.tier === 'next') cnt.igraPri++; }
    }
    for (const s of r.standard) if (s.tier !== 'done' && s.tier !== 'info') for (const pk in PROG) if (PROG[pk].std.includes(s.key)) per[pk].std++;
    for (const key of ['nowGap', 'urgent', 'hbvCare', 'stomachNow', 'dmBmi']) if (f[key]) cnt[key]++;
    if (f.nowGap) c.nowGap++;
    if (f.nowGap && m.status === 'intake') cnt.intakeGap++;
  });
  S.agg = Object.assign({ n, per, byC, hbvExp, ltbiExp, intake: ms.filter(m => m.status === 'intake').length, reached: ms.filter(m => m.status !== 'not_reached').length }, cnt);
}
function pageHead(h, p, right) { return `<div class="ph1"><div><h1>${h}</h1>${p ? `<p>${p}</p>` : ''}</div>${right || ''}</div>`; }
function renderConsole() {
  renderSide();
  const m = $('#cmain');
  if (!S.res) { m.innerHTML = `<div class="loading" id="cload">${t('합성 회원을 준비하는 중', 'Preparing synthetic cohort')}</div>`; buildCohort(renderConsole); return; }
  const V = { overview: overviewHTML, worklist: worklistHTML, loop: loopHTML, member: memberHTML, compare: compareHTML, rules: rulesHTML, params: paramsHTML, targeting: targetingHTML };
  if (S.csec === 'plandata') { m.innerHTML = `<div class="loading">${t('데이터 조합마다 문진을 다시 돌리는 중', 'Re-running the intake for each data combination')}</div>`; setTimeout(() => { if (S.csec === 'plandata') { m.innerHTML = planDataHTML(); } }, 20); return; }
  if (S.csec === 'learning') { m.innerHTML = learningHTML(); if (!S.learn || S.learn.frac !== S.learnFrac) runLearning(); return; }
  m.innerHTML = (V[S.csec] || overviewHTML)();
}

/* ============================================================ overview */
function overviewHTML() {
  const a = S.agg, n = a.n;
  const rows = Object.keys(PROG).map(k => Object.assign({ k }, PROG[k], a.per[k]));
  const mx = Math.max(...rows.map(r => Math.max(r.same + r.gap, r.std))) || 1;
  const w = v => (v / mx * 100).toFixed(1);
  const cs = Object.entries(a.byC).sort((x, y) => y[1].n - x[1].n);
  const funnel = [[t('해외 출생 가능성으로 찾은 회원', 'Likely foreign-born members found'), n], [t('전화나 문자로 연락됨', 'Reached by phone or text'), a.reached], [t('모국어 문진 완료', 'Completed native-language intake'), a.intake], [t('문진 완료, 표준이 놓친 지금 조치 있음', 'Intake done, with a now-step standard misses'), a.intakeGap]];
  return pageHead(t('개요', 'Overview'), t(`합성 회원 ${fmt(n)}명을 회원 앱과 같은 엔진으로 돌린 결과예요. 표준 안내는 나이와 성별, 미국 청구만 보는 일반적인 갭 관리 프로그램이에요.`, `${fmt(n)} synthetic members run through the same engine as the member app. "Standard" is a typical gap-closure program that sees only age, sex and US claims.`)) +
  `<div class="stats">
    <div class="stat hero"><b>${fmt(a.nowGap)}</b><div class="l">${t('지금 조치가 필요한데 표준 안내가 놓치는 회원', 'Members needing a step now that standard outreach misses')}</div><div class="s">${t(`전체의 ${Math.round(a.nowGap / n * 100)}%`, `${Math.round(a.nowGap / n * 100)}% of members`)}</div></div>
    <div class="stat"><b>${fmt(Math.round(a.hbvExp))}</b><div class="l">${t('아직 모르는 B형간염 보균자 예상', 'Undiagnosed hepatitis B carriers expected')}</div><div class="s">${t(`검사 대상 ${fmt(a.hbvScreen)}명의 확률 합`, `Sum of probabilities over ${fmt(a.hbvScreen)} to screen`)}</div></div>
    <div class="stat"><b>${fmt(a.hbvCare)}</b><div class="l">${t('진료가 끊긴 B형간염 보균자', 'Known carriers out of care')}</div><div class="s">${t('또는 초음파를 1년 간격으로 받는 경우', 'or on yearly instead of 6-month ultrasound')}</div></div>
    <div class="stat"><b>${fmt(a.stomachNow)}</b><div class="l">${t('위 관련 지금 조치', 'Stomach steps due now')}</div><div class="s">${t('헬리코박터 치료, 장상피화생 단계 확인', 'Treat H. pylori, stage metaplasia')}</div></div>
    <div class="stat"><b>${fmt(a.dup)}</b><div class="l">${t('막은 중복 검사', 'Repeat tests avoided')}</div><div class="s">${t('한국 결과로 이미 확인된 검사', 'Already done in Korea')}</div></div>
  </div>
  <div class="g75">
    <section class="panel"><div class="panel-h"><div><h2>${t('프로그램별로 표준 안내가 놓치는 부분', 'Where standard outreach falls short, by program')}</h2><p>${t('막대는 안심 AI가 보내는 조치 수, 검은 눈금은 표준 안내가 보내는 수예요.', 'Bars are Ansim AI actions; the black tick is what standard outreach sends.')}</p></div></div>
    ${rows.map(r => `<div class="hb"><div class="lab">${esc(tx(r.n))}<small>${esc(tx(r.d))}</small></div><div class="trk"><div class="seg a" style="left:0;width:${w(r.same)}%"></div><div class="seg b" style="left:${w(r.same)}%;width:${w(r.gap)}%"></div>${r.std ? `<div class="std" style="left:calc(${w(r.std)}% - 1px)" title="${t('표준', 'Standard')} ${fmt(r.std)}"></div>` : ''}</div><div class="val num">${fmt(r.same + r.gap)}</div></div>`).join('')}
    <div class="keyrow"><span><i style="background:var(--line-2)"></i>${t('표준과 같음', 'Same as standard')}</span><span><i style="background:var(--brand-600)"></i>${t('표준에 없거나 늦음', 'Missing or late in standard')}</span><span><i style="background:var(--ink-1);width:3px"></i>${t('표준 안내 수', 'Standard count')}</span></div></section>
    <section class="panel"><div class="panel-h"><div><h2>${t('출생국별 지금 놓치는 비율', 'Now-step gaps by birth country')}</h2><p>${t('표준이 놓친 지금 조치가 있는 회원의 비율이에요.', 'Share of members with a now-step that standard misses.')}</p></div></div>
    ${cs.map(([c, v]) => `<div class="hb"><div class="lab">${esc(cname(c))}<small>${t(`${fmt(v.n)}명`, `${fmt(v.n)} members`)}</small></div><div class="trk"><div class="seg b" style="left:0;width:${(v.nowGap / v.n * 100).toFixed(1)}%"></div></div><div class="val num">${Math.round(v.nowGap / v.n * 100)}%</div></div>`).join('')}</section>
  </div>
  <div class="g57">
    <section class="panel"><div class="panel-h"><div><h2>${t('파일럿 90일 목표', 'Pilot targets at 90 days')}</h2><p>${t('결과가 아닌 파일럿 목표치예요.', 'Illustrative targets, not results.')}</p></div></div><div class="funnel">${funnel.map(([lab, v]) => `<div class="st"><div><div class="fb" style="width:${Math.max(30, v / n * 100).toFixed(1)}%">${esc(lab)}</div></div><div class="v">${fmt(v)}</div></div>`).join('')}</div></section>
    <section class="panel"><div class="panel-h"><div><h2>${t('먼저 연락할 회원', 'Call first')}</h2><p>${t('긴급도와 예상 효과 순이에요.', 'Ranked by urgency and expected yield.')}</p></div><button class="btn sec sm" data-act="csec" data-v="worklist">${t('전체 목록', 'Full worklist')}${ic('chevR', 'sm')}</button></div>${worklistTable(topMembers(6), true)}</section>
  </div>`;
}

/* ============================================================ worklist */
const SORTS = {
  score: { n: { ko: '우선순위', en: 'Priority' }, f: i => S.res[i].summary.riskIndex },
  hbv: { n: { ko: 'B형간염 확률', en: 'Hepatitis B probability' }, f: i => { const R = S.res[i].risk.hbv; return R && !R.known ? R.prior : -1; } },
  gc: { n: { ko: '위암 위험', en: 'Stomach cancer risk' }, f: i => (S.res[i].risk.gc ? S.res[i].risk.gc.rate : -1) },
  ltbi: { n: { ko: '잠복결핵 확률', en: 'Latent TB probability' }, f: i => { const R = S.res[i].risk.ltbi; return R && !R.known ? R.prior : -1; } }
};
const STATUS = { not_reached: { ko: '연락 전', en: 'Not reached', c: 'done' }, contacted: { ko: '연락함', en: 'Contacted', c: 'now' }, intake: { ko: '문진 완료', en: 'Intake done', c: 'next' } };
function topMembers(k, list) { const idx = (list || S.res.map((_, i) => i)).slice(), f = (SORTS[S.sort] || SORTS.score).f; idx.sort((a, b) => f(b) - f(a)); return idx.slice(0, k); }
function pbar(v) { return v == null ? '<span class="muted">-</span>' : `<span class="pbar"><span class="bar"><i style="width:${Math.min(100, v * 100 * (v < 0.1 ? 4 : 1)).toFixed(0)}%"></i></span>${pct1(v)}</span>`; }
function worklistTable(idxs, compact) {
  const mx = Math.max(...idxs.map(i => S.res[i].summary.riskIndex), 1);
  return `<div class="tw"><table class="tbl"><thead><tr><th>${t('우선순위', 'Priority')}</th><th>${t('회원', 'Member')}</th><th>${t('출생', 'Born')}</th><th>${t('주요 조치', 'Top actions')}</th>${compact ? '' : `<th class="r">${t('표준이 놓친 것', 'Missed')}</th><th class="r">${t('B형간염', 'Hep B')}</th><th class="r">${t('잠복결핵', 'Latent TB')}</th><th class="r">${t('위암 /10만', 'Stomach /100k')}</th><th>${t('상태', 'Status')}</th>`}</tr></thead><tbody>${idxs.map(i => {
    const m = S.cohort[i], r = S.res[i], R = r.risk || {};
    const top = r.items.filter(x => ACT.has(x.tier)).slice(0, 2);
    const gaps = r.items.filter(x => ACT.has(x.tier) && GAP.has(x.diff) && x.tier !== 'routine').length;
    const stt = STATUS[m.status];
    return `<tr class="click" tabindex="0" data-act="open" data-v="${i}"><td><span class="score"><span class="bar"><i style="width:${(r.summary.riskIndex / mx * 100).toFixed(0)}%"></i></span>${r.summary.riskIndex}</span></td><td><div class="nm">${esc(m.name)}</div><div class="sub">${m.id}, ${r.profile.age}${t(m.sex === 'F' ? '세 여성' : '세 남성', m.sex)}</div></td><td>${esc(cname(m.country))}<div class="sub">${m.birthYear}</div></td><td><div class="acts">${top.map(x => `<div><span class="dot ${x.tier}"></span><span>${esc(tx(x.title))}</span></div>`).join('')}</div></td>${compact ? '' : `<td class="r num">${gaps}</td><td class="r">${pbar(R.hbv && !R.hbv.known ? R.hbv.prior : null)}</td><td class="r">${pbar(R.ltbi && !R.ltbi.known ? R.ltbi.prior : null)}</td><td class="r num">${R.gc ? Math.round(R.gc.rate) : '-'}</td><td><span class="status"><span class="dot ${stt.c}"></span>${esc(tx(stt))}</span></td>`}</tr>`;
  }).join('')}</tbody></table></div>`;
}
function worklistHTML() {
  const f = S.filt;
  let idx = S.res.map((_, i) => i).filter(i => {
    const m = S.cohort[i], r = S.res[i];
    if (f.c !== 'all' && m.country !== f.c) return false;
    if (f.g !== 'all' && !r.items.some(x => ACT.has(x.tier) && progOf(x.id) === f.g && GAP.has(x.diff))) return false;
    if (f.t !== 'all' && !r.items.some(x => x.tier === f.t)) return false;
    if (f.q && !(m.name.toLowerCase().includes(f.q.toLowerCase()) || m.id.toLowerCase().includes(f.q.toLowerCase()))) return false;
    return true;
  });
  const total = idx.length; idx = topMembers(total, idx);
  const pages = Math.max(1, Math.ceil(total / 20)); if (S.page >= pages) S.page = 0;
  const show = idx.slice(S.page * 20, S.page * 20 + 20);
  return pageHead(t('연락 목록', 'Worklist'), t('긴급도와 예상 효과 순으로 정렬돼요. 한 가지 확률로 정렬하면 캠페인 대상을 바로 뽑을 수 있어요. 회원을 누르면 작동한 규칙과 주치의 요청서가 보여요.', 'Ranked by urgency and expected yield, or by a single probability to build a campaign. Open a member to see every rule that fired and the doctor request.')) +
  `<div class="toolbar"><label class="search">${ic('search', 'sm')}<input id="f-q" class="inp" placeholder="${t('이름이나 ID 검색', 'Search name or ID')}" value="${esc(f.q)}" aria-label="${t('검색', 'Search')}"></label>
  <select id="f-c" class="inp" aria-label="${t('출생국', 'Birth country')}"><option value="all">${t('모든 출생국', 'All countries')}</option>${Object.keys(S.agg.byC).map(c => `<option value="${c}" ${f.c === c ? 'selected' : ''}>${esc(cname(c))}</option>`).join('')}</select>
  <select id="f-g" class="inp" aria-label="${t('프로그램', 'Program')}"><option value="all">${t('모든 프로그램', 'All programs')}</option>${Object.keys(PROG).map(k => `<option value="${k}" ${f.g === k ? 'selected' : ''}>${esc(tx(PROG[k].n))}</option>`).join('')}</select>
  <select id="f-t" class="inp" aria-label="${t('긴급도', 'Tier')}"><option value="all">${t('모든 긴급도', 'Any tier')}</option>${['urgent', 'now', 'next'].map(x => `<option value="${x}" ${f.t === x ? 'selected' : ''}>${esc(tierS(x))}</option>`).join('')}</select>
  <span class="sp"></span><select id="f-s" class="inp" aria-label="${t('정렬', 'Sort')}">${Object.entries(SORTS).map(([k, s]) => `<option value="${k}" ${S.sort === k ? 'selected' : ''}>${t('정렬: ', 'Sort: ')}${esc(tx(s.n))}</option>`).join('')}</select></div>
  ${worklistTable(show, false)}
  <div class="pager"><span>${t(`${fmt(total)}명 중 ${fmt(S.page * 20 + 1)}~${fmt(Math.min(total, S.page * 20 + 20))}`, `${fmt(S.page * 20 + 1)} to ${fmt(Math.min(total, S.page * 20 + 20))} of ${fmt(total)}`)}</span><button class="btn sec sm" data-act="pg" data-v="-1" ${S.page === 0 ? 'disabled' : ''}>${ic('chevL', 'sm')}${t('이전', 'Previous')}</button><button class="btn sec sm" data-act="pg" data-v="1" ${S.page >= pages - 1 ? 'disabled' : ''}>${t('다음', 'Next')}${ic('chevR', 'sm')}</button></div>`;
}

/* ============================================================ member detail */
function memberHTML() {
  const i = S.sel; if (i == null) { S.csec = 'worklist'; return worklistHTML(); }
  const m = S.cohort[i], r = S.res[i], a = m.answers, R = r.risk || {};
  const fh = (a.fh || []).filter(x => x !== 'none').map(v => tx(A.FH_OPTIONS.find(o => o.v === v) || {})).join(', ');
  const ini = m.name.split(',')[0].slice(0, 1) + (m.name.split(', ')[1] || '').slice(0, 1);
  const metas = [`${cname(m.country)}, ${m.birthYear}`, t(`${m.arrivalYear}년 이주`, `In the US since ${m.arrivalYear}`), t(`${r.profile.age}세 ${m.sex === 'F' ? '여성' : '남성'}`, `${m.sex === 'F' ? 'Female' : 'Male'}, ${r.profile.age}`), m.plan === 'MA' ? t('메디케어 어드밴티지', 'Medicare Advantage') : t('직장 보험', 'Employer plan'), fh ? t(`가족력: ${fh}`, `Family: ${fh}`) : t('가족력 없음', 'No family history'), m.rawRecord ? t('한국 결과지 있음', 'Korean report on file') : t('한국 결과지 없음', 'No Korean report')];
  const tabs = [['plan', t('안내와 요청서', 'Plan and doctor request')], ['risk', t('위험 지도', 'Risk map')], ['trace', t('규칙 기록', 'Rule trace')], ['std', t('표준 안내와 비교', 'Versus standard')]];
  let body = '';
  if (S.mtab === 'plan') body = r.items.map(it => `<div class="mi"><div class="top">${tierChip(it.tier)}<h4>${esc(tx(it.title))}</h4>${GAP.has(it.diff) ? `<span class="seal sm" title="${esc(tx(DIFFS[it.diff]))}">${SEAL()}</span>` : it.diff === 'avoided' || it.diff === 'deescalate' ? `<span class="badge b-gray">${esc(tx(DIFFS[it.diff]))}</span>` : ''}</div><p class="pcp">${esc(it.pcp)}</p><div class="wy">${it.why.filter(Boolean).map(w => `<span>${srcChip(w.tag)} ${esc(w[S.lang])}</span>`).join('')}</div><div class="cds">${it.icd.length ? 'ICD-10 ' + it.icd.map(c => `<code>${esc(c)}</code>`).join(' ') : ''}${it.tests.length ? ' CPT ' + it.tests.map(x => `<code>${esc(x.cpt)}</code>`).join(' ') : ''}${it.hedis ? ` <code>${it.hedis}</code>` : ''}<span>${it.evidence.map(e => A.EVIDENCE[e]).filter(Boolean).map(e => e.url ? `<a href="${e.url}" target="_blank" rel="noopener">${esc(e.org)} ${e.year}</a>` : `${esc(e.org)} ${e.year}`).join(', ')}</span></div><div class="cds">${t('보장', 'Coverage')}: ${esc(covTxt(it, m.plan))}</div></div>`).join('');
  else if (S.mtab === 'risk') body = `${riskKey()}${riskRowsHTML(r)}`;
  else if (S.mtab === 'trace') body = `<ul class="trace">${r.trace.map(z => `<li class="${z.fired ? 'on' : ''}"><span class="f"></span><b>${esc(z.rule)}</b><span>${esc(z.note)}</span></li>`).join('')}</ul>`;
  else body = `<div class="tw"><table class="tbl"><thead><tr><th>${t('표준 안내', 'Standard outreach')}</th><th>${t('표준 단계', 'Standard tier')}</th><th>${t('안심', 'Ansim AI')}</th></tr></thead><tbody>${r.standard.map(s => { const it = r.items.find(x => x.id === s.ansimId); return `<tr><td>${esc(tx(s.title))}<div class="sub">${esc(tx(s.note))}</div></td><td>${tierChip(s.tier)}</td><td>${it ? `${tierChip(it.tier)} <span>${esc(tx(it.title))}</span>` : '<span class="muted">-</span>'}</td></tr>`; }).join('')}</tbody></table></div>`;
  return `<button class="crumb" data-act="csec" data-v="worklist">${ic('chevL', 'sm')}${t('연락 목록', 'Worklist')}</button>
  <div class="ph1"><div class="mhead"><span class="avatar">${esc(ini)}</span><div><h1>${esc(m.name)}</h1><div class="metas">${metas.map(x => `<span>${esc(x)}</span>`).join('')}</div></div></div></div>
  <div class="stats"><div class="stat"><b>${r.summary.riskIndex}</b><div class="l">${t('우선순위 점수', 'Priority score')}</div></div><div class="stat"><b>${r.summary.gaps}</b><div class="l">${t('표준 안내가 놓친 조치', 'Steps standard misses')}</div></div>${R.gc ? `<div class="stat"><b>${Math.round(R.gc.rate)}<small>/10${t('만', '0k')}</small></b><div class="l">${t('연간 위암 위험', 'Annual stomach cancer risk')}</div><div class="s">${t(`미국 출생 백인의 ${Math.round(R.gc.vsUS)}배`, `${Math.round(R.gc.vsUS)} times US-born White`)}</div></div>` : ''}${R.hbv ? `<div class="stat"><b>${R.hbv.known ? (r.profile.hbvState === 'chronic' ? t('보균', 'Carrier') : t('확인됨', 'Known')) : pct1(R.hbv.prior)}</b><div class="l">${R.hbv.known ? t('B형간염 상태', 'Hepatitis B status') : t('B형간염 보균 확률', 'Hepatitis B probability')}</div></div>` : ''}${R.ltbi ? `<div class="stat"><b>${pct1(R.ltbi.prior)}</b><div class="l">${t('잠복결핵 확률', 'Latent TB probability')}</div><div class="s">${t(`노출 ${R.ltbi.years}년`, `${R.ltbi.years} years of exposure`)}</div></div>` : ''}</div>
  <section class="panel" style="margin-top:16px;padding-top:4px"><div class="tabs" role="tablist" style="margin:0 -22px 16px;padding:0 10px">${tabs.map(([k, n]) => `<button role="tab" data-act="mtab" data-v="${k}" aria-selected="${S.mtab === k}">${esc(n)}</button>`).join('')}</div>${body}</section>`;
}
