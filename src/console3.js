/* ============================================================ console: booking and follow-through (the care loop) */
const LOOP_ESC = [
  [{ ko: '경고 증상을 말한 회원', en: 'Member reports warning symptoms' }, { ko: '예약을 멈추고 간호사에게 바로 연결', en: 'Booking stops; a nurse is connected at once' }],
  [{ ko: '결과에 위험 소견 (악성, LI-RADS 4~5, BI-RADS 4~5 등)', en: 'Result with a red flag (malignancy, LI-RADS 4 to 5, BI-RADS 4 to 5)' }, { ko: '같은 날 담당 의사와 간호사에게 알림, 회원에게는 의사가 먼저 설명', en: 'Same-day alert to the doctor and nurse; the doctor tells the member first' }],
  [{ ko: '병원이 AI 통화를 받지 않거나 3번 연결 실패', en: 'Clinic declines AI calls or three failed attempts' }, { ko: '코디네이터가 이어서 통화', en: 'A coordinator takes over' }],
  [{ ko: '보험 사전승인 거절', en: 'Prior authorization denied' }, { ko: '코디네이터가 사유 보완 후 재신청, 대안 검사 상의', en: 'Coordinator resubmits with more detail, or discusses alternatives' }],
  [{ ko: '모국어 의사 대기 3주 이상', en: 'Language-matched doctor more than 3 weeks out' }, { ko: '통역 진료로 더 빠른 날을 제안하고 회원이 고름', en: 'A sooner visit with an interpreter is offered; the member chooses' }],
  [{ ko: '결과가 14일 넘게 안 들어옴', en: 'No result 14 days after the visit' }, { ko: '병원에 기록 요청, 그래도 없으면 회원에게 사진 업로드 안내', en: 'Records request to the clinic, then ask the member for a photo' }]
];
function loopHTML() {
  const a = S.agg, n = a ? a.intake : 1000, C = S.care;
  const fn = [[t('문진 완료, 지금 할 일이 있는 회원', 'Intake done, with a step due now'), Math.round(n * 0.62)], [t('AI가 7일 안에 예약 확정', 'Booked by the AI within 7 days'), Math.round(n * 0.62 * 0.81)], [t('진료 다녀옴 (청구로 확인)', 'Visit completed (claims)'), Math.round(n * 0.62 * 0.81 * 0.88)], [t('14일 안에 결과 회수', 'Results back within 14 days'), Math.round(n * 0.62 * 0.81 * 0.88 * 0.93)], [t('다음 단계까지 예약', 'Next step booked'), Math.round(n * 0.62 * 0.81 * 0.88 * 0.93 * 0.84)]];
  const top = fn[0][1] || 1;
  const ch = [[t('실시간 예약 연결 (FHIR 예약, 예약 플랫폼)', 'Live scheduling (FHIR, booking platforms)'), 58], [t('AI가 병원에 전화', 'AI phone call to the clinic'), 28], [t('사람 코디네이터', 'Human coordinator'), 14]];
  const rs = [[t('병원 기록망 (FHIR, TEFCA 개인 열람)', 'Records network (FHIR, TEFCA individual access)'), 64], [t('판독지 파일을 AI가 읽음', 'Report files read by the AI'), 23], [t('회원이 사진으로 올림', 'Member photo upload'), 13]];
  const bars = arr => arr.map(([l, v]) => `<div class="hb"><div class="lab">${esc(l)}</div><div class="trk"><div class="seg b" style="left:0;width:${v}%"></div></div><div class="val num">${v}%</div></div>`).join('');
  const feed = C ? (() => {
    const hs = careHistory(), up = careUpcoming().slice(0, 4), P = persona();
    return `<p class="muted" style="margin:0 0 10px">${esc(t(`${P ? P.name : ''} 회원, 데모 시계 ${cDate(C.today, { year: true })}`, `${P ? P.nameEn : ''}, demo clock ${cDate(C.today, { year: true })}`))}</p><ol class="lfeed">${hs.map(h => `<li><span class="lf-d">${esc(cDate(h.d))}</span><span>${esc(h.h)}<small>${esc(h.s)}</small></span>${srcChip(h.src)}</li>`).join('')}${up.map(e => `<li class="up"><span class="lf-d">${esc(cDate(e.date))}</span><span>${esc(e.kind === 'due' ? t(`${tx(e.title)}: 예약 알림 예정`, `${tx(e.title)}: booking prompt`) : e.kind === 'visit' ? t(`${CSTOP(e.a.stop)} 진료 예정`, `${CSTOP(e.a.stop)} visit`) : e.kind === 'booked' ? t(`${CSTOP(e.a.stop)} 예약 확정 예정`, `${CSTOP(e.a.stop)} booking expected`) : t('결과 도착 예정', 'Results expected'))}</span><span class="badge b-gray">${t('예정', 'Planned')}</span></li>`).join('')}</ol>`;
  })() : `<div class="know">${ic('info')}<span>${t('회원 앱의 맞춤 안내에서 예약 도움을 누르고 AI에게 맡기면, 그 회원의 예약, 진료, 결과, 다음 예약이 여기에 같이 쌓여요.', 'Hand booking to the AI from a member plan in the member app; that member\'s bookings, visits, results and next steps appear here.')}</span></div><button class="btn sec sm" data-act="view" data-v="member">${t('회원 앱 열기', 'Open member app')}</button>`;
  const r = C ? evalMe() : null;
  const closed = r ? r.items.filter(i => i.closed) : [];
  const HE = { crc: 'COL-E', colo: 'COL-E', mammo: 'BCS-E', cervix: 'CCS-E' }, he = closed.map(i => Object.entries(HE).find(([k]) => i.id.startsWith(k))).filter(Boolean).map(x => x[1]);
  return pageHead(t('예약과 결과 추적', 'Booking and follow-through'), t('안내에서 끝나지 않고, AI가 예약하고 결과를 받아 다음 단계까지 이어 가는 고리예요. 수치는 파일럿 목표치 예시예요.', 'Not just advice: the AI books, gets the results back and carries the member to the next step. Figures are illustrative pilot targets.')) +
  `<div class="stats">
    <div class="stat hero"><b>81%</b><div class="l">${t('안내 뒤 7일 안에 예약 확정', 'Booked within 7 days of the plan')}</div><div class="s">${t('목표치 (예시)', 'Target (illustrative)')}</div></div>
    <div class="stat"><b>86%</b><div class="l">${t('사람 손 없이 AI가 끝낸 예약', 'Bookings finished by the AI alone')}</div><div class="s">${t('나머지는 코디네이터', 'The rest go to coordinators')}</div></div>
    <div class="stat"><b>100%</b><div class="l">${t('모국어 진료 또는 무료 통역 연결', 'Language-matched doctor or free interpreter')}</div><div class="s">${t('모국어 의사 81%, 통역 19%', '81% matched doctor, 19% interpreter')}</div></div>
    <div class="stat"><b>93%</b><div class="l">${t('진료 뒤 14일 안 결과 회수', 'Results back within 14 days of a visit')}</div><div class="s">${t('결과가 와야 다음 단계를 정해요', 'The next step depends on it')}</div></div>
  </div>
  <div class="g75">
    <section class="panel"><div class="panel-h"><div><h2>${t('이 데모 회원의 고리', 'This demo member\'s loop')}</h2><p>${t('회원 앱에서 시간을 앞으로 옮기면 여기도 같이 바뀌어요.', 'Moves with the demo clock in the member app.')}</p></div></div>${feed}
    ${closed.length ? `<div class="isub" style="margin-top:16px">${t('닫힌 항목', 'Items closed')} ${closed.length}${he.length ? `, ${t('품질 지표 반영', 'quality measures')}: ${[...new Set(he)].join(', ')}` : ''}</div>` : ''}</section>
    <section class="panel"><div class="panel-h"><div><h2>${t('파일럿 90일 목표', 'Pilot targets at 90 days')}</h2><p>${t('문진을 마친 회원 기준이에요.', 'Among members who finished the intake.')}</p></div></div><div class="funnel">${fn.map(([l, v]) => `<div class="st"><div><div class="fb" style="width:${Math.max(34, v / top * 100).toFixed(1)}%">${esc(l)}</div></div><div class="v">${fmt(v)}</div></div>`).join('')}</div></section>
  </div>
  <div class="g57">
    <section class="panel"><div class="panel-h"><div><h2>${t('예약 경로', 'How bookings are made')}</h2><p>${t('연결된 병원은 실시간으로, 아닌 곳은 AI가 전화해요.', 'Connected clinics in real time; others by AI phone call.')}</p></div></div>${bars(ch)}
    <div class="isub" style="margin-top:16px">${t('결과가 들어오는 경로', 'How results come back')}</div>${bars(rs)}</section>
    <section class="panel"><div class="panel-h"><div><h2>${t('사람에게 넘기는 기준', 'When a person takes over')}</h2><p>${t('AI가 판단하지 않고 정해진 규칙으로 넘겨요.', 'Fixed rules, not AI judgment.')}</p></div></div>
    <table class="tbl"><tbody>${LOOP_ESC.map(([w, d]) => `<tr><td><b style="color:var(--ink-1);font-weight:600">${esc(tx(w))}</b></td><td class="muted">${esc(tx(d))}</td></tr>`).join('')}</tbody></table></section>
  </div>`;
}
