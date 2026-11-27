/* Review of one reading by a team member, against the original pages: confirm or correct values, drop a row that is
   not a result, assign codes to findings the code tables do not cover, confirm or rewrite translations, and
   acknowledge report-level warnings (unread pages, a sex or birth year that differs from the member's answers).
   Edits change the reading (meta) only; finish() then recomputes record, codes, triage, note and summary, so a
   corrected value flows through exactly as a first read would. Every edit keeps what it replaced and who made it.
   A note is released only when every row and every translation has been confirmed (releaseBlockers). */
'use strict';
const R = require('./reader_core.js');
const T = require('./terminology.js');
const TR = require('./translate.js');
const { printedFlag } = require('./note.js');

class ReviewError extends Error { constructor(code, msg) { super(msg || code); this.code = code; } }

/* edits: [{ row, action: 'confirm' | 'set' | 'drop', value, unit }]
   assign: [{ row, icd, display }]          row = index into meta.items.concat(meta.other)
   extra:  { translations: [{ k, en }] (en omitted: confirm as written), ack: ['pages', 'identity'] } */
function applyEdits(meta, edits, assign, reviewer, at, extra) {
  extra = extra || {};
  const rows = meta.items.concat(meta.other), by = { id: reviewer.id, name: reviewer.name, at }, drop = new Set();
  const rowOf = n => Number.isInteger(n) && n >= 0 && n < rows.length ? rows[n] : null;
  for (const e of edits || []) {
    const r = rowOf(e.row);
    if (!r) throw new ReviewError('row', `no row ${e.row}`);
    if (e.action === 'drop') { drop.add(r); continue; }
    if (e.action === 'set') {
      const v = R.rdScrub(String(e.value == null ? '' : e.value)).replace(/\s+/g, ' ').trim();
      if (!v) throw new ReviewError('value', `empty value for row ${e.row}`);
      r.editedFrom = (r.editedFrom != null ? r.editedFrom : `${r.value}${r.unit && !String(r.value).includes(r.unit) ? ' ' + r.unit : ''}`);
      r.value = v; r.v0 = v; r.vko = ''; r.conv = false; delete r.orig;
      if (e.unit != null) { r.unit = String(e.unit).trim(); r.u0 = r.unit; }
      if (R.RD_BY[r.key]) R.rdConvert(r.key, r);   // a value typed in SI units is converted like a read one
      const c = R.RD_BY[r.key];
      if (c && c.range) { const n = R.rdNum(r.value); if (n == null || n < c.range[0] || n > c.range[1]) throw new ReviewError('range', `${r.key} ${r.value} is outside ${c.range.join(' to ')}`); }
    } else if (e.action !== 'confirm') throw new ReviewError('action', `unknown action ${e.action}`);
    r.check = []; delete r.xwhy; r.conf = 1; r.reviewed = by;
  }
  for (const a of assign || []) {
    const r = rowOf(a.row);
    if (!r) throw new ReviewError('row', `no row ${a.row}`);
    if (!T.icdShape(a.icd)) throw new ReviewError('icd', `${a.icd} is not an ICD-10-CM code`);
    r.assigned = (r.assigned || []).filter(x => x.icd !== a.icd).concat([{ icd: a.icd, display: String(a.display || '').slice(0, 200), by: reviewer.id, at }]);
    r.reviewed = r.reviewed || by;
  }
  if (drop.size) {
    meta.dropped_rows = (meta.dropped_rows || []).concat([...drop].map(r => ({ key: r.key, label: r.label, by: reviewer.id, at })));
    meta.items = meta.items.filter(r => !drop.has(r)); meta.other = meta.other.filter(r => !drop.has(r));
  }
  for (const t of extra.translations || []) TR.review(meta, String(t.k || ''), t.en == null ? null : t.en, reviewer, at, extra.known);
  for (const a of extra.ack || []) {
    if (!ACKS.includes(a)) throw new ReviewError('ack', `unknown acknowledgement ${a}`);
    meta.ack = [...new Set((meta.ack || []).concat(a))];
    meta.ackBy = Object.assign(meta.ackBy || {}, { [a]: by });
  }
  // the report-level checks again on the corrected values; rows a reviewer signed off stay signed off
  rows.forEach(r => { if (!r.reviewed) { delete r.xwhy; r.check = r.check.filter(k => k !== 'x'); } });
  delete meta.dateCheck;
  R.rdCross(meta, meta.ctx || {});
  meta.items.concat(meta.other).forEach(r => { if (r.reviewed) { r.check = []; delete r.xwhy; } });
  return meta;
}

const ACKS = ['pages', 'identity'];

// rows a reviewer must confirm one at a time against the page (the rest may be confirmed together): anything a check
// raised, results whose sign or grade is the whole message, readings that report a finding, results the report marked
function criticalRows(meta, outputs) {
  const rows = meta.items.concat(meta.other), out = new Set(), tri = outputs && outputs.triage;
  (tri ? tri.items : []).forEach(x => out.add(x.i));
  const QUAL = new Set(['hbsag', 'antihbs', 'antihbc', 'hbeag', 'hcv', 'hp_igg', 'hp_direct', 'uprot', 'fit', 'igra', 'hpv']);
  rows.forEach((r, i) => {
    if (QUAL.has(r.key) || r.fixedFrom || r.added || printedFlag(r)) out.add(i);
    if (R.RD_TEXT_KEYS.has(r.key) && !(outputs && outputs.coded && (outputs.coded.readings.find(x => x.i === i) || {}).normal)) out.add(i);
  });
  return [...out].sort((a, b) => a - b);
}

// what still stands between this report and release; [] when it may go out
function releaseBlockers(meta, outputs) {
  const out = [], rows = meta.items.concat(meta.other);
  const open = rows.map((r, i) => r.reviewed ? null : i).filter(i => i != null);
  if (open.length) out.push({ code: 'rows', ko: `원본과 대조하지 않은 항목 ${open.length}개`, rows: open });
  const tr = (outputs && outputs.translation) || [];
  const tOpen = tr.filter(t => !t.en || !t.confirmed);
  if (tOpen.length) out.push({ code: 'translation', ko: `확인하지 않은 번역 ${tOpen.length}개`, keys: tOpen.map(t => t.k) });
  const rr = (outputs && outputs.triage && outputs.triage.report) || [];
  const needAck = ACKS.filter(a => rr.includes(a) && !(meta.ack || []).includes(a));
  if (needAck.length) out.push({ code: 'ack', ko: needAck.map(a => a === 'pages' ? '읽지 못한 쪽 확인' : '본인 결과지인지 확인').join(', '), ack: needAck });
  return out;
}

// codes the reviewer assigned in this reading, for the lexicon proposal list
const assignedCodes = meta => meta.items.concat(meta.other).flatMap(r => (r.assigned || []).map(a => ({ key: r.key, text: r.value, icd: a.icd, display: a.display })));

module.exports = { applyEdits, assignedCodes, criticalRows, releaseBlockers, ReviewError, ACKS };
