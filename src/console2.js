/* ============================================================ plan data in, questions out */
const PD_STEPS = [
  ['none', { ko: '데이터 없음', en: 'No data' }, {}],
  ['elig', { ko: '가입 정보만', en: 'Eligibility' }, { elig: 1 }],
  ['med', { ko: '+ 의료 청구', en: '+ Medical claims' }, { elig: 1, medical: 1 }],
  ['rx', { ko: '+ 약국 청구', en: '+ Pharmacy' }, { elig: 1, medical: 1, pharmacy: 1 }],
  ['lab', { ko: '+ 검사 결과', en: '+ Lab feed' }, { elig: 1, medical: 1, pharmacy: 1, labs: 1 }],
  ['rep', { ko: '+ 한국 결과지', en: '+ Korean report' }, { elig: 1, medical: 1, pharmacy: 1, labs: 1, report: 1 }],
  ['repo', { ko: '결과지만, 보험사 데이터 없음', en: 'Report only, no plan data' }, { report: 1 }]
];
const PD_SRC = [
  ['elig', 'idcard', { ko: '가입 정보', en: 'Eligibility file' }, { ko: '834 또는 보험사 양식. 생년월일, 성별, 언어, 선택 항목인 인종', en: '834 or plan layout: DOB, sex, language, optional race' }, f => t(`${Object.keys(f.elig).length}개 항목`, `${Object.keys(f.elig).length} fields`)],
  ['medical', 'receipt', { ko: '의료 청구', en: 'Medical claims' }, { ko: 'CPT와 ICD-10 코드. 검사 결과 값은 없어요', en: 'CPT and ICD-10 codes; no result values' }, f => t(`${f.medical.length}줄`, `${f.medical.length} lines`)],
  ['pharmacy', 'pill', { ko: '약국 청구', en: 'Pharmacy claims' }, { ko: '조제일, 약, 일수', en: 'Fill date, drug, days supplied' }, f => t(`${f.pharmacy.length}건`, `${f.pharmacy.length} fills`)],
  ['labs', 'flask', { ko: '검사 결과 피드', en: 'Lab feed' }, { ko: 'Quest, Labcorp와 따로 계약. 미국 검사만', en: 'Separate Quest or Labcorp contract; US tests only' }, f => t(`${f.labs.length}개 결과`, `${f.labs.length} results`)],
  ['report', 'file', { ko: '한국 결과지', en: 'Korean report' }, { ko: '회원이 직접 올려요. 보험사는 갖고 있지 않아요', en: 'Uploaded by the member; the plan never has it' }, (f, P) => P.rawRecord ? t(`${P.rawRecord.lines.length}개 항목`, `${P.rawRecord.lines.length} lines`) : t('이 회원은 없음', 'none for this member')]
];
const SRC_N = { elig: { ko: '가입 정보', en: 'Eligibility' }, medical: { ko: '의료 청구', en: 'Claims' }, pharmacy: { ko: '약국 청구', en: 'Pharmacy' }, labs: { ko: '검사 결과', en: 'Lab feed' }, report: { ko: '한국 결과지', en: 'Korean report' } };
const CODE = { G0438: ['첫 연례 건강검진 방문', 'Initial annual wellness visit'], G0439: ['연례 건강검진 방문', 'Annual wellness visit'], '80061': ['지질 검사', 'Lipid panel'], '83036': ['당화혈색소', 'Hemoglobin A1c'], '77067': ['선별 유방촬영', 'Screening mammogram'], '76705': ['복부 초음파 (제한)', 'Abdominal ultrasound, limited'], '87517': ['B형간염 바이러스 수치', 'HBV DNA, quantitative'], '80076': ['간 기능 검사', 'Hepatic function panel'], '99396': ['예방 진료 40~64세', 'Preventive visit, 40 to 64'], '45385': ['대장내시경 용종 절제', 'Colonoscopy, snare polypectomy'], '88305': ['조직 병리', 'Surgical pathology'], 'Z00.00': ['일반 건강검진', 'General adult exam'], 'Z68.24': ['BMI 24.0~24.9', 'BMI 24.0 to 24.9'], 'Z68.25': ['BMI 25.0~25.9', 'BMI 25.0 to 25.9'], 'R73.03': ['당뇨 전단계', 'Prediabetes'], 'E78.5': ['고지혈증', 'Hyperlipidemia'], 'Z12.31': ['유방암 선별검사', 'Screening mammogram'], 'B18.1': ['만성 B형간염', 'Chronic hepatitis B'], 'F17.210': ['니코틴 의존 (담배)', 'Nicotine dependence, cigarettes'], 'Z13.220': ['지질 선별검사', 'Lipid screening'], 'Z13.1': ['당뇨 선별검사', 'Diabetes screening'], 'Z12.11': ['대장암 선별검사', 'Colon cancer screening'], 'D12.5': ['S상결장 양성 종양', 'Benign neoplasm, sigmoid colon'], 'Z87.891': ['과거 니코틴 의존', 'History of nicotine dependence'], 'Z80.0': ['소화기암 가족력', 'Family history, digestive cancer'] };
const codeH = c => `<code title="${esc(CODE[c] ? CODE[c][ko() ? 0 : 1] : '')}">${esc(c)}</code>`;
const pdMemo = {};
function pdTrace(who, on) { const k = who + '|' + JSON.stringify(on); if (!pdMemo[k]) pdMemo[k] = PDX.trace(A, PER.find(p => p.id === who), PDX.FILES[who], on, AS_OF); return pdMemo[k]; }
const actSet = r => { const m = {}; r.items.filter(i => ['urgent', 'now', 'next'].includes(i.tier)).forEach(i => m[i.id] = i); return m; };
function pdDiff(a, b) {
  const A1 = actSet(a), B1 = actSet(b), out = [];
  Object.keys(B1).forEach(k => { if (!A1[k]) out.push({ k: 'add', it: B1[k] }); else if (A1[k].tier !== B1[k].tier) out.push({ k: 'move', it: B1[k], from: A1[k].tier }); else if (A1[k].plain.en !== B1[k].plain.en) out.push({ k: 'detail', it: B1[k] }); });
  Object.keys(A1).forEach(k => { if (!B1[k]) out.push({ k: 'drop', it: A1[k] }); });
  return out;
}
const DIFF_K = { add: { ko: '추가', en: 'Added', c: 'b-brand' }, move: { ko: '단계 변경', en: 'Moved', c: 'b-amber' }, detail: { ko: '내용 보강', en: 'Detail', c: 'b-indigo' }, drop: { ko: '빠짐', en: 'Dropped', c: 'b-gray' } };
const stKey = row => !row || row.st === 'na' ? 'na' : row.st === 'data' ? (row.src === 'report' ? 'report' : 'data') : row.st;
const ST = { ask: { ko: '물어봄', en: 'Asked' }, confirm: { ko: '확인만', en: 'Confirm only' }, data: { ko: '보험사 데이터로 해결', en: 'From plan data' }, report: { ko: '결과지로 해결', en: 'From the report' }, skip: { ko: '묻지 않음', en: 'Not asked' } };
const glyph = row => { const k = stKey(row); if (k === 'na') return ''; const tip = row.note ? tx(row.note) : tx(ST[k]); return `<span class="glyph g-${k}" title="${esc(tip)}" aria-label="${esc(tx(ST[k]))}"></span>`; };
function planDataHTML() {
  const who = S.pd.who, on = S.pd.on, F = PDX.FILES[who], P = PER.find(p => p.id === who);
  const cur = pdTrace(who, on), base = pdTrace(who, {});
  const rows = cur.rows.filter(r => r.st !== 'na');
  const cnt = k => rows.filter(r => stKey(r) === k).length;
  const total = rows.length;
  const diff = pdDiff(base.res, cur.res);
  const hcc0 = base.res.risk.hcc, hcc1 = cur.res.risk.hcc;
  const narrowed = hcc0 && hcc1 && (hcc0.min10 !== hcc1.min10 || hcc0.max10 !== hcc1.max10);
  const cols = PD_STEPS.map(s => ({ k: s[0], n: s[1], on: s[2], t: pdTrace(who, s[2]) }));
  const same = o => PD_SRC.every(([k]) => !!o[k] === !!on[k]);
  const order = r => (r.order || 100 + A.QUESTIONS.findIndex(q => q.id === r.id));
  const grpOrder = ['confirm', 'data', 'report', 'ask', 'skip'];
  const group = k => {
    const list = rows.filter(r => stKey(r) === k).sort((a, b) => order(a) - order(b));
    if (!list.length) return '';
    const head = `<h3><span class="glyph g-${k}"></span>${esc(tx(ST[k]))}<span class="n">${list.length}</span></h3>`;
    if (k === 'ask' || k === 'skip') return `<div class="qgroup">${head}<div class="qchips">${list.map(r => `<span>${r.order ? `<b>${r.order}</b>` : ''}${esc(ql(r.id))}</span>`).join('')}</div></div>`;
    return `<div class="qgroup">${head}${list.map(r => `<div class="qline"><span class="k">${r.order ? `${r.order}. ` : ''}${esc(ql(r.id))}</span>${r.src ? `<span class="badge ${r.src === 'report' ? 'b-brand' : 'b-indigo'}">${esc(tx(SRC_N[r.src]))}</span>` : ''}${r.note ? `<span class="w">${esc(tx(r.note))}</span>` : ''}</div>`).join('')}</div>`;
  };
  const used = cur.used;
  const fileTab = S.pd.file;
  const eligRows = Object.entries(F.elig).map(([k, v]) => ({ k, v }));
  const usedMap = layer => new Map(used.filter(z => z.layer === layer).map(z => [layer === 'elig' ? eligRows.findIndex(r => r.k === (z.i === 'dob' ? 'dob' : 'lang_spoken')) : z.i, ko() ? z.ko : z.en]));
  const ftable = (layer, cols2, data) => { const u = usedMap(layer); const onL = layer === 'gaps' ? on.medical : on[layer]; return data.length ? `<div class="tw"><table class="ftbl" style="margin:0"><thead><tr>${cols2.map(c => `<th style="padding-left:12px">${esc(c[0])}</th>`).join('')}<th>${t('안심 AI가 쓴 곳', 'Used by Ansim AI for')}</th></tr></thead><tbody>${data.map((r, i) => `<tr class="${onL && u.has(i) ? 'used' : ''}">${cols2.map(c => `<td style="padding-left:12px">${c[1](r)}</td>`).join('')}<td class="use">${onL && u.has(i) ? esc(u.get(i)) : ''}</td></tr>`).join('')}</tbody></table></div>` : `<p class="empty">${t('이 회원은 해당 파일에 내용이 없어요.', 'No rows for this member.')}</p>`; };
  const FILES = {
    elig: { n: { ko: '가입 정보', en: 'Eligibility' }, meta: { ko: '가입할 때와 정보가 바뀔 때마다 보내요. 인종과 언어는 선택 항목이에요.', en: 'Sent on enrollment and with each change. Race and language are optional.' }, html: () => ftable('elig', [[t('항목', 'Field'), r => `<code>${esc(r.k)}</code>`], [t('값', 'Value'), r => esc(r.v)]], eligRows) },
    medical: { n: { ko: '의료 청구', en: 'Medical claims' }, meta: { ko: '서비스 한 줄마다 CPT 또는 HCPCS 코드와 ICD-10 진단 코드가 붙어요. 검사 결과 값은 없어요.', en: 'One row per service line: CPT or HCPCS with ICD-10 diagnoses. No result values.' }, html: () => ftable('medical', [[t('서비스일', 'Service date'), r => esc(r.svc_dt)], ['CPT/HCPCS', r => codeH(r.code)], [t('진단 코드', 'Diagnoses'), r => r.dx.map(codeH).join(' ')], [t('진료과', 'Specialty'), r => esc(r.spec)]], F.medical) },
    pharmacy: { n: { ko: '약국 청구', en: 'Pharmacy claims' }, meta: { ko: '조제일, 약, 공급 일수. NDC 코드는 성분명으로 바꿔 보여요.', en: 'Fill date, drug and days supplied. NDCs shown as drug names.' }, html: () => ftable('pharmacy', [[t('조제일', 'Fill date'), r => esc(r.fill_dt)], [t('약', 'Drug'), r => esc(r.drug)], [t('일수', 'Days'), r => r.days]], F.pharmacy) },
    labs: { n: { ko: '검사 결과', en: 'Lab feed' }, meta: { ko: '검사기관과 따로 계약해 매달 받아요. LOINC 코드로 와요.', en: 'Monthly feed under a separate lab contract, coded in LOINC.' }, html: () => ftable('labs', [[t('채혈일', 'Collected'), r => esc(r.dt)], [t('코드', 'Code'), r => codeH(r.loinc || r.local)], [t('검사', 'Test'), r => esc(r.test)], [t('결과', 'Result'), r => `${esc(String(r.value))} ${esc(r.unit)}${r.flag ? ' ' + esc(r.flag) : ''}`], [t('기관', 'Lab'), r => esc(r.lab)]], F.labs) },
    gaps: { n: { ko: '품질 갭 목록', en: 'HEDIS gap list' }, meta: { ko: '보험사의 품질 지표 관점이에요. B형간염, 위암, 잠복결핵 지표는 없어요.', en: "The plan's quality view. No measure for hepatitis B, stomach cancer or latent TB." }, html: () => `<div class="tw"><table class="ftbl" style="margin:0"><thead><tr><th style="padding-left:12px">${t('지표', 'Measure')}</th><th>${t('상태', 'Status')}</th><th>${t('보험사 데이터의 근거', 'Evidence in plan data')}</th><th>${t('안심 AI가 보는 것', 'What Ansim AI sees')}</th></tr></thead><tbody>${F.gaps.map(g => { const it = cur.res.items.find(i => i.rule === (g.measure === 'COL-E' ? 'crc' : 'breast')); return `<tr><td style="padding-left:12px"><code>${esc(g.measure)}</code> ${esc(g.name)}</td><td>${g.status === 'open' ? `<span class="badge b-amber">${t('미충족', 'Open')}</span>` : `<span class="badge b-brand">${t('충족', 'Met')}</span>`}</td><td>${esc(g.evidence)}</td><td class="use">${it ? esc(tx(it.title)) + (it.due ? `, ${esc(it.due)}` : '') : ''}</td></tr>`; }).join('')}</tbody></table></div>` }
  };
  const never = [[t('태어난 나라', 'Birth country'), t('메디케어 인종 코드는 "아시아인" 하나뿐이고, 가입서의 한국계 칸은 선택 항목이에요.', 'The CMS race code is just "Asian"; the Korean box on the enrollment form is optional.')], [t('미국 이주 연도', 'Year moved to the US'), t('결핵과 B형간염 노출 기간을 정해요.', 'Sets years of TB and hepatitis B exposure.')], [t('해외에서 받은 검사', 'Tests done abroad'), t('메디케어와 대부분의 보험은 해외 진료를 보장하지 않아 청구가 생기지 않아요.', 'Medicare and most plans do not pay for care abroad, so no claim exists.')], [t('어느 가족이 어떤 암인지', 'Which relative had which cancer'), t('Z80.0 코드는 소화기 어딘지까지만 알려줘요.', 'Z80.0 only says "digestive".')], [t('지금 증상과 생활 습관', 'Symptoms and habits today'), t('위험 신호, 흡연량, 민물고기 회', 'Warning signs, pack-years, raw freshwater fish')]];
  return pageHead(t('보험사 데이터와 질문', 'Plan data and questions'), t('보험사가 위탁 업체에 보내는 파일을 켜고 끄면 문진이 다시 돌아가요. 질문마다 물어보는지, 확인만 하는지, 데이터로 해결되는지가 바로 보여요.', 'Switch the files a plan sends its vendors on and off; the intake re-runs and every question shows whether it is asked, only confirmed, or answered from data.')) +
  `<div class="pdtop">
    <section class="panel"><div class="panel-h"><div><h2>${t('회원 고르기', 'Pick a member')}</h2><p>${t('진단 기록과 결과지 유무가 서로 다른 세 사람이에요.', 'Three people with different records and reports.')}</p></div></div><div class="who3">${Object.keys(PDX.FILES).map(id => { const p = PER.find(z => z.id === id); return `<button class="whob" data-act="pdwho" data-v="${id}" aria-pressed="${who === id}"><b>${esc(ko() ? p.name : p.nameEn)}</b><span>${esc((s => s.charAt(0).toUpperCase() + s.slice(1))(tx(PDX.FILES[id].label).split(': ')[1] || tx(PDX.FILES[id].label)))}</span></button>`; }).join('')}</div></section>
    <section class="panel"><div class="panel-h"><div><h2>${t('안심 AI가 받는 데이터', 'Data Ansim AI receives')}</h2><p>${esc(tx(F.history.note))}</p></div></div><div class="srcs">${PD_SRC.map(([k, icn, n, d, c]) => `<button class="srcrow ${k === 'report' ? 'rep' : ''}" role="switch" data-act="pdon" data-v="${k}" aria-checked="${!!on[k]}" ${k === 'report' && !P.rawRecord ? 'disabled' : ''}><span class="ic">${ic(icn)}</span><span><b>${esc(tx(n))}</b><span>${esc(tx(d))}, ${esc(c(F, P))}</span></span><span class="sw"></span></button>`).join('')}</div></section>
  </div>
  <section class="panel" style="margin-top:16px"><div class="outcome"><div><div class="bigq"><b>${cur.asked.length}</b><s>${base.asked.length}</s></div><div class="muted" style="font-size:13px;margin-top:6px">${t(`물어볼 질문 수. 데이터가 없으면 ${base.asked.length}개`, `Questions asked; ${base.asked.length} with no data`)}</div></div>
    <div><div class="stack" role="img" aria-label="${esc(['ask', 'confirm', 'data', 'report', 'skip'].map(k => tx(ST[k]) + ' ' + cnt(k)).join(', '))}">${['ask', 'confirm', 'data', 'report', 'skip'].map(k => cnt(k) ? `<i class="st-${k}" style="width:${(cnt(k) / total * 100).toFixed(1)}%"></i>` : '').join('')}</div><div class="stackkey">${['ask', 'confirm', 'data', 'report', 'skip'].map(k => `<span><i class="st-${k}"></i>${esc(tx(ST[k]))} ${cnt(k)}</span>`).join('')}</div>
    ${narrowed ? `<p style="margin-top:10px;font-size:13.5px;color:var(--ink-1)">${ic('flask', 'sm')} ${t(`검사 결과 덕분에 간암 10년 위험이 ${hcc0.min10}~${hcc0.max10}%에서 ${hcc1.min10 === hcc1.max10 ? hcc1.min10 + '%' : hcc1.min10 + '~' + hcc1.max10 + '%'}로 좁혀졌어요.`, `Lab values narrowed 10-year liver cancer risk from ${hcc0.min10} to ${hcc0.max10}% down to ${hcc1.min10 === hcc1.max10 ? hcc1.min10 + '%' : hcc1.min10 + ' to ' + hcc1.max10 + '%'}.`)}</p>` : ''}</div></div></section>
  <div class="g75">
    <section class="panel"><div class="panel-h"><div><h2>${t(`${ko() ? P.name : P.nameEn} 님의 질문`, `Questions for ${P.nameEn}`)}</h2><p>${t('번호는 실제로 묻는 순서예요.', 'Numbers show the order Ansim AI asks.')}</p></div></div>${grpOrder.map(group).join('')}</section>
    <div>
      <section class="panel"><div class="panel-h"><div><h2>${t('데이터가 바꾼 안내', 'What the data changed')}</h2><p>${t('같은 회원에게 데이터가 없을 때와 비교한 다음 진료 조치예요.', 'Next-visit actions compared with the same member and no data.')}</p></div></div>${diff.length ? `<ul class="chg">${diff.map(z => `<li><span class="badge ${DIFF_K[z.k].c}">${esc(tx(DIFF_K[z.k]))}</span><span>${esc(tx(z.it.title))}${z.k === 'move' ? ` <span class="muted">(${esc(tierS(z.from))} → ${esc(tierS(z.it.tier))})</span>` : ''}${z.k === 'detail' ? `<span class="w">${esc(tx((z.it.why.filter(w => w.tag === 'plan').slice(-1)[0]) || { ko: '', en: '' }))}</span>` : ''}</span></li>`).join('')}</ul>` : `<p class="empty">${t('조치는 같고, 질문만 줄었어요.', 'Same actions; only the questions dropped.')}</p>`}</section>
      <section class="panel"><div class="panel-h"><div><h2>${t('보험사 데이터에는 절대 없는 것', 'Never in plan data')}</h2><p>${t('그래서 안심 AI가 회원에게 직접 물어봐요.', 'So Ansim AI asks the member.')}</p></div></div><div class="never" style="grid-template-columns:minmax(0,1fr)">${never.map(([a, b]) => `<div><b>${esc(a)}</b><span>${esc(b)}</span></div>`).join('')}</div></section>
    </div>
  </div>
  <section class="panel" style="margin-top:16px"><div class="panel-h"><div><h2>${t('같은 회원, 일곱 가지 상황', 'Same member, seven situations')}</h2><p>${t('왼쪽부터 파일을 하나씩 더해요. 마지막 열은 보험사 데이터 없이 결과지만 올린 경우예요. 열 이름을 누르면 위 화면에 불러와요.', 'Files are added left to right; the last column is a member with a report and no plan data. Click a column to load it above.')}</p></div></div>
  <div style="overflow-x:auto"><table class="mx"><thead><tr><th>${t('질문', 'Question')}</th>${cols.map((c, i) => `<th class="${same(c.on) ? 'cur' : ''}"><button data-act="pdstep" data-v="${i}">${esc(tx(c.n))}</button></th>`).join('')}</tr></thead><tbody>${A.QUESTIONS.map(q => q.id).filter(id => cols.some(c => { const r = c.t.rows.find(z => z.id === id); return r && r.st !== 'na'; })).map(id => `<tr><td>${esc(ql(id))}</td>${cols.map(c => `<td class="${same(c.on) ? 'cur' : ''}">${glyph(c.t.rows.find(z => z.id === id))}</td>`).join('')}</tr>`).join('')}</tbody>
  <tfoot><tr><td>${t('물어보는 질문', 'Questions asked')}</td>${cols.map(c => `<td class="${same(c.on) ? 'cur' : ''}">${c.t.asked.length}</td>`).join('')}</tr><tr><td>${t('다음 진료 조치', 'Next-visit actions')}</td>${cols.map(c => `<td class="${same(c.on) ? 'cur' : ''}">${Object.keys(actSet(c.t.res)).length}</td>`).join('')}</tr></tfoot></table></div>
  <div class="mxkey">${['ask', 'confirm', 'data', 'report', 'skip'].map(k => `<span><span class="glyph g-${k}"></span>${esc(tx(ST[k]))}</span>`).join('')}<span>${t('빈칸: 해당 없음', 'Blank: does not apply')}</span></div></section>
  <section class="panel" style="margin-top:16px"><details class="raw" ${S.pd.rawOpen ? 'open' : ''}><summary data-act="pdraw">${ic('chevR')}${t('보험사가 보내는 원본 파일 보기', 'See the raw files the plan sends')}</summary>
  <div class="ftabs">${Object.entries(FILES).map(([k, v]) => `<button class="chip" data-act="pdfile" data-v="${k}" aria-pressed="${fileTab === k}">${esc(tx(v.n))}</button>`).join('')}</div><p class="fmeta">${esc(tx(FILES[fileTab].meta))} ${(fileTab === 'gaps' ? !on.medical : !on[fileTab]) ? t('지금은 꺼져 있어서 안심 AI가 받지 않은 상태예요.', 'Currently switched off, so Ansim AI has not received it.') : t('색칠된 줄이 안심 AI가 쓴 줄이에요.', 'Highlighted rows are the ones Ansim AI used.')}</p>${FILES[fileTab].html()}</details></section>`;
}

/* ============================================================ targeting */
const GCH = {};
function gainsSVG(id, series, steps, opts) {
  const W = 560, H = 300, L = 46, R = 14, T = 12, B = 44, pw = W - L - R, ph = H - T - B;
  const x = i => L + pw * i / steps, y = v => T + ph * (1 - v);
  GCH[id] = { series, steps };
  const mk = Math.round(steps * 0.2);
  const grid = [0, .25, .5, .75, 1].map(v => `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" stroke="var(--grid)" stroke-width="1"/><text x="${L - 8}" y="${y(v) + 4}" text-anchor="end" font-size="12" fill="var(--ink-3)">${Math.round(v * 100)}%</text>`).join('');
  const xt = [0, .2, .4, .6, .8, 1].map(v => `<text x="${x(v * steps)}" y="${H - B + 18}" text-anchor="middle" font-size="12" fill="var(--ink-3)">${Math.round(v * 100)}%</text>`).join('');
  const refL = t('무작위 순서', 'Random order');
  const ref = `<line x1="${x(0)}" y1="${y(0)}" x2="${x(steps)}" y2="${y(1)}" stroke="var(--ink-4)" stroke-width="1"/><text x="${x(steps * .64)}" y="${y(.64) + 16}" font-size="12" fill="var(--ink-3)" transform="rotate(${-Math.atan(ph / pw) * 180 / Math.PI} ${x(steps * .64)} ${y(.64) + 16})">${refL}</text>`;
  const lines = series.map(s => `<path d="${s.pts.map((v, i) => (i ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(v).toFixed(1)).join(' ')}" fill="none" stroke="${s.color}" stroke-width="2.25" stroke-linejoin="round" stroke-linecap="round"/>`).join('');
  const hero = series.find(s => s.hero);
  const heroDot = hero ? `<circle cx="${x(mk)}" cy="${y(hero.pts[mk])}" r="5" fill="${hero.color}" stroke="var(--surface)" stroke-width="2"/><text x="${x(mk) + 9}" y="${y(hero.pts[mk]) - 9}" font-size="13" font-weight="700" fill="var(--ink-1)">${Math.round(hero.pts[mk] * 100)}%</text>` : '';
  const mark = `<line x1="${x(mk)}" x2="${x(mk)}" y1="${T}" y2="${y(0)}" stroke="var(--line-2)" stroke-width="1"/>`;
  const axl = `<text x="${L + pw / 2}" y="${H - 6}" text-anchor="middle" font-size="12.5" fill="var(--ink-3)">${t('연락한 회원 비율 (순위 순)', 'Share of members called, in ranked order')}</text>`;
  return `<div class="gch" data-gid="${id}"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(opts && opts.aria || '')}">${grid}${xt}${mark}${ref}${lines}${heroDot}${axl}<line class="xh" x1="0" x2="0" y1="${T}" y2="${y(0)}" stroke="var(--ink-3)" stroke-width="1" visibility="hidden"/><rect class="hit" x="${L}" y="${T}" width="${pw}" height="${ph}" fill="transparent"/></svg><div class="tip"></div></div>
  <div class="lgd">${series.map(s => `<span><i style="background:${s.color}"></i>${esc(s.n)}</span>`).join('')}<span><i style="background:var(--ink-4);height:1px"></i>${refL}</span></div>
  <details class="tview"><summary>${t('표로 보기', 'Table view')}</summary><div class="tw" style="margin-top:8px"><table class="tbl"><thead><tr><th>${t('연락 비율', 'Called')}</th>${series.map(s => `<th class="r">${esc(s.n)}</th>`).join('')}</tr></thead><tbody>${[0.1, 0.2, 0.3, 0.5].map(fr => { const i = Math.round(steps * fr); return `<tr><td>${Math.round(fr * 100)}%</td>${series.map(s => `<td class="r num">${Math.round(s.pts[i] * 100)}%</td>`).join('')}</tr>`; }).join('')}</tbody></table></div></details>`;
}
document.addEventListener('pointermove', e => {
  const hit = e.target.closest && e.target.closest('.gch rect.hit');
  $$('.gch').forEach(g => { if (!hit || !g.contains(hit)) { const tp = g.querySelector('.tip'); if (tp) tp.style.display = 'none'; const xh = g.querySelector('.xh'); if (xh) xh.setAttribute('visibility', 'hidden'); } });
  if (!hit) return;
  const g = hit.closest('.gch'), d = GCH[g.dataset.gid]; if (!d) return;
  const svg = g.querySelector('svg'), bb = svg.getBoundingClientRect(), sx = 560 / bb.width;
  const vx = (e.clientX - bb.left) * sx, i = Math.max(0, Math.min(d.steps, Math.round((vx - 46) / 500 * d.steps)));
  const px = 46 + 500 * i / d.steps;
  const xh = g.querySelector('.xh'); xh.setAttribute('x1', px); xh.setAttribute('x2', px); xh.setAttribute('visibility', 'visible');
  const tip = g.querySelector('.tip');
  tip.innerHTML = `<b>${t(`상위 ${Math.round(i / d.steps * 100)}% 연락`, `First ${Math.round(i / d.steps * 100)}% called`)}</b><br>` + d.series.map(s => `<i style="background:${s.color}"></i>${esc(s.n)} ${Math.round(s.pts[i] * 100)}%`).join('<br>');
  tip.style.display = 'block';
  const gw = g.getBoundingClientRect().width;
  tip.style.left = Math.min(px / sx + 12, gw - tip.offsetWidth - 4) + 'px'; tip.style.top = '16px';
});
function tgData() { if (!S.tg) S.tg = { hbv: CO.targeting(A, S.cohort, S.res, 'hbv'), ltbi: CO.targeting(A, S.cohort, S.res, 'ltbi') }; return S.tg; }
function targetingHTML() {
  const T = tgData(), h = T.hbv, l = T.ltbi, mk = Math.round(h.steps * 0.2);
  const found = (z, k) => Math.round(z.curves[k][mk] * z.pos), n20 = z => Math.round(z.n * 0.2);
  const pc = v => Math.round(v * 100) + '%';
  const ser = z => [{ n: t('안심 AI 확률 순', 'Ansim AI probability'), color: 'var(--s1)', pts: z.curves.ansim, hero: true }, { n: t('나이 많은 순', 'Oldest first'), color: 'var(--s2)', pts: z.curves.oldest }];
  return pageHead(t('누구부터 연락할지', 'Who to call first'), t('회원마다 계산한 확률로 순서를 정하면 같은 통화 수로 더 많은 환자를 찾아요. 정답은 합성 데이터예요. 실제 파일럿에서는 검사 결과로 같은 그림을 그려요.', 'Ordering calls by each member\'s probability finds more patients for the same effort. Truth here is synthetic; in a pilot the same chart comes from test results.')) +
  `<div class="stats"><div class="stat hero"><b>${pc(h.curves.ansim[mk])}</b><div class="l">${t('상위 20% 연락으로 찾는 B형간염 보균자', 'Carriers found in the first 20% of calls')}</div><div class="s">${t(`나이 많은 순이면 ${pc(h.curves.oldest[mk])}`, `${pc(h.curves.oldest[mk])} when calling oldest first`)}</div></div><div class="stat"><b>${(n20(h) / Math.max(1, found(h, 'ansim'))).toFixed(1)}</b><div class="l">${t('보균자 1명 찾는 데 드는 연락', 'Calls per carrier found')}</div><div class="s">${t(`나이 순이면 ${(n20(h) / Math.max(1, found(h, 'oldest'))).toFixed(1)}번`, `${(n20(h) / Math.max(1, found(h, 'oldest'))).toFixed(1)} oldest first`)}</div></div><div class="stat"><b>${h.auc.ansim.toFixed(2)}</b><div class="l">${t('순위 정확도 (AUC)', 'Ranking accuracy (AUC)')}</div><div class="s">${t(`나이 순 ${h.auc.oldest.toFixed(2)}, 무작위 ${h.auc.random.toFixed(2)}`, `Oldest ${h.auc.oldest.toFixed(2)}, random ${h.auc.random.toFixed(2)}`)}</div></div></div>
  <div class="g75"><section class="panel"><div class="panel-h"><div><h2>${t('B형간염: 연락할수록 찾는 보균자', 'Hepatitis B: carriers found as calls go down the list')}</h2><p>${t(`상태를 모르는 ${fmt(h.n)}명 가운데 보균자 ${fmt(h.pos)}명. 선 위에 마우스를 올리면 값이 보여요.`, `${fmt(h.pos)} carriers among ${fmt(h.n)} members with unknown status. Hover for values.`)}</p></div></div>${gainsSVG('tg-hbv', ser(h), h.steps, { aria: t('연락 비율에 따른 B형간염 보균자 발견 비율', 'Share of carriers found by share called') })}</section>
  <div><section class="panel"><div class="panel-h"><div><h2>${t('나이 순이 B형간염에서 안 맞는 이유', 'Why age order fails for hepatitis B')}</h2></div></div><p style="font-size:13.5px;line-height:1.65">${t('한국은 1983년 B형간염 백신을 도입했고 1995년에 영아 접종을 국가 사업으로 했어요. 그래서 보균율은 출생 연도에 따라 달라지지만 나이와 정비례하지 않아요. 1960~1983년생 한국인이 그 이전 출생보다 높고, 1980년대생 베트남이나 중국 출신이 1950년생 한국인보다 높아요. 백신 이전에 태어나 어머니가 보균자면 약 23%까지 올라가요.', 'Korea introduced the vaccine in 1983 and made infant vaccination national in 1995, so carrier rates move with birth cohort but not in step with age. Koreans born 1960 to 1983 carry it more than those born earlier, and a Vietnamese or Chinese member born in the 1980s is at higher risk than a Korean born in 1950. A carrier mother before the vaccine era raises it to about 23%.')}</p></section>
  <section class="panel"><div class="panel-h"><div><h2>${t('잠복결핵', 'Latent TB')}</h2><p>${t('결핵은 노출된 햇수만큼 쌓여서 나이 순도 나쁘지 않아요. 안심 AI는 그중 해외에서 산 햇수와 시기를 더해요.', 'TB builds up with years of exposure, so age order is a fair baseline. Ansim AI adds how many of those years were abroad, and when.')}</p></div></div><div class="minis" style="margin-top:0;border-top:0"><div><b>${pc(l.curves.ansim[mk])}</b><span>${t(`상위 20%에서 찾음. 나이 순 ${pc(l.curves.oldest[mk])}`, `Found in first 20%; oldest first ${pc(l.curves.oldest[mk])}`)}</span></div><div><b>${l.auc.ansim.toFixed(2)}</b><span>${t(`AUC. 나이 순 ${l.auc.oldest.toFixed(2)}`, `AUC; oldest first ${l.auc.oldest.toFixed(2)}`)}</span></div><div><b>${fmt(l.pos)}</b><span>${t(`검사 안 한 ${fmt(l.n)}명 중 합성 잠복결핵`, `Synthetic latent TB among ${fmt(l.n)} untested`)}</span></div></div></section></div></div>`;
}

/* ============================================================ learning loop */
let learnTimer = null;
function runLearning() {
  const frac = S.learnFrac, ms = S.cohort, res = S.res;
  const obs = CO.bridgeSample(ms, res, frac, 7), cal = CO.calibrate(A, ms, res, obs);
  const out = new Array(ms.length); let i = 0;
  const step = () => {
    const end = Math.min(ms.length, i + 400); for (; i < end; i++) out[i] = A.evaluate(ms[i], { asOf: AS_OF, params: S.params, calib: cal.calib });
    const st = $('#learn-status'); if (st) st.textContent = t(`업데이트된 비율로 다시 계산 중: ${fmt(i)} / ${fmt(ms.length)}`, `Re-scoring: ${fmt(i)} of ${fmt(ms.length)}`);
    if (i < ms.length) { learnTimer = setTimeout(step, 0); return; }
    const hold = ms.map((m, k) => !obs[k]);
    S.learn = { frac, cal, g: CO.targeting(A, ms.filter((m, k) => hold[k]), res.filter((r, k) => hold[k]), 'hbv', out.filter((r, k) => hold[k])), nObs: obs.filter(Boolean).length };
    if (S.csec === 'learning') $('#cmain').innerHTML = learningHTML();
  };
  clearTimeout(learnTimer); step();
}
function learningHTML() {
  const L = S.learn && S.learn.frac === S.learnFrac ? S.learn : null;
  const ctl = `<div class="seg" role="group" aria-label="${t('반영한 결과 비율', 'Share of results fed back')}">${[0.1, 0.35, 0.6].map(f => `<button data-act="lfrac" data-v="${f}" aria-pressed="${S.learnFrac === f}">${t(`회원 ${Math.round(f * 100)}% 결과`, `${Math.round(f * 100)}% of members`)}</button>`).join('')}</div>`;
  const head = pageHead(t('결과로 학습', 'Learning loop'), t('안심 AI는 출생국과 출생연도 그룹마다 논문의 비율로 시작해요. 안심 케어 검사 결과와 안심 브릿지의 한국 검진 결과가 쌓일수록 그룹 비율을 업데이트해요. 미국 안에서만 데이터를 모으는 회사는 한국 검진 결과를 볼 수 없어요.', 'Ansim AI starts each birth-country and birth-year group at its published rate, then updates it as Ansim Care test results and Korean checkups from Ansim Bridge come in. A US-only competitor never sees those Korean results.'), ctl);
  if (!L) return head + `<div class="loading" id="learn-status">${t('결과로 비율을 업데이트하는 중', 'Updating rates from results')}</div>`;
  const g = L.g, mk = Math.round(g.steps * 0.2), pc = v => Math.round(v * 100) + '%';
  const rows = L.cal.rows.filter(r => r.n >= 10).slice(0, 9);
  const mx = Math.max(...rows.map(r => Math.max(r.hi, r.p0, r.obs || 0))) * 1.08 || 0.2;
  const ps = v => (Math.min(1, v / mx) * 100).toFixed(1);
  const cell = k => { const [, c, b] = k.split('|'); const bb = b === '-' ? t('전체', 'all years') : b.replace(/^-/, t('~', 'to ')).replace(/-$/, t(' 이후', ' or later')).replace(/(\d)-(\d)/, '$1~$2'); return { c: cname(c), b: bb }; };
  const fa = g.fit.ansim.top, ft = g.fit.tuned.top;
  return head + `<div class="stats"><div class="stat hero"><b>${pc(g.curves.ansim[mk])} → ${pc(g.curves.tuned[mk])}</b><div class="l">${t('상위 20% 연락으로 찾는 보균자', 'Carriers found in the first 20% of calls')}</div><div class="s">${t(`결과 ${fmt(L.nObs)}건 반영 후, 반영에 쓰지 않은 회원 기준`, `After ${fmt(L.nObs)} results, scored on members not used`)}</div></div><div class="stat"><b>${Math.round(fa.expected)} → ${Math.round(ft.expected)}</b><div class="l">${t('그 연락에서 예상한 보균자 수', 'Carriers the model expects in those calls')}</div><div class="s">${t(`실제로 찾은 수 ${fa.observed}명과 ${ft.observed}명`, `Actually found ${fa.observed} and ${ft.observed}`)}</div></div><div class="stat"><b>${g.auc.ansim.toFixed(2)} → ${g.auc.tuned.toFixed(2)}</b><div class="l">${t('순위 정확도 (AUC)', 'Ranking accuracy (AUC)')}</div></div></div>
  <div class="g2"><section class="panel"><div class="panel-h"><div><h2>${t('논문 비율, 관찰, 업데이트', 'Published, observed, updated')}</h2><p>${t('그룹별 B형간염 보균율. 막대는 업데이트한 비율의 95% 구간이에요.', 'Hepatitis B carrier rate by group. The bar is the 95% interval of the updated rate.')}</p></div></div>
  ${rows.map(r => { const c = cell(r.key); return `<div class="cal"><div class="lab">${esc(c.c)}<small>${esc(c.b)}${/\d/.test(c.b) ? t('년생', '') : ''}, ${t(`결과 ${fmt(r.n)}건`, `${fmt(r.n)} results`)}</small></div><div class="trk"><span class="ax"></span><span class="ci" style="left:${ps(r.lo)}%;width:${(ps(r.hi) - ps(r.lo)).toFixed(1)}%"></span><span class="pr" style="left:${ps(r.p0)}%"></span>${r.obs != null ? `<span class="ob" style="left:${ps(r.obs)}%"></span>` : ''}<span class="po" style="left:${ps(r.post)}%"></span></div><div class="v">${(r.p0 * 100).toFixed(1)}% → <b>${(r.post * 100).toFixed(1)}%</b><br>${t(`관찰 ${r.x}/${r.n}`, `observed ${r.x}/${r.n}`)}</div></div>`; }).join('')}
  <div class="keyrow"><span><i style="background:var(--ink-3);width:2px"></i>${t('논문 비율', 'Published')}</span><span><i style="border:2px solid var(--ink-1);border-radius:50%;background:var(--surface)"></i>${t('관찰', 'Observed')}</span><span><i style="background:var(--s3);border-radius:50%"></i>${t('업데이트', 'Updated')}</span></div></section>
  <section class="panel"><div class="panel-h"><div><h2>${t('업데이트 전후로 찾은 보균자', 'Carriers found, before and after')}</h2><p>${t(`결과에 쓰지 않은 ${fmt(g.n)}명 기준이에요. 예상 수가 정확해야 캠페인에 코디네이터를 몇 명 배치할지 정할 수 있어요.`, `On ${fmt(g.n)} held-out members. Accurate expected counts set how many coordinators a campaign needs.`)}</p></div></div>${gainsSVG('lr-hbv', [{ n: t('논문 비율', 'Published rates'), color: 'var(--s1)', pts: g.curves.ansim }, { n: t('결과로 업데이트', 'Updated with results'), color: 'var(--s3)', pts: g.curves.tuned, hero: true }], g.steps, { aria: t('업데이트 전후 보균자 발견 비율', 'Carriers found before and after') })}</section></div>`;
}

/* ============================================================ standard vs Ansim AI */
const PRESET3 = [
  { label: { ko: '1958년 한국 출생', en: 'Born in Korea, 1958' }, p: { name: 'Korea-born', country: 'KR', birthYear: 1958, birthMonth: 4, sex: 'F', arrivalYear: 1994, plan: 'MA', answers: { fh: ['none'], hbv: 'unknown', hp: 'never', egd: 'never', colo: 'gt10', smoke: 'never', symptoms: ['none'], rawFish: 'never', tb: 'unknown', height: 155, weight: 57, dm: 'unknown', mammo: 'lt2', cervix: 'adequate' }, claims: { bmi: 23.7, smoke: 'never' } } },
  { label: { ko: '미국 출생 한국계', en: 'US-born Korean American' }, p: { name: 'US-born Asian', country: 'US_ASIAN', birthYear: 1958, birthMonth: 4, sex: 'F', plan: 'MA', answers: { fh: ['none'], hbv: 'unknown', hp: 'never', smoke: 'never', symptoms: ['none'], height: 155, weight: 57, dm: 'unknown', mammo: 'lt2', cervix: 'adequate', colo: 'gt10' }, claims: { bmi: 23.7, smoke: 'never' } } },
  { label: { ko: '미국 출생 백인', en: 'US-born White' }, p: { name: 'US-born White', country: 'US', birthYear: 1958, birthMonth: 4, sex: 'F', plan: 'MA', answers: { fh: ['none'], hbv: 'unknown', hp: 'never', smoke: 'never', symptoms: ['none'], height: 160, weight: 67, dm: 'unknown', mammo: 'lt2', cervix: 'adequate', colo: 'gt10' }, claims: { bmi: 26.2, smoke: 'never' } } }
];
function cmpCol(c) {
  if (c.std) return `<div class="cmpc"><div class="h"><h3>${esc(c.label)}</h3><p>${esc(c.who)}</p></div><ul>${c.std.map(s => `<li class="${s.tier === 'done' ? 'dn' : ''}"><span class="dot ${s.tier}"></span><span>${esc(tx(s.title))}</span><span class="x">${tierChip(s.tier)}</span></li>`).join('')}</ul></div>`;
  const its = c.r.items.filter(i => i.tier !== 'done'), dn = c.r.items.filter(i => i.tier === 'done'), R = c.r.risk || {};
  return `<div class="cmpc"><div class="h"><h3>${esc(c.label)}</h3><p>${esc(c.who || t(`${c.r.profile.age}세`, `Age ${c.r.profile.age}`))}. ${t(`표준보다 ${c.r.summary.gaps}개 더`, `${c.r.summary.gaps} beyond standard`)}</p></div>
  <div class="rk"><div><b>${R.gc ? Math.round(R.gc.rate) : '-'}</b>${t('위암 /10만/년', 'Stomach /100k/yr')}</div><div><b>${R.hbv ? (R.hbv.known ? t('확인됨', 'Known') : pct1(R.hbv.prior)) : '-'}</b>${t('B형간염 보균', 'Hepatitis B')}</div><div><b>${R.hp ? pct1(R.hp.p) : '-'}</b>${t('헬리코박터 활동 감염', 'Active H. pylori')}</div><div><b>${R.ltbi ? pct1(R.ltbi.prior) : t('해당 없음', 'n/a')}</b>${t('잠복결핵', 'Latent TB')}</div></div>
  <ul>${its.map(i => `<li><span class="dot ${i.tier}"></span><span>${esc(tx(i.title))}</span>${GAP.has(i.diff) ? `<span class="x seal sm" title="${esc(tx(DIFFS[i.diff]))}">${SEAL()}</span>` : ''}</li>`).join('')}${dn.map(i => `<li class="dn"><span class="dot done"></span><span>${esc(tx(i.title))}</span>${i.diff === 'avoided' || i.diff === 'deescalate' ? `<span class="x badge b-gray">${esc(tx(DIFFS[i.diff]))}</span>` : ''}</li>`).join('')}</ul></div>`;
}
function compareCols() {
  let cols;
  if (S.cmp === 'three') cols = PRESET3.map(c => ({ label: tx(c.label), r: A.evaluate(c.p, { asOf: AS_OF }) }));
  else {
    const P = PER.find(p => p.id === S.cmp), base = clone(P); if (S.wi) Object.assign(base, S.wi);
    const r = A.evaluate(base, { asOf: AS_OF });
    cols = [{ label: t('표준 안내', 'Standard outreach'), std: r.standard, who: t('나이와 성별, 미국 청구만 봐요', 'Age, sex and US claims only') }, { label: t('안심 케어', 'Ansim Care'), r, who: `${cname(base.country)}, ${base.birthYear}${base.rawRecord ? t(', 한국 결과지 있음', ', Korean report on file') : ''}` }];
  }
  return `<div class="cmp" style="grid-template-columns:repeat(${cols.length},minmax(0,1fr))">${cols.map(cmpCol).join('')}</div>`;
}
function compareHTML() {
  const P = PER.find(p => p.id === S.cmp), wi = S.wi || {};
  const sel = `<select id="cmp-sel" class="inp" aria-label="${t('비교 대상', 'Comparison')}"><option value="three" ${S.cmp === 'three' ? 'selected' : ''}>${t('같은 68세 여성 세 명', 'Same 68-year-old, three people')}</option>${PER.map(p => `<option value="${p.id}" ${S.cmp === p.id ? 'selected' : ''}>${esc(ko() ? p.name : p.nameEn)} (${esc(cname(p.country))})</option>`).join('')}</select>`;
  const whatif = S.cmp === 'three' ? '' : `<div class="whatif"><label>${t('출생국', 'Birth country')}<select id="wi-c" class="inp">${['KR', 'CN', 'TW', 'JP', 'VN', 'PH', 'IN', 'MX', 'US_ASIAN', 'US'].map(c => `<option value="${c}" ${(wi.country || P.country) === c ? 'selected' : ''}>${esc(cname(c))}</option>`).join('')}</select></label><label for="wi-y">${t('출생연도', 'Birth year')} <b id="wi-yv" class="num">${wi.birthYear || P.birthYear}</b><input type="range" id="wi-y" min="1940" max="1995" value="${wi.birthYear || P.birthYear}"></label><button class="btn sec sm" data-act="wireset">${t('되돌리기', 'Reset')}</button></div>`;
  return pageHead(S.cmp === 'three' ? t('같은 나이, 같은 성별, 다른 안내', 'Same age, same sex, different plans') : t('표준 안내와 안심 AI 비교', 'Standard outreach versus Ansim AI'), S.cmp === 'three' ? t('가족력 없는 68세 여성 세 명이에요. 태어난 나라와 어린 시절 노출만으로 B형간염, 헬리코박터, 내시경, 결핵 안내가 달라지고, 아시아계라는 것만으로 당뇨 기준이 달라져요.', 'Three 68-year-old women with no family history. Birth country and childhood exposure change hepatitis B, H. pylori, endoscopy and TB advice; Asian ancestry changes the diabetes threshold.') : t('출생국이나 출생연도를 바꾸면 엔진이 바로 다시 계산해요.', 'Change birth country or year and the engine re-runs instantly.'), sel) + whatif + `<div id="cmp-cols">${compareCols()}</div>`;
}

/* ============================================================ risk model and evidence */
function rulesHTML() {
  const ev = A.EVIDENCE;
  const grades = { uspstf: { ko: 'USPSTF A, B', en: 'USPSTF A or B' }, guideline: { ko: '학회, CDC 지침', en: 'Society or CDC guideline' }, practice: { ko: '전문가 실무 권고', en: 'Expert practice update' }, program: { ko: '보험, 국가 사업 규정', en: 'Payer or national program' }, epi: { ko: '역학 연구', en: 'Epidemiology' }, ansim: { ko: '안심 AI 기준값', en: 'Ansim AI parameter' } };
  const bands = z => z.points ? z.points.filter((q, i) => i % 2 === 0).map(q => `${q[0]}: ${q[1]}%`).join(', ') : z.bands.map((q, i) => `${q[0] === 9999 ? (i ? t(`${z.bands[i - 1][0] + 1}년 이후`, `after ${z.bands[i - 1][0]}`) : t('전체', 'all')) : t(`~${q[0]}`, `to ${q[0]}`)}: ${q[1]}%`).join(', ');
  const tabs = [['model', t('확률 계산 방식', 'How probabilities are built')], ['country', t('출생국별 입력값', 'Birth-country inputs')], ['rules', t(`규칙 ${A.RULES.length}개`, `${A.RULES.length} rules`)], ['sources', t(`근거 ${Object.keys(ev).length}개`, `${Object.keys(ev).length} sources`)]];
  const M = [
    [t('B형간염', 'Hepatitis B'), t('출생국과 출생연도 구간별 HBsAg 유병률에서 시작해요. 구간은 나라마다 영아 백신 시작 시점을 따라가요. 학교 가기 전에 떠났으면 0.7배, 백신 이전 출생이고 어머니가 보균자면 약 23% (출생 시 감염 약 42%, 그중 만성화 약 55%), 형제가 보균자면 오즈 4배, 가족 간암이면 2배예요. 결과가 있으면 계산 대신 결과를 써요.', 'Starts from HBsAg prevalence by birth country and birth-year band, which tracks each country\'s infant vaccine start. Left before school age: 0.7 times. Carrier mother before the vaccine: about 23% (about 42% infected at birth, about 55% of those chronic). Carrier sibling: odds times 4. Family liver cancer: times 2. A known result replaces the estimate.')],
    [t('헬리코박터', 'H. pylori'), t('출생국과 출생연도별 감염 경험률에서 시작해요. 한국 혈청 결과는 우도비로 반영해요 (민감도 84%, 특이도 73%). 치료 이력과 5세 전 이주를 반영해요.', 'Ever-infected rate by birth country and year. A Korean serology result enters as a likelihood ratio (sensitivity 84%, specificity 73%); treatment history and moving before age 5 adjust it.')],
    [t('위암', 'Stomach cancer'), t('출생국의 50세 이상 성별 발생률에 나이를 반영하고, 헬리코박터 상태(상대위험 5.9, 제균 0.53), 가족력(1명 2.35, 2명 이상 2.81), 흡연(현재 1.53, 과거 1.30)을 곱해요. 장상피화생이 확인되면 연 10만 명당 약 124명, 위축만 있으면 약 47명으로 바꿔요.', 'Birth-country rate for adults 50+ by sex, adjusted for age, times H. pylori state (RR 5.9; eradication 0.53), family history (2.35 one relative, 2.81 two or more) and smoking (1.53 current, 1.30 former). Known metaplasia replaces this: about 124 per 100k a year; atrophy alone about 47.')],
    [t('잠복결핵', 'Latent TB'), t('출생국의 연간 감염 위험을 실제로 산 해마다 더해 확률로 바꿔요. 한국은 1965년까지 연 5.3%, 이후 해마다 7.6%씩 줄었어요. 한국 IGRA 양성률과 맞춰 봤어요: 1990년생 계산 6.5%, 실측 6.6%. 1960년생 약 51%, 실측 약 50%.', 'Annual risk of infection in the birth country, summed over years actually lived there. Korea: 5.3% a year until 1965, then falling 7.6% a year. Checked against Korean IGRA positivity: born 1990, 6.5% vs 6.6% observed; born 1960, about 51% vs about 50%.')],
    [t('간암', 'Liver cancer'), t('REACH-B 점수 (성별, 나이, ALT, HBeAg, HBV DNA). 빠진 검사가 있으면 범위로 보여주고, 범위를 좁힐 검사를 안내해요.', 'REACH-B score from sex, age, ALT, HBeAg and HBV DNA. Missing tests give a range, and the plan names the test that narrows it.')],
    [t('확률에서 조치로', 'From probability to action'), t('위내시경: 연 10만 명당 10명 이상이면 대장내시경 때 함께, 25명 이상이면 단독. 간암 감시: 연 0.2% 이상. B형간염 검사: 2% 이상, 10% 이상이면 지금. 잠복결핵: 25% 이상이면 다음 진료 때.', 'Endoscopy with colonoscopy from 10 per 100k a year, stand-alone from 25. Liver cancer surveillance from 0.2% a year. Hepatitis B testing from 2%, now from 10%. Latent TB at the next visit from 25%.')]
  ];
  let body = '';
  if (S.rtab === 'model') body = `<div class="model">${M.map(([h, p]) => `<div><h3>${esc(h)}</h3><p>${esc(p)}</p></div>`).join('')}</div>`;
  else if (S.rtab === 'country') body = `<div class="tw"><table class="tbl"><thead><tr><th>${t('출생국', 'Country')}</th><th>${t('출생연도별 HBsAg', 'HBsAg by birth year')}</th><th>${t('출생연도별 헬리코박터 감염 경험', 'H. pylori ever infected by birth year')}</th><th class="r">${t('50세 이상 위암 /10만 (남, 여)', 'Stomach 50+ /100k (men, women)')}</th><th class="r">${t('결핵 /10만', 'TB /100k')}</th></tr></thead><tbody>${['KR', 'CN', 'TW', 'JP', 'VN', 'PH', 'IN', 'MX', 'US'].map(c => { const hb = A.HBV_COHORT[c], hp = A.HP_COHORT[c], gc = A.GC_BASE[c], K = A.COUNTRIES[c]; return `<tr><td class="nm">${esc(cname(c))}</td><td style="font-size:12.5px">${hb ? bands(hb) : ''}</td><td style="font-size:12.5px">${hp ? bands(hp) : ''}</td><td class="r num">${gc ? gc.m + ', ' + gc.f : ''}</td><td class="r num">${K.tb && K.tb.rate ? K.tb.rate : '-'}</td></tr>`; }).join('')}</tbody></table></div>`;
  else if (S.rtab === 'rules') body = `<div class="tw"><table class="tbl"><thead><tr><th>${t('규칙', 'Rule')}</th><th>${t('근거', 'Sources')}</th></tr></thead><tbody>${A.RULES.map(r => `<tr><td class="nm">${esc(tx(r.name))}</td><td>${r.evidence.map(e => ev[e]).filter(Boolean).map(e => `<span class="grade g-${e.grade}">${esc(e.org)} ${e.year}</span>`).join('')}</td></tr>`).join('')}</tbody></table></div>`;
  else body = `<div class="tw"><table class="tbl"><thead><tr><th>${t('근거', 'Source')}</th><th>${t('종류', 'Kind')}</th><th>${t('내용', 'What it says')}</th></tr></thead><tbody>${Object.values(ev).map(e => `<tr><td>${e.url ? `<a href="${e.url}" target="_blank" rel="noopener">${esc(e.title)}</a>` : esc(e.title)}<div class="sub">${esc(e.org)}, ${e.year}</div></td><td><span class="grade g-${e.grade}">${esc(tx(grades[e.grade] || { ko: e.grade, en: e.grade }))}</span></td><td style="font-size:13px">${esc(tx(e.claim))}</td></tr>`).join('')}</tbody></table></div>`;
  return pageHead(t('위험 모델과 근거', 'Risk model and evidence'), t('안심 AI는 먼저 회원마다 확률을 계산하고, 지침과 비용효과 연구의 기준선을 넘을 때만 조치로 바꿔요. 지침 값은 고정이고, 안심 AI 기준값은 결과로 보정돼요.', 'Ansim AI first estimates each member\'s probabilities, then turns them into actions only past thresholds from guidelines and cost-effectiveness studies. Guideline values are fixed; Ansim AI parameters are recalibrated with results.')) +
  `<div class="tabs" role="tablist" style="margin-bottom:18px">${tabs.map(([k, n]) => `<button role="tab" data-act="rtab" data-v="${k}" aria-selected="${S.rtab === k}">${esc(n)}</button>`).join('')}</div>${body}`;
}

/* ============================================================ thresholds */
function countT(res, id, tiers) { let c = 0; for (const r of res) for (const it of r.items) if (it.id === id && tiers.includes(it.tier)) c++; return c; }
const EFFECTS = [['egd_screen', { ko: '위내시경 검진, 다음 진료 (단독 또는 대장내시경과 함께)', en: 'Screening endoscopy, next visit' }, ['next']], ['egd_screen', { ko: '위내시경, 다음 대장내시경 때 함께', en: 'Endoscopy added to next colonoscopy' }, ['routine']], ['gim_egd', { ko: '장상피화생 단계 확인 내시경, 지금', en: 'Metaplasia staging endoscopy, now' }, ['now', 'urgent']], ['hp_test', { ko: '헬리코박터 검사, 다음 진료', en: 'H. pylori test, next visit' }, ['next']], ['hbv_screen', { ko: 'B형간염 검사, 지금', en: 'Hepatitis B test, now' }, ['now']], ['igra', { ko: '잠복결핵 검사, 다음 진료', en: 'Latent TB test, next visit' }, ['next']]];
function paramsHTML() {
  const ks = Object.keys(A.PARAMS).filter(k => A.PARAMS[k].kind === 'ansim' && A.PARAMS[k].min != null && !['chagasPriorityMaxAge', 'voiStop'].includes(k));
  const base = S.baseRes || S.res, show = (k, v) => A.PARAMS[k].max <= 1 ? Math.round(v * 100) + '%' : v;
  return pageHead(t('기준값 조정', 'Thresholds'), t(`안심 AI 기준값만 바꿀 수 있어요. 지침 값은 고정이에요. 바꿀 때마다 회원 ${fmt(S.cohort.length)}명을 다시 계산해요.`, `Only Ansim AI parameters move; guideline values stay fixed. Each change re-scores all ${fmt(S.cohort.length)} members.`), `<button class="btn sec sm" data-act="preset">${t('기본값으로', 'Reset to defaults')}</button>`) +
  `<div class="g75" style="margin-top:0"><section class="panel"><div class="panel-h"><div><h2>${t('안심 AI 기준값', 'Ansim AI parameters')}</h2><p id="cal-status">${t('슬라이더를 놓으면 다시 계산해요.', 'Release a slider to re-score.')}</p></div></div>${ks.map(k => { const p = A.PARAMS[k], v = S.params[k] != null ? S.params[k] : p.v, st = p.step || (p.max <= 1 ? 0.01 : 1); return `<div class="prm"><label for="p-${k}">${esc(tx(p.label))}<small>${p.basis.map(b => A.EVIDENCE[b] ? A.EVIDENCE[b].org + ' ' + A.EVIDENCE[b].year : b).join(', ')}</small></label><input type="range" id="p-${k}" data-k="${k}" data-pct="${p.max <= 1 ? 1 : 0}" min="${p.min}" max="${p.max}" step="${st}" value="${v}"><b>${show(k, v)}</b></div>`; }).join('')}</section>
  <section class="panel"><div class="panel-h"><div><h2>${t('회원 수 변화', 'Effect on the cohort')}</h2><p>${t('조치별 회원 수, 기본값과 현재 설정 비교', 'Members with each action, default versus now')}</p></div></div><div class="tw"><table class="tbl"><thead><tr><th>${t('조치', 'Action')}</th><th class="r">${t('기본', 'Default')}</th><th class="r">${t('현재', 'Now')}</th><th class="r">${t('변화', 'Change')}</th></tr></thead><tbody>${EFFECTS.map(([id, nm, tiers]) => { const b = countT(base, id, tiers), n = countT(S.res, id, tiers), d = n - b; return `<tr><td>${esc(tx(nm))}</td><td class="r num">${fmt(b)}</td><td class="r num">${fmt(n)}</td><td class="r num delta ${d > 0 ? 'up' : d < 0 ? 'dn' : ''}">${d > 0 ? '+' : ''}${fmt(d)}</td></tr>`; }).join('')}</tbody></table></div></section></div>`;
}
let calTimer = null;
function recalibrate() {
  if (!S.baseRes) S.baseRes = S.res;
  const st = $('#cal-status'); if (st) st.textContent = t('다시 계산하는 중', 'Re-scoring');
  clearTimeout(calTimer);
  calTimer = setTimeout(() => {
    const ms = S.cohort, out = new Array(ms.length); let i = 0;
    const step = () => { const end = Math.min(ms.length, i + 400); for (; i < end; i++) out[i] = A.evaluate(ms[i], { asOf: AS_OF, params: S.params }); if (i < ms.length) setTimeout(step, 0); else { S.res = out; S.tg = null; S.learn = null; aggregate(); renderConsole(); } };
    step();
  }, 200);
}
