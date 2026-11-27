/* Reader core for the server: the pure half of src/reader.js, loaded as is.
   src/reader.js stays the single source of truth for the prompts, normalization, cross-checks and the raw record
   shape. Everything above the "screens" marker is pure apart from rdIntake/rdClaude, which touch the browser only
   when called, and the server never calls them. evals/inject.js and evals/build_page.sh cut the file the same way. */
'use strict';
const fs = require('fs');
const path = require('path');

const SRC = path.join(__dirname, '..', 'src', 'reader.js');
const MARK = '/* ---------- screens';
const EXPORTS = ['RD_CANON', 'RD_REF', 'RD_BY', 'RD_CRIT', 'RD_TEXT_KEYS', 'RD_XWHY', 'RD_GRADE', 'rdPrompt', 'rdVerifyPrompt', 'rdJSON', 'rdMerge',
  'rdExtract', 'rdVerify', 'rdVerifyApply', 'rdNormalize', 'rdCross', 'rdRaw', 'rdScrub', 'rdNum', 'rdWord', 'rdFlag', 'rdRef', 'rdHeld', 'rdNeedsCheck', 'rdSameMeaning', 'rdConvert',
  'rdTextOK', 'rdResultPage', 'RD_PAGES_PER_CALL', 'rdSalvage', 'rdParse'];

function load() {
  const all = fs.readFileSync(SRC, 'utf8');
  const cut = all.indexOf(MARK);
  if (cut < 0) throw new Error(`reader_core: marker "${MARK}" not found in src/reader.js`);
  // rdNeedsCheck sits just before the marker; everything the server needs is above it
  const body = all.slice(0, cut);
  // eslint-disable-next-line no-new-func
  return new Function(`${body}\nreturn { ${EXPORTS.join(', ')} };`)();
}

module.exports = load();
