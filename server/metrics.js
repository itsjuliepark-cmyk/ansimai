/* Pilot metrics from metric events. Events carry pseudonymous ids, timestamps and counts only, never health data or
   names, so the funnel and its CSV can be shared outside the team as they are.
   Funnel: registered -> consent -> upload -> read -> note released -> note opened -> survey -> PCP visit -> follow-up done
   Pilot measures: how many members had a report to upload, how many notes
   reached a US physician, how many follow-up tests got done, what each note cost (model use and review minutes), and
   how often a reviewer had to correct the reading on real forms (the accuracy measure, kept as counts only). */
'use strict';

const STAGES = [
  ['qr_issued', '등록 시작'], ['consent', '동의'], ['upload_submitted', '결과지 업로드'], ['read_done', '판독 완료'],
  ['note_released', '노트 발송'], ['note_opened', '노트 열람'], ['survey_answered', '설문 응답'], ['pcp_visit', '주치의 방문'], ['followup_done', '추가 검사 완료']
];
const SIDE = ['help_requested', 'read_failed', 'withdraw', 'review_done', 'followup_booked', 'link_requested', 'originals_erased', 'message_sent'];

const median = xs => { if (!xs.length) return null; const s = xs.slice().sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const hours = (a, b) => (new Date(b) - new Date(a)) / 36e5;
const r1 = x => x == null || isNaN(x) ? null : Math.round(x * 10) / 10;
const pct = (a, b) => b ? r1(100 * a / b) : null;

// per member: the first time each step happened
function members(events) {
  const by = new Map();
  for (const e of events) {
    if (!e.member_id) continue;
    if (!by.has(e.member_id)) by.set(e.member_id, { member: e.member_id, at: {}, center: null, withdrawn: false, wouldAuto: null, flagged: null, internal: null });
    const m = by.get(e.member_id);
    if (!m.at[e.type] || e.at < m.at[e.type]) m.at[e.type] = e.at;
    if (e.type === 'qr_issued' && e.meta && e.meta.center) m.center = e.meta.center;
    if (e.type === 'read_done' && e.meta) { m.wouldAuto = !!e.meta.wouldAuto; m.flagged = e.meta.flagged != null ? e.meta.flagged : null; m.internal = e.meta.internal != null ? e.meta.internal : (e.meta.items || []).length; }
    if (e.type === 'withdraw') m.withdrawn = true;
  }
  return [...by.values()];
}

function funnel(events, opts) {
  opts = opts || {};
  let ms = members(events);
  if (opts.center) ms = ms.filter(m => m.center === opts.center);
  const ids = new Set(ms.map(m => m.member)), ev = events.filter(e => !e.member_id || ids.has(e.member_id));
  const steps = STAGES.map(([type, ko], k) => {
    const reached = ms.filter(m => m.at[type]);
    const prev = k ? ms.filter(m => m.at[STAGES[k - 1][0]]) : null;
    const dt = k ? reached.filter(m => m.at[STAGES[k - 1][0]]).map(m => hours(m.at[STAGES[k - 1][0]], m.at[type])).filter(x => x >= 0) : [];
    return { type, ko, n: reached.length, fromPrev: prev && prev.length ? pct(reached.length, prev.length) : null, fromStart: pct(reached.length, ms.length), medianHoursFromPrev: r1(median(dt)) };
  });
  const n = t => ms.filter(m => m.at[t]).length;
  const side = Object.fromEntries(SIDE.map(t => [t, n(t)]));

  // survey answers (fixed choices only)
  const sv = ev.filter(e => e.type === 'survey_answered' && e.meta).map(e => e.meta);
  const count = (k, v) => sv.filter(a => a[k] === v).length;
  const helpful = sv.map(a => a.helpful).filter(x => typeof x === 'number');
  const survey = {
    answered: sv.length,
    shownToPcp: count('shown', 'yes'), notYet: count('shown', 'not_yet'), noPcp: count('shown', 'no_pcp'),
    pcpUsedNote: count('reaction', 'used'), pcpReadNote: count('reaction', 'read'),
    newToPcp: count('new_info', 'yes'),
    followupDone: count('followup', 'done'), followupScheduled: count('followup', 'scheduled'),
    helpfulAvg: helpful.length ? r1(helpful.reduce((a, b) => a + b, 0) / helpful.length) : null
  };
  // reviewer corrections, as counts: the accuracy of the reading on real forms
  const done = ev.filter(e => e.type === 'review_done' && e.meta && e.meta.decision === 'release');
  const st = done.map(e => e.meta.stats).filter(Boolean);
  const sum = f => st.reduce((a, s) => a + (f(s) || 0), 0);
  const corrected = { numeric: sum(s => s.corrected && s.corrected.numeric), polarity: sum(s => s.corrected && s.corrected.polarity), reading: sum(s => s.corrected && s.corrected.reading) };
  const rowsChecked = sum(s => s.confirmed) + corrected.numeric + corrected.polarity + corrected.reading;
  const accuracy = {
    reports: st.length, rowsChecked, corrected, dropped: sum(s => s.dropped),
    rowsCorrectedPct: pct(corrected.numeric + corrected.polarity + corrected.reading, rowsChecked),
    translationsChecked: sum(s => s.translationsConfirmed) + sum(s => s.translationsRewritten), translationsRewritten: sum(s => s.translationsRewritten)
  };
  const minutes = done.map(e => e.meta.minutes).filter(x => typeof x === 'number' && x >= 0);
  const costs = (opts.costs || []).filter(c => c && typeof c.usd === 'number');
  const read = ms.filter(m => m.wouldAuto != null), flagged = read.map(m => m.flagged).filter(x => x != null), internal = read.map(m => m.internal).filter(x => x != null);
  const released = n('note_released');
  return {
    members: ms.length, steps, side,
    pilot: {
      uploadRate: pct(n('upload_submitted'), n('consent')),
      releaseRate: pct(released, n('upload_submitted')),
      pcpRate: pct(n('pcp_visit'), released),
      followupRate: pct(n('followup_done'), released),
      newToPcpRate: pct(survey.newToPcp, survey.answered),
      reviewMinutesMedian: r1(median(minutes)),
      costPerReportUsd: costs.length ? Math.round(10000 * costs.reduce((a, c) => a + c.usd, 0) / costs.length) / 10000 : null,
      flaggedPerReport: flagged.length ? r1(flagged.reduce((a, b) => a + b, 0) / flagged.length) : null,
      // what the engine would have raised for US care (internal only in this pilot; a measure for the insurer stage)
      internalItemsPerReport: internal.length ? r1(internal.reduce((a, b) => a + b, 0) / internal.length) : null
    },
    survey, accuracy,
    review: { read: read.length, wouldAuto: read.filter(m => m.wouldAuto).length },
    endToEndMedianDays: r1(median(ms.filter(m => m.at.qr_issued && m.at.pcp_visit).map(m => hours(m.at.qr_issued, m.at.pcp_visit) / 24)))
  };
}

function csv(events) {
  const head = ['member', 'center', ...STAGES.map(s => s[0]), 'help_requested', 'withdrawn'];
  const esc = v => v == null ? '' : /[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v);
  const rows = members(events).map(m => [m.member, m.center, ...STAGES.map(s => m.at[s[0]] || ''), m.at.help_requested || '', m.withdrawn ? 1 : 0]);
  return [head, ...rows].map(r => r.map(esc).join(',')).join('\n') + '\n';
}

module.exports = { funnel, csv, members, STAGES, SIDE };
