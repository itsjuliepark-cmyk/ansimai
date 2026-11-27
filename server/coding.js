/* Coding one report: every result the reader kept, with its US code, and what is left without one.
   observations  numeric and qualitative results with LOINC (from the reader key)
   readings      endoscopy, imaging and cytology text with the ICD-10-CM codes the engine parser found in it
   plan          the engine's items (urgent, now, next) with ICD-10-CM and CPT; internal only in the pilot, never in the note
   unmapped      text that describes a finding but carries no code; goes to physician review
   Each code carries its review status from terminology/codes.v1.json. */
'use strict';
const R = require('./reader_core.js');
const T = require('./terminology.js');

// a sentence that says nothing abnormal: organs listed, then "no finding" (Korean report wording or US wording)
const ORGANS = '(?:간|담낭|췌장|비장|신장|양측|좌측|우측|갑상선|위|대장|자궁경부|유방|폐|심장|그\\s*외)';
const NORMAL_SENT = [
  new RegExp(`^(?:${ORGANS}[\\s,]*)*(?:특이|이상)\\s*소견\\s*(?:은|이)?\\s*없(?:음|습니다)?$`),
  /^정상(?:\s*(?:동리듬|위\s*점막|소견|범위|대장\s*점막))?$/,
  /^조직\s*검사\s*(?:미시행|시행하지\s*않음|안\s*함)$/,
  /^(?:간\s*내\s*)?(?:용종|결절|종괴|병변)\s*(?:은|이)?\s*없(?:음|습니다)?$/,
  /^비장\s*크기\s*정상$/,
  /^(?:종괴나\s*미세석회화|미세석회화)\s*없(?:음|습니다)?$/,
  /^(?:BI-?RADS|K-?TIRADS|Lung-?RADS)\s*1$/i,
  /^(?:지방형\s*유방\s*\(A\)|산재성\s*섬유선\s*조직\s*\(B\))$/,
  /^정상\s*\(NILM\)$|^NILM\s*\(정상\)$/,
  /^HPV\s*(?:검사)?\s*:?\s*음성$/i,
  /^관상동맥\s*석회화\s*점수\s*0\s*(?:\(Agatston\))?$/,
  /^(?:no\s+(?:significant|abnormal|suspicious)\s+(?:findings?|abnormalit(?:y|ies)|lesions?)|unremarkable(?:\s+study)?|within\s+normal\s+limits|normal(?:\s+study)?|negative\s+for\s+intraepithelial\s+lesion\s+or\s+malignancy(?:\s*\(NILM\))?|NILM)$/i
];
const sentences = s => String(s || '').split(/[.\n。]+/).map(x => x.trim().replace(/[,\s]+$/, '')).filter(Boolean);
const isNormalText = s => { const ss = sentences(s); return ss.length > 0 && ss.every(x => NORMAL_SENT.some(re => re.test(x))); };

function codeReport(meta, raw, rec, result, list) {
  list = list || T.readList();
  const st = (system, code) => code ? T.statusOf(system, code, list) : null;
  const lineOf = i => { const j = raw.map.indexOf(i); return j >= 0 ? rec.lines[j] : null; };
  const observations = [], readings = [], unmapped = [];
  meta.items.forEach((it, i) => {
    const c = R.RD_BY[it.key], ln = lineOf(i), held = R.rdHeld(it);
    const found = ln ? ln.found.map(f => ({ k: f.k, en: f.en, icd: f.icd || null, status: st('ICD-10-CM', f.icd), via: 'engine' })) : [];
    if (R.RD_TEXT_KEYS.has(it.key)) {
      // the engine's codes first; the lexicon adds conditions the engine does not code, never a second copy
      T.lexFindings(it.key, it.value).forEach(f => { if (!found.some(x => x.icd === f.icd)) found.push(Object.assign(f, { status: st('ICD-10-CM', f.icd) })); });
      // codes a reviewing physician assigned to this reading
      (it.assigned || []).forEach(a => { if (!found.some(x => x.icd === a.icd)) found.push({ k: 'assigned', en: a.display || a.icd, icd: a.icd, status: st('ICD-10-CM', a.icd), via: 'reviewer' }); });
      const coded = found.filter(f => f.icd), normal = isNormalText(it.value);
      const r = { i, key: it.key, label: it.label, term: c.en, text: it.value, date: it.date || null, page: it.page, found, normal, held };
      readings.push(r);
      // a finding with no code at all; a reading the engine coded is kept even if some sentences are uncoded
      // (a reading a physician confirmed without a code passes as written)
      if (!normal && !coded.length && !held && !it.reviewed) unmapped.push({ i, key: it.key, label: it.label, text: it.value, page: it.page, reason: 'no_code' });
      return;
    }
    observations.push({ i, key: it.key, label: it.label, term: c.en, value: it.value, unit: it.unit, ref: it.ref, flag: it.flag, date: it.date || null, page: it.page,
      loinc: c.loinc || null, loincStatus: st('LOINC', c.loinc), found, held, past: it.past || [] });
  });
  // results outside the rules (tumour markers, TSH, others): coded when the key has a LOINC; an uncoded result the
  // report itself marks abnormal is a finding without a code
  const other = meta.other.map((o, j) => {
    const c = R.RD_BY[o.key], lx = !(c && c.loinc) ? T.lexObservation(o.label) : null;
    const loinc = (c && c.loinc) || (lx && lx.loinc) || null;
    const row = { j, key: o.key, label: o.label, term: c ? c.en : lx ? lx.en : null, value: o.value, unit: o.unit, ref: o.ref, flag: o.flag, page: o.page, loinc, loincStatus: st('LOINC', loinc), via: lx ? 'lexicon' : 'reader' };
    if (!row.loinc && R.rdFlag(o.flag)) unmapped.push({ j, key: o.key, label: o.label, text: `${o.value}${o.unit ? ' ' + o.unit : ''}`, page: o.page, reason: 'abnormal_no_code' });
    return row;
  });
  const plan = result.items.filter(x => ['urgent', 'now', 'next'].includes(x.tier)).map(x => ({
    id: x.id, rule: x.rule, tier: x.tier, source: x.source, title: x.title.en, pcp: x.pcp,
    icd: (x.icd || []).map(code => ({ code, status: st('ICD-10-CM', code) })), cpt: (x.tests || []).map(t => ({ name: t.n, code: t.cpt })), evidence: x.evidence || []
  }));
  const codes = [].concat(observations.filter(o => o.loinc).map(o => ({ system: 'LOINC', code: o.loinc, status: o.loincStatus })),
    other.filter(o => o.loinc).map(o => ({ system: 'LOINC', code: o.loinc, status: o.loincStatus })),
    readings.flatMap(r => r.found.filter(f => f.icd).map(f => ({ system: 'ICD-10-CM', code: f.icd, status: f.status }))));
  // the plan stays internal in the pilot (reviewer console, metrics): its codes never reach the note, so they do not
  // count as codes in use
  return { observations, other, readings, plan, unmapped, codes, unapproved: [...new Set(codes.filter(c => c.status !== 'approved').map(c => `${c.system}|${c.code}`))] };
}

module.exports = { codeReport, isNormalText, sentences };
