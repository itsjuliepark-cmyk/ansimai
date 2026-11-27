/* Public guidance the note may quote: a short, fixed list of CDC and USPSTF statements, each shown only when the
   member's own report printed the related result as positive or high. The statements are general ("CDC recommends that
   people who ...") and carry their source. An entry reaches a released note or the member's Korean summary only after
   the clinical advisor approves it (status "approved" in guidance/public.v1.json); before that it appears in drafts,
   marked with *, so the advisor sees exactly where it would show. */
'use strict';
const fs = require('fs');
const path = require('path');
const R = require('./reader_core.js');

const FILE = path.join(__dirname, 'guidance', 'public.v1.json');
const LIB = JSON.parse(fs.readFileSync(FILE, 'utf8'));
const QUAL_POS = /양성|positive|reactive/i, QUAL_NEG = /음성|negative|non-?reactive/i;

// did the report itself mark this row the way the entry needs: P = positive, H = high
function marked(row, want) {
  const f = R.rdFlag(row.flag);
  if (want === 'H') return f === 'H';
  if (want === 'P') return f === 'P' || (QUAL_POS.test(String(row.value || '')) && !QUAL_NEG.test(String(row.value || '')));
  return false;
}

function forReport(rep, opts) {
  opts = opts || {};
  const rows = rep.meta.items.concat(rep.meta.other).filter(r => !R.rdHeld(r) && !r.date);
  return LIB.entries.filter(e => (!opts.approvedOnly || e.status === 'approved') && rows.some(r => e.when.keys.includes(r.key) && marked(r, e.when.mark)));
}

module.exports = { forReport, LIB, FILE, marked };
