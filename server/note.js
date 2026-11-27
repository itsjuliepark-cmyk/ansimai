/* The two things a member gets once a report is released:
     note     an English note for the member's US physician
     summary  the same report organized in Korean for the member, with questions to ask the physician
   Pilot scope (decided 2026-11-25): organize and translate the member's own report. Nothing here adds a new normal or
   abnormal judgment, predicts disease risk, or recommends a specific test or treatment, and the word "diagnosis" is
   used only to say this is not one. Flags and reference ranges are the ones printed by the Korean center. What the
   Korean checkup physician wrote is relayed as their words. Public guidance appears only for a result the report
   itself flagged, quoted from CDC or USPSTF with its source (server/guidance.js).
   No LLM writes this text: every line traces to a reader row, a reviewed translation (server/translate.js), a code
   table entry or a fixed sentence. The engine's own plan stays internal (reviewer console, metrics). */
'use strict';
const R = require('./reader_core.js');
const TR = require('./translate.js');
const G = require('./guidance.js');
const { reasonText } = require('./triage.js');

const PATIENT = '{PATIENT}';
// reference ranges in US wording ("30 이상" is "30 or more", "남 <90" is "M <90")
const WORDS = [[/약양성/g, 'weakly positive'], [/양성/g, 'positive'], [/음성/g, 'negative'], [/정상/g, 'normal'], [/이하/g, 'or less'], [/미만/g, '(below)'], [/이상/g, 'or more'], [/초과/g, '(above)'], [/남\s*/g, 'M '], [/여\s*/g, 'F ']];
function words(s) {
  let out = String(s == null ? '' : s);
  for (const [re, w] of WORDS) out = out.replace(re, w);
  return out.replace(/\s+/g, ' ').trim();
}
// a result value is mapped only when it is a bare test result word, optionally with its index ("양성 (3,120.0)");
// anything else in Korean ("이상" alone means abnormal, "양성" before a lesion means benign) goes to translation
const POLAR = { '약양성': 'weakly positive', '양성': 'positive', '음성': 'negative', '정상': 'normal' };
function valueWords(s) {
  const v = String(s == null ? '' : s).trim(), m = v.match(/^(약양성|양성|음성|정상)\s*(\([^()가-힣]*\))?$/);
  return m ? `${POLAR[m[1]]}${m[2] ? ' ' + m[2] : ''}` : v;
}
const QUAL = new Set(['hbsag', 'antihbs', 'antihbc', 'hbeag', 'hcv', 'hp_igg', 'hp_direct', 'uprot', 'fit', 'igra', 'hpv']);
const TYPES = [[/국가\s*건강\s*검진|일반\s*건강\s*검진/, 'National health screening'], [/종합\s*검진|건강\s*검진|체크업/, 'Comprehensive health checkup'], [/암\s*검진/, 'Cancer screening']];
const typeEn = s => { const hit = TYPES.find(([re]) => re.test(s || '')); return hit ? hit[1] : s && !TR.HANGUL.test(s) ? s : 'Health checkup'; };
// centers whose English name is fixed; any other name is translated like a passage (kind 'name')
const CENTERS = [];
const statusTag = st => st === 'approved' ? '' : '*';

// how the report marked a result: 'H', 'L', 'P' (positive or abnormal) or ''
function printedFlag(o) {
  const f = R.rdFlag(o.flag);
  if (f) return f;
  // the reader's own word reading: "Non-reactive" and "not detected" are negative, "Reactive" and "양성" positive
  if (QUAL.has(o.key) && R.rdWord(String(o.value || '')) === 'pos') return 'P';
  return '';
}
const FLAG_EN = { H: 'high', L: 'low', P: 'positive or abnormal' };
const flagKo = (o, f) => f === 'H' ? '높음' : f === 'L' ? '낮음' : f === 'P' ? (QUAL.has(o.key) || /양성/.test(o.value || '') ? '양성' : '이상') : '';

/* the note text, with a translator for Korean strings. tr(ko, kind) returns English or null (then the line shows the
   Korean as pending, and the report cannot be released until a reviewer provides the translation) */
function compose(rep, opts, tr) {
  opts = opts || {};
  const { meta, coded, triage } = rep;
  const final = !!(opts.review && opts.review.signedBy) || triage.decision === 'auto';
  const T = (s, kind) => {
    const v = String(s == null ? '' : s).trim();
    if (!v) return '';
    const w = kind === 'value' ? valueWords(v) : kind === 'ref' ? words(v) : v;
    if (!TR.HANGUL.test(w)) return w;
    return tr(v, kind === 'value' || kind === 'ref' ? 'text' : kind) || `[translation pending] ${v}`;
  };
  const out = [];
  out.push(final ? 'KOREAN HEALTH CHECKUP RESULTS: ENGLISH TRANSLATION' : 'KOREAN HEALTH CHECKUP RESULTS: ENGLISH TRANSLATION (DRAFT, not for release until checked)');
  out.push('Not a diagnosis or medical advice. Translated and organized from the patient\'s own Korean report; nothing has been added or interpreted.');
  out.push('');
  const sex = meta.sex || (rep.result && rep.result.profile && rep.result.profile.sex) || '';
  const by = meta.birthYear || (rep.result && rep.result.profile && rep.result.profile.birthYear) || null;
  out.push(`Patient: ${PATIENT}.${by ? ` Born ${by}.` : ''}${sex ? ` ${sex === 'F' ? 'Female' : 'Male'}.` : ''} Preferred language: Korean.`);
  const center = !meta.center ? '' : (CENTERS.find(([re]) => re.test(meta.center)) || [])[1] || T(meta.center, 'name');
  out.push(`Checkup: ${typeEn(meta.type)}${center ? ' at ' + center : ''}, South Korea. Exam date ${meta.date || 'not printed'}.`);
  out.push(`Prepared by the Ansim pilot team: AI read the original report and translated it${final && opts.review && opts.review.signedBy ? `; ${opts.review.signedBy} (team member, not a physician) checked every line against the original on ${opts.review.date}` : ''}.`);

  if (meta.summary) {
    out.push('', 'Summary written by the Korean checkup physician (translated)');
    out.push(`"${T(meta.summary, 'text')}"`);
  }
  const obs = coded.observations.filter(o => !o.held && !o.date).concat(coded.other.map(o => Object.assign({ past: [] }, o)));
  const line = o => {
    const name = o.term || T(o.label, 'name');
    const val = T(o.value, 'value'), unit = o.unit && !String(o.value).includes(o.unit) && /\d/.test(String(o.value)) ? ' ' + o.unit : '';
    const f = printedFlag(o), ref = o.ref ? `; Korean reference ${T(o.ref, 'ref')}` : '';
    const past = (o.past || []).length ? `; earlier ${o.past.map(x => `${T(x.value, 'value')} (${x.date})`).join(', ')}` : '';
    return `- ${name}: ${val}${unit}${f ? ` [${FLAG_EN[f]} on the Korean report]` : ''}${ref}${past}${o.loinc ? `. LOINC ${o.loinc}${statusTag(o.loincStatus)}` : ''}`;
  };
  const flagged = obs.filter(o => printedFlag(o)), rest = obs.filter(o => !printedFlag(o));
  if (flagged.length) { out.push('', 'Results flagged on the Korean report'); flagged.forEach(o => out.push(line(o))); }
  const reads = coded.readings.filter(r => !r.held);
  const now = reads.filter(r => !r.date), earlier = reads.filter(r => r.date);
  if (now.length) {
    out.push('', 'Endoscopy, imaging and pathology readings (translated)');
    now.forEach(r => {
      const codes = r.found.filter(f => f.icd).map(f => `${f.icd}${statusTag(f.status)} (${f.en})`);
      out.push(`- ${r.term}: "${T(r.text, 'text')}"${codes.length ? ` Suggested ICD-10-CM: ${codes.join('; ')}.` : ''}`);
    });
  }
  if (rest.length) { out.push('', 'Other results (not flagged on the Korean report)'); rest.forEach(o => out.push(line(o))); }
  const datedObs = coded.observations.filter(o => !o.held && o.date);
  if (earlier.length || datedObs.length) {
    out.push('', 'Earlier tests listed on the report');
    earlier.forEach(r => out.push(`- ${r.term} (${r.date}): "${T(r.text, 'text')}"`));
    datedObs.forEach(o => out.push(`- ${o.term} (${o.date}): ${T(o.value, 'value')}${o.unit && !String(o.value).includes(o.unit) ? ' ' + o.unit : ''}`));
  }
  const qs = questions(rep, T);
  if (qs.length) {
    out.push('', 'Questions the patient would like to discuss');
    qs.forEach((q, k) => out.push(`${k + 1}. ${q.en}`));
  }
  // drafts show every entry that would apply (marked *), so the advisor sees where it lands; a released note only the
  // approved ones
  const gd = G.forReport(rep, { approvedOnly: final });
  if (gd.length) {
    out.push('', 'Public guidance for reference (general statements, not specific to this patient)');
    gd.forEach(g => out.push(`- ${g.org} (${g.year}), ${g.title}: ${g.en}${g.status === 'approved' ? '' : '*'} ${g.url}`));
  }
  if (!final) {
    const held = triage.items.filter(x => x.reasons.length || x.risks.length);
    if (held.length || triage.report.length) {
      out.push('', 'For the reviewing team member (removed on release)');
      triage.report.forEach(c => out.push(`- ${reasonText(c, 'en')}`));
      held.forEach(x => out.push(`- ${R.RD_BY[x.key] ? R.RD_BY[x.key].en : x.label} (page ${x.page || '?'}): ${x.reasons.map(c => reasonText(c, 'en')).join('; ')}${x.risks.length ? '; check for ' + x.risks.join(', ') : ''}`));
    }
  }
  out.push('', 'About this note');
  out.push('- Reference ranges and high, low or positive marks are the ones printed by the Korean checkup center; ranges can differ from US laboratories.');
  out.push('- LOINC and ICD-10-CM codes are suggestions to help record keeping, matched to what the report says. Codes and guidance marked * are pending review by the clinical advisor.');
  out.push(`- Prepared by the Ansim pilot team, a free student project at Harvard. Not a service of the Korean checkup center.${opts.contact ? ' Contact: ' + opts.contact + '.' : ''}`);
  return { status: final ? 'final' : 'draft', text: out.join('\n') };
}

/* questions the member can bring to the physician, in English for the physician and Korean for the member. Each one
   restates something printed on the report; none suggests an answer. */
function questions(rep, T) {
  const { meta, coded } = rep, out = [];
  if (meta.summary) out.push({ kind: 'summary', en: `My Korean checkup physician wrote: "${T(meta.summary, 'text')}" What do you suggest I do about this here?`, ko: `검진 의사 소견에 "${meta.summary}"라고 적혀 있어요. 미국에서는 어떻게 하면 좋을까요?` });
  coded.readings.filter(r => !r.held && !r.normal && !r.date).forEach(r => {
    const ko = (R.RD_BY[r.key] || {}).ko || r.label;
    out.push({ kind: 'reading', key: r.key, en: `My ${r.term.toLowerCase()} in Korea showed: "${T(r.text, 'text')}" Does this need any follow-up?`, ko: `${ko} 결과에 "${r.text}"라고 나왔어요. 추가로 확인할 것이 있을까요?` });
  });
  const flagged = coded.observations.filter(o => !o.held && !o.date).concat(coded.other).filter(o => printedFlag(o));
  if (flagged.length) {
    const en = flagged.slice(0, 8).map(o => `${o.term || T(o.label, 'name')} ${T(o.value, 'value')}${o.unit && !String(o.value).includes(o.unit) ? ' ' + o.unit : ''} (${FLAG_EN[printedFlag(o)]})`).join(', ');
    const ko = flagged.slice(0, 8).map(o => `${o.label} ${o.value}${o.unit && !String(o.value).includes(o.unit) ? ' ' + o.unit : ''}(${flagKo(o, printedFlag(o))})`).join(', ');
    out.push({ kind: 'flagged', en: `These results were marked on my Korean report: ${en}${flagged.length > 8 ? ', and others listed above' : ''}. Do any of them need follow-up?`, ko: `결과지에 표시된 항목이 있어요: ${ko}${flagged.length > 8 ? ' 외' : ''}. 이 중에 다시 확인할 것이 있을까요?` });
  }
  out.push({ kind: 'records', en: 'Can these results be added to my medical record here?', ko: '이 결과를 미국 진료 기록에 남겨 주실 수 있을까요?' });
  return out.slice(0, 7);
}

// the Korean strings the note needs and has no translation for yet: [{ ko, kind }]
function needs(rep) {
  const miss = new Map(), meta = rep.meta;
  compose(rep, {}, (ko, kind) => { const t = TR.lookup(meta, ko); if (!t) miss.set(TR.keyOf(ko), { ko, kind: kind || 'text' }); return t ? t.en : null; });
  return [...miss.values()];
}
// translation state for review and release: every Korean string the note uses, with its stored translation
function translationState(rep) {
  const meta = rep.meta, used = new Map();
  compose(rep, {}, (ko, kind) => { used.set(TR.keyOf(ko), { ko, kind: kind || 'text' }); const t = TR.lookup(meta, ko); return t ? t.en : null; });
  return [...used.entries()].map(([k, u]) => {
    const t = (meta.tr || {})[k];
    return { k, ko: u.ko, kind: u.kind, en: t ? t.en : null, source: t ? t.source : null, problems: t ? t.problems || [] : ['missing'], confirmed: !!(t && t.by), by: t && t.by ? t.by.name : null };
  });
}

function buildNote(rep, opts) {
  return compose(rep, opts, ko => { const t = TR.lookup(rep.meta, ko); return t ? t.en : null; });
}

// what the member sees in Korean once the report is released: their own report, organized, and the questions
function memberSummary(rep) {
  const { meta, coded } = rep;
  const T = (s, kind) => { const t = TR.lookup(meta, s); return t ? t.en : (kind === 'value' ? valueWords(s) : s); };
  const obs = coded.observations.filter(o => !o.held && !o.date).concat(coded.other);
  const flagged = obs.filter(o => printedFlag(o)).map(o => ({ name: o.label, value: o.value, unit: o.unit && !String(o.value).includes(o.unit) ? o.unit : '', flag: flagKo(o, printedFlag(o)), ref: o.ref || '' }));
  const readings = coded.readings.filter(r => !r.held).map(r => ({ name: (R.RD_BY[r.key] || {}).ko || r.label, text: r.text, normal: !!r.normal, date: r.date || null }));
  return {
    exam: { center: meta.center || '', date: meta.date || '' },
    physician: meta.summary || '',
    flagged, readings, total: obs.length + readings.length,
    questions: questions(rep, T).map(q => ({ ko: q.ko, en: q.en })),
    guidance: G.forReport(rep, { approvedOnly: true }).map(g => ({ org: g.org, year: g.year, title: g.title, ko: g.ko, url: g.url }))
  };
}

// a printable page of the note (print to PDF from the browser); every character escaped
function noteHtml(note, opts) {
  opts = opts || {};
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const name = opts.name ? esc(opts.name) : '<span class="ph">(name appears on the copy given to the patient)</span>';
  const lines = note.text.split('\n'), title = esc(lines[0]);
  const H = /^(Summary written|Results flagged|Endoscopy, imaging|Other results|Earlier tests|Questions the patient|Public guidance|For the reviewing|About this note)/;
  const body = lines.slice(1).map(l => {
    if (!l) return '';
    const e = esc(l).replace(esc(PATIENT), name).replace(/(https:\/\/[^\s<]+)/g, '<a href="$1">$1</a>');
    return H.test(l) ? `<h2>${e}</h2>` : /^(- |\d+\. )/.test(l) ? `<p class="li">${e}</p>` : `<p>${e}</p>`;
  }).join('\n');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><base target="_blank"><title>${title}</title><style>body{font:14px/1.55 -apple-system,Segoe UI,Helvetica,Arial,sans-serif;max-width:760px;margin:28px auto;padding:0 16px;color:#111}h1{font-size:18px;line-height:1.3}h2{font-size:15px;margin-top:22px;border-bottom:1px solid #ccc;padding-bottom:2px}p{margin:4px 0}.li{padding-left:16px;text-indent:-10px}.draft{color:#a40000}.ph{color:#777;font-style:italic}a{color:#0b5cad;word-break:break-all}@media print{body{margin:0;font-size:12px}a{color:#111}}</style></head><body><h1 class="${note.status === 'draft' ? 'draft' : ''}">${title}</h1>\n${body}</body></html>`;
}
// the note as plain text with the patient's name filled in
const noteText = (note, name) => note.text.replace(PATIENT, name || '(name)');

module.exports = { buildNote, memberSummary, noteHtml, noteText, needs, translationState, questions, printedFlag, words, PATIENT };
