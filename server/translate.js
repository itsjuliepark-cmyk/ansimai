/* Korean passages on a report, translated into English for the note to the member's US physician.
   The pilot's note only organizes and translates the member's own report, so every Korean sentence that reaches the
   note goes through here: the checkup physician's summary, endoscopy, imaging and pathology readings, result names and
   values the code tables do not cover, the center name.
   The LLM translates; it never codes, interprets or advises. A deterministic check then compares each pair for what
   must survive translation unchanged (numbers, grades, left and right, negation, positive or benign, suspicion,
   recommendation words). A pair that fails is shown to the reviewer first. In shadow review a team member confirms
   every pair against the original before the note can be released.
   Translations live in the reading itself (meta.tr), keyed by a hash of the Korean text, so a value corrected in
   review needs a new translation and an untouched one keeps its confirmation. */
'use strict';
const K = require('./crypto.js');

const HANGUL = /[가-힣]/;
const keyOf = ko => K.sha256(String(ko).replace(/\s+/g, ' ').trim()).slice(0, 16);
const MARK = 'Passages (JSON):';

function prompt(list) {
  return `You translate short passages from a Korean health checkup report into English for a US primary care physician.
Rules:
- Translate only. Do not add, drop, explain, soften or strengthen anything. Do not give advice or an opinion of your own.
- Keep every number exactly as written, as digits (sizes, counts, values, dates as YYYY-MM-DD). Keep units.
- Keep grade and category codes exactly (BI-RADS 4A, K-TIRADS 3, Lung-RADS 2, C2, O1, LA grade A).
- Keep left, right and both sides; keep every negation (없음, 음성, 미시행) and every positive or benign word (양성 means
  positive for a test result and benign for a lesion: choose by context); keep words of suspicion (의심) and of
  recommendation (권유, 권고, 요망, 필요) as "suspected" and "recommended".
- Use standard US clinical terms (e.g. 만성 표재성 위염 = chronic superficial gastritis, 장상피화생 = intestinal
  metaplasia, 저에코 = hypoechoic, 용종 = polyp, 조직검사 = biopsy).
- kind "name" is a test or facility name: give the usual English name, or a romanization for a proper noun.
- Never write a person's name, ID number or phone number; write [name] instead.
Return ONLY one JSON object, no prose: {"t": [{"i": number, "en": string}]} with one entry per passage.
${MARK}
${JSON.stringify(list.map((p, i) => ({ i: i + 1, kind: p.kind || 'text', ko: p.ko })))}`;
}

// numbers as values: "3,120.0" -> 3120, "1.6" -> 1.6, "2023-08-02" -> 2023, 8, 2
function numbers(s) {
  return (String(s).replace(/(\d),(?=\d{3}(?!\d))/g, '$1').match(/\d+(?:\.\d+)?/g) || []).map(Number).sort((a, b) => a - b);
}
const GRADE_SYS = /(BI-?RADS|K-?TI-?RADS|TI-?RADS|Lung-?RADS|LI-?RADS)/ig;
function grades(s) {
  const out = []; let m; GRADE_SYS.lastIndex = 0;
  while ((m = GRADE_SYS.exec(s))) {
    const after = s.slice(m.index + m[0].length, m.index + m[0].length + 24).match(/(\d[A-Ca-c]?)/);
    out.push(m[1].toUpperCase().replace(/-/g, '') + ':' + (after ? after[1].toUpperCase() : '?'));
  }
  return out.sort();
}
// what must carry over: [Korean pattern, English pattern, problem code]
const CARRY = [
  [/좌측|왼쪽|좌엽|좌상엽|좌하엽|좌\s*유방|좌유방|좌신|좌\s*갑상선/, /\bleft\b/i, 'side'],
  [/우측|오른쪽|우엽|우상엽|우중엽|우하엽|우\s*유방|우유방|우신|우\s*갑상선/, /\bright\b/i, 'side'],
  [/양측|양쪽/, /\b(bilateral|both)\b/i, 'side'],
  [/없음|없습니다|없고|없으며|음성|미시행|시행하지|안\s*함|아님|정상/, /\b(no|not|none|negative|without|normal|unremarkable|absent)\b/i, 'negation'],
  [/양성/, /\b(positive|benign)\b/i, 'polarity'],
  [/악성/, /\b(malignant|malignancy|cancer|carcinoma)\b/i, 'malignancy'],
  [/경도|경미/, /\b(mild|minimal|slight|slightly)\b/i, 'severity'],
  [/중등도/, /\bmoderate(ly)?\b/i, 'severity'],
  [/고도|중증|심한/, /\b(severe|severely|marked|markedly|advanced)\b/i, 'severity'],
  [/의심/, /\b(suspect|suspected|suspicious|possible|probable|rule out|r\/o|cannot be excluded|concern)\b/i, 'suspicion'],
  [/권유|권고|요망|필요|바랍니다/, /\b(recommend|recommended|advised|advise|needed|required|suggest|suggested|should)\b/i, 'recommendation']
];

// a number with its unit, in one shared vocabulary: "0.5 cm" and "5 mm" differ, "3년" is "3 years"
const UNITS_KO = [[/(\d+(?:\.\d+)?)\s*(cm|센티)/gi, 'cm'], [/(\d+(?:\.\d+)?)\s*(mm|밀리)/gi, 'mm'], [/(\d+(?:\.\d+)?)\s*년/g, 'y'], [/(\d+(?:\.\d+)?)\s*(개월|달)/g, 'mo'], [/(\d+(?:\.\d+)?)\s*주(?![\uAC00-\uD7A3])/g, 'w'], [/(\d+(?:\.\d+)?)\s*일(?![\uAC00-\uD7A3])/g, 'd']];
const UNITS_EN = [[/(\d+(?:\.\d+)?)\s*-?\s*(cm|centimet)/gi, 'cm'], [/(\d+(?:\.\d+)?)\s*-?\s*(mm|millimet)/gi, 'mm'], [/(\d+(?:\.\d+)?)\s*-?\s*(years?|yrs?)\b/gi, 'y'], [/(\d+(?:\.\d+)?)\s*-?\s*months?\b/gi, 'mo'], [/(\d+(?:\.\d+)?)\s*-?\s*weeks?\b/gi, 'w'], [/(\d+(?:\.\d+)?)\s*-?\s*days?\b/gi, 'd']];
const measures = (s, table) => table.flatMap(([re, u]) => [...String(s).matchAll(re)].map(m => `${+m[1]}${u}`)).sort();
// words in the English that the Korean does not support: a negation or a side added by the translation
const ADDED = [
  [/\b(no|not|none|negative|without|absent)\b/i, /없|음성|미시행|시행하지|안\s*함|아님|정상|없음|불가|않/, 'negation'],
  [/\bleft\b/i, /좌|왼/, 'side'], [/\bright\b/i, /우측|우엽|우상|우중|우하|오른|우\s*유방|우유방|우신|우\s*갑상선/, 'side'],
  [/\b(malignant|malignancy|cancer|carcinoma)\b/i, /악성|암/, 'malignancy']
];

// problems with one pair; [] when it passes. Never throws.
function check(ko, en, kind) {
  ko = String(ko || ''); en = String(en || '').trim();
  if (!en) return ['empty'];
  const out = [];
  if (HANGUL.test(en)) out.push('hangul');
  if (kind !== 'name' && numbers(ko).join(',') !== numbers(en).join(',')) out.push('numbers');
  if (grades(ko).join(',') !== grades(en).join(',')) out.push('grade');
  for (const [k, e, code] of CARRY) if (k.test(ko) && !e.test(en) && !out.includes(code)) out.push(code);
  if (kind !== 'name') {
    if (measures(ko, UNITS_KO).join(',') !== measures(en, UNITS_EN).join(',') && !out.includes('units')) out.push('units');
    for (const [e, k, code] of ADDED) if (e.test(en) && !k.test(ko) && !out.includes(code)) out.push(code);
  }
  if (en.length > Math.max(60, ko.length * 6)) out.push('length');
  return out;
}
const PROBLEM = {
  empty: '번역이 비어 있음', hangul: '번역에 한글이 남아 있음', numbers: '숫자가 원문과 다름', grade: '등급 표기가 원문과 다름',
  side: '좌우 표기가 원문과 다름', negation: '부정 표현(없음, 음성)이 빠지거나 원문에 없는데 생김', polarity: '양성 표현이 빠짐', suspicion: '"의심" 표현이 빠짐',
  malignancy: '악성 표현이 빠지거나 원문에 없는데 생김', severity: '정도(경도, 중등도, 고도)가 원문과 다름', units: '단위나 기간이 원문과 다름',
  recommendation: '권고 표현이 빠짐', length: '번역이 원문보다 지나치게 김'
};

// one LLM call for a list of passages [{ ko, kind }]; returns [{ ko, kind, en, problems }]
async function translate(C, list, signal) {
  if (!list.length) return [];
  const r = await C.s(prompt(list), { modelTier: 'default', signal });
  const txt = String(r.text || ''), a = txt.indexOf('{'), b = txt.lastIndexOf('}');
  let js = null;
  try { js = JSON.parse(txt.slice(a, b + 1)); } catch (e) { throw Object.assign(new Error('translation answer is not JSON'), { code: 'parse' }); }
  const by = new Map(((js && js.t) || []).filter(x => x && Number.isInteger(x.i)).map(x => [x.i, String(x.en || '').trim()]));
  return list.map((p, i) => { const en = by.get(i + 1) || ''; return { ko: p.ko, kind: p.kind || 'text', en, problems: check(p.ko, en, p.kind) }; });
}

// the stored translation for a Korean string, or null
function lookup(meta, ko) { const t = meta && meta.tr && meta.tr[keyOf(ko)]; return t && t.en ? t : null; }
function store(meta, results, source, at) {
  meta.tr = meta.tr || {};
  for (const x of results) {
    if (!x.en) continue;
    const k = keyOf(x.ko), prev = meta.tr[k];
    // a translation a reviewer confirmed or wrote stays unless the reviewer changes it
    if (prev && prev.by && source !== 'reviewer') continue;
    meta.tr[k] = { ko: x.ko, kind: x.kind || 'text', en: x.en, problems: x.problems || check(x.ko, x.en, x.kind), source, at };
  }
  return meta;
}
// a reviewer confirms a pair as is, or writes a better English text. known: the strings the note uses
// (translationState), so a reviewer can also write a translation the model never gave (a failed call, a corrected text)
function review(meta, k, en, reviewer, at, known) {
  if (!/^[0-9a-f]{16}$/.test(k)) throw Object.assign(new Error('bad key'), { code: 'translation' });
  meta.tr = meta.tr || {};
  if (!Object.prototype.hasOwnProperty.call(meta.tr, k)) {
    const u = (known || []).find(x => x && x.k === k);
    if (!u || en == null) throw Object.assign(new Error('no such translation'), { code: 'translation' });
    meta.tr[k] = { ko: u.ko, kind: u.kind || 'text', en: '', problems: [], source: 'reviewer', at };
  }
  const t = meta.tr[k];
  if (en != null) {
    const v = String(en).replace(/\s+/g, ' ').trim();
    if (!v || HANGUL.test(v)) throw Object.assign(new Error('translation must be English'), { code: 'translation_text' });
    if (v !== t.en) { t.before = t.before || t.en; t.en = v; t.source = 'reviewer'; }
  }
  t.problems = check(t.ko, t.en, t.kind);
  t.by = { id: reviewer.id, name: reviewer.name, at };
  return t;
}

module.exports = { HANGUL, keyOf, prompt, check, numbers, grades, translate, lookup, store, review, PROBLEM, MARK };
