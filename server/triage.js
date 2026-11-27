/* Release decision for one read report: what may go out on its own and what a reviewing team member must see first.
   Critical error types (치명 오류) are the reading mistakes that change care if they pass silently. Each is tied to
   the reader signals that can expose it; the injection benchmark (evals/inject.js) measures how often each one
   slips through, and the real-form eval set will measure it on real layouts.
   Pilot policy:
     shadow  every report goes to review by a team member; wouldAuto records what the gate would have released
     gated   reports with no reason below are released without review */
'use strict';
const R = require('./reader_core.js');

const CRITICAL = {
  numeric: { ko: '수치 오독 (자릿수, 소수점, 끝자리)', en: 'Numeric misread (digit, decimal point, last digit)' },
  unit: { ko: '단위 착오', en: 'Unit error (mmol/L, µmol/L, g/L read as US units)' },
  polarity: { ko: '음성과 양성 반전', en: 'Negative and positive swapped' },
  grade: { ko: '등급 오독 (BI-RADS, K-TIRADS, Lung-RADS, LI-RADS)', en: 'Grade misread (BI-RADS, K-TIRADS, Lung-RADS, LI-RADS)' },
  column: { ko: '이전 결과 열을 이번 결과로 읽음', en: 'Past column read as this exam' },
  omission: { ko: '결과 누락', en: 'Result skipped on the first read' }
};
const REASONS = {
  held: ['숫자로 읽히지 않았거나 범위 밖이라 엔진에 넣지 않음', 'Not a number or out of range; held from the engine'],
  conf: ['판독 신뢰도 낮음', 'Low reading confidence'],
  cross: ['같은 결과지의 다른 값과 맞지 않음', 'Disagrees with other values on the same report'],
  fixed: ['두 번째 판독에서 값이 바뀜', 'Second read changed the value'],
  added: ['두 번째 판독에서 새로 찾은 결과', 'Found only on the second read'],
  date: ['검진 날짜와 표의 날짜가 맞지 않음', 'Exam date does not match the table dates'],
  unmapped: ['코드가 없는 소견 (번역으로 전달됨, 코드 지정은 선택)', 'Finding with no code (passed on as translated text; a code is optional)'],
  unapproved: ['자문의 승인 전 코드 사용 (노트에 * 표시)', 'Uses codes not yet approved by the clinical advisor (marked * in the note)'],
  urgent: ['결과지에 급한 확인이 필요해 보이는 값이 있음 (먼저 검토)', 'A printed value looks urgent; review first'],
  empty: ['읽은 결과가 없음', 'Nothing was read'],
  unread: ['가려지거나 흐린 부분이 있음', 'Parts of the report were unreadable'],
  translation: ['번역이 없거나 확인이 필요한 문장이 있음', 'Some Korean text has no translation yet or needs checking'],
  pages: ['읽지 못한 쪽이 있음 (다시 판독하거나 확인 후 진행)', 'Some pages could not be read (re-read, or confirm and continue)'],
  identity: ['결과지의 성별이나 출생 연도가 회원 정보와 다름 (본인 결과지인지 확인)', 'Sex or birth year on the report differs from the member profile (check it is their report)']
};
const QUAL = new Set(['hbsag', 'antihbs', 'antihbc', 'hbeag', 'hcv', 'hp_igg', 'hp_direct', 'uprot', 'fit', 'igra']);

// which critical types a reader row's signals point to
function itemRisks(it) {
  const t = new Set(), x = it.xwhy || [];
  if (it.check.includes('num') || it.check.includes('range')) t.add('numeric');
  if (x.includes('unit')) t.add('unit');
  if (x.includes('qual')) t.add('polarity');
  if (x.includes('grade')) t.add('grade');
  if (x.some(c => ['flag', 'lipid', 'egfr', 'bmi'].includes(c))) t.add('numeric');
  if (x.includes('summary')) t.add(R.RD_TEXT_KEYS.has(it.key) ? 'grade' : QUAL.has(it.key) || R.rdWord(it.value) ? 'polarity' : 'numeric');
  if (it.fixedFrom) t.add(R.rdWord(it.fixedFrom) !== R.rdWord(it.value) ? 'polarity' : R.RD_TEXT_KEYS.has(it.key) ? 'grade' : 'numeric');
  if (it.added) t.add('omission');
  return [...t];
}
function itemReasons(it) {
  const r = [];
  if (R.rdHeld(it)) r.push('held');
  if (it.check.includes('conf')) r.push('conf');
  if (it.check.includes('x')) r.push('cross');
  if (it.fixedFrom) r.push('fixed');
  if (it.added) r.push('added');
  return r;
}

function triageReport(meta, coded, result, policy) {
  policy = Object.assign({ mode: 'shadow', minConf: 0.8 }, policy);
  const items = [];
  meta.items.concat(meta.other).forEach((it, i) => {
    if (it.reviewed) return;   // a reviewer confirmed or corrected this row
    const reasons = itemReasons(it), risks = itemRisks(it);
    if (it.conf < policy.minConf && !reasons.includes('conf')) reasons.push('conf');
    if (reasons.length || risks.length) items.push({ i, key: it.key, label: it.label, value: it.value, page: it.page, crit: R.RD_CRIT.has(it.key), reasons, risks });
  });
  const report = [];
  if (!meta.items.length && !meta.other.length) report.push('empty');
  if (meta.dateCheck) report.push('date');
  if ((meta.unread || []).length) report.push('unread');
  if (coded.unmapped.length) report.push('unmapped');
  if (coded.unapproved.length) report.push('unapproved');
  const urgent = result.items.filter(x => x.tier === 'urgent' && x.source === 'record');
  if (urgent.length) report.push('urgent');
  const risks = [...new Set(items.flatMap(x => x.risks).concat(meta.dateCheck ? ['column'] : []))];
  const gate = report.length || items.length ? 'md_review' : 'auto';
  return {
    mode: policy.mode,
    decision: policy.mode === 'gated' ? gate : 'md_review',
    wouldAuto: gate === 'auto',
    priority: urgent.length ? 'urgent' : items.some(x => x.crit && x.risks.length) ? 'high' : 'routine',
    report, items, risks,
    unmapped: coded.unmapped, unapproved: coded.unapproved,
    urgent: urgent.map(x => x.id)
  };
}
const reasonText = (code, lang) => { const r = REASONS[code]; return r ? r[lang === 'en' ? 1 : 0] : code; };

module.exports = { triageReport, itemRisks, itemReasons, reasonText, CRITICAL, REASONS };
