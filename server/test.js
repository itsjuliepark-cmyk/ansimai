/* Server pipeline tests: no network, no SDK needed. Run: node server/test.js */
'use strict';
const fs = require('fs');
const path = require('path');
const A = require('../engine.js');
const P = require('../personas.js');
const R = require('./reader_core.js');
const L = require('./llm.js');
const T = require('./terminology.js');
const { readReport, batches } = require('./pipeline.js');
const { isNormalText } = require('./coding.js');
const { itemRisks } = require('./triage.js');

const ROOT = path.join(__dirname, '..');
const ASOF = '2026-11-23';
let ok = 0, bad = 0;
const eq = (a, b, m) => { if (JSON.stringify(a) === JSON.stringify(b)) ok++; else { bad++; console.log('FAIL', m, JSON.stringify(a), '!=', JSON.stringify(b)); } };
const yes = (v, m) => eq(!!v, true, m);
const clone = o => JSON.parse(JSON.stringify(o));

const persona = id => P.PERSONAS.find(p => p.id === id);
const pagesOf = s => s.pages.map((f, i) => ({ n: i + 1, images: [fs.readFileSync(path.join(ROOT, f))] }));
const jsonOf = s => JSON.parse(fs.readFileSync(path.join(ROOT, s.pre), 'utf8'));
const memberOf = p => ({ ref: 'M-' + p.id, country: p.country, birthYear: p.birthYear, birthMonth: p.birthMonth, sex: p.sex, arrivalYear: p.arrivalYear, plan: p.plan, answers: p.answers });
const SAMPLES = ['baek', 'ha', 'yoon', 'namgoong'];
const TRANSLATED = JSON.parse(fs.readFileSync(path.join(ROOT, 'sample', 'translations.json'), 'utf8')).translate;
const run = (id, json, opts) => { const p = persona(id); return readReport({ id, dataClass: 'synthetic', pages: pagesOf(p.sample), member: memberOf(p) }, Object.assign({ llm: L.replay({ extract: [json || jsonOf(p.sample)], translate: (opts && opts.dict) || {} }), asOf: ASOF }, opts)); };
const itemOf = (rep, key) => rep.triage.items.find(x => x.key === key);

(async () => {
  /* ---------- 1. parity: the server reads exactly as the demo does ---------- */
  for (const id of SAMPLES) {
    const p = persona(id), j = jsonOf(p.sample), rep = await run(id);
    const meta = R.rdNormalize(clone(j), { birthYear: p.birthYear, sex: p.sex, asOf: ASOF });
    eq(rep.raw.lines, R.rdRaw(meta, ASOF).lines, `${id}: raw record same as demo path`);
    eq(rep.result.items.map(i => i.id + ':' + i.tier), A.evaluate(Object.assign({}, memberOf(p), { claims: {}, record: A.parseRecord(R.rdRaw(meta, ASOF)) }), { asOf: ASOF }).items.map(i => i.id + ':' + i.tier), `${id}: same plan as the engine on the demo path`);
    eq(rep.triage.items.length, 0, `${id}: clean sample has no flagged rows`);
    eq(rep.triage.decision, 'md_review', `${id}: shadow mode sends every report to review`);
    yes(rep.note.text.startsWith('KOREAN HEALTH CHECKUP RESULTS: ENGLISH TRANSLATION (DRAFT'), `${id}: draft until reviewed`);
    eq(/[가-힣]{2,}\s*(님|씨)|\d{6}-\d{7}|010-\d{4}/.test(rep.note.text), false, `${id}: no name pattern, resident number or phone in the note`);
  }
  const kimLike = await run('namgoong');
  yes(kimLike.note.text.includes('LOINC 4548-4'), 'A1c carries its LOINC');
  yes(kimLike.note.text.includes('R93.2* (Liver nodule 1.6 cm)'), 'liver nodule coded as an imaging finding (R93.2), not hepatomegaly');
  yes(kimLike.note.text.includes('K29.30* (Chronic superficial gastritis without bleeding)'), 'lexicon codes the EGD finding the engine leaves uncoded');
  yes(kimLike.coded.plan.some(x => x.id === 'hbv_relink'), 'the engine still computes its plan (internal)');
  eq(kimLike.audit.calls.map(c => c.kind), ['extract', 'verify', 'translate'], 'one extraction, one second look, one translation call');

  /* ---------- 1b. pilot scope: organize and translate, nothing added ---------- */
  {
    const rep = await run('namgoong', null, { dict: TRANSLATED }), txt = rep.note.text;
    eq(rep.translation.filter(t => !t.en).length, 0, 'every Korean string the note needs is translated');
    eq(rep.translation.filter(t => t.problems.length).length, 0, 'sample translations pass the carry-over check');
    eq(/[가-힣]/.test(txt), false, 'no Korean left in the note');
    yes(txt.includes('Not a diagnosis or medical advice'), 'the note says it is not a diagnosis');
    yes(txt.includes('Summary written by the Korean checkup physician (translated)') && txt.includes('"Hepatitis B; liver nodule 1.6 cm; AFP 11.2: gastroenterology visit and contrast-enhanced CT or MRI recommended."'), 'the Korean physician\'s own words, translated');
    yes(txt.includes('[high on the Korean report]') && txt.includes('[positive or abnormal on the Korean report]'), 'flags are the ones the report printed');
    eq(/Recommended follow-up|Evidence:|CPT /.test(txt), false, 'no engine recommendation, evidence list or CPT code in the note');
    eq(kimLike.coded.plan.map(p => p.title).filter(t => txt.includes(t)), [], 'no engine plan title in the note');
    yes(txt.includes('Questions the patient would like to discuss') && txt.includes('My Korean checkup physician wrote:'), 'questions restate the report');
    yes(/CDC \(2023\).*\*/.test(txt), 'HBsAg positive: CDC guidance shows in the draft, marked pending');
    const sm = rep.summary;
    eq(sm.guidance, [], 'unapproved guidance never reaches the member');
    yes(sm.flagged.some(f => f.flag === '양성') && sm.flagged.some(f => f.flag === '높음'), 'member summary lists what the report marked');
    eq(JSON.stringify(sm).includes('간 초음파 6개월마다'), false, 'member summary carries no engine recommendation');
    yes(sm.questions.length >= 3 && sm.questions.every(q => q.ko && q.en), 'questions in Korean and English');
    eq(txt.includes('{PATIENT}'), true, 'the name is added only when the note is handed out');
    const N = require('./note.js');
    yes(N.noteHtml(rep.note, { name: '<b>홍길동</b>' }).includes('&lt;b&gt;홍길동&lt;/b&gt;'), 'the name is escaped on the page');
  }

  /* ---------- 1c. translation check: what must survive translation ---------- */
  {
    const TR = require('./translate.js');
    eq(TR.check('좌측 유방 1.1 cm 종괴 (BI-RADS 4A): 조직검사 권유.', 'Left breast 1.1 cm mass (BI-RADS 4A): biopsy recommended.'), [], 'a faithful translation passes');
    eq(TR.check('좌측 유방 1.1 cm 종괴 (BI-RADS 4A): 조직검사 권유.', 'Right breast 1.1 cm mass (BI-RADS 4A): biopsy recommended.'), ['side'], 'left turned into right is caught');
    yes(TR.check('간 우엽 1.6 cm 결절.', 'Right lobe nodule 1.0 cm.').includes('numbers'), 'a changed size is caught');
    eq(TR.check('BI-RADS 4A, 조직검사 권유.', 'BI-RADS 4B, biopsy recommended.'), ['grade'], 'a changed grade is caught');
    eq(TR.check('특이 소견 없음.', 'Significant findings.'), ['negation'], 'a dropped negation is caught');
    eq(TR.check('위암 의심.', 'Gastric cancer.'), ['suspicion'], 'a dropped "suspected" is caught');
    yes(TR.check('HBs 항원 양성.', 'HBs antigen negative.').includes('polarity'), 'positive turned negative is caught');
    yes(TR.check('추가 검사 필요.', '추가 검사 필요.').includes('hangul'), 'an untranslated answer is caught');
    // a bad translation keeps the report in review even in gated mode
    const bad = Object.assign({}, TRANSLATED, { '좌측 1시 방향 1.1 cm 불규칙한 저에코 종괴, BI-RADS 4A. 조직검사 권유.': 'Right breast 1 o\'clock: 1.1 cm irregular mass, BI-RADS 4A. Biopsy recommended.' });
    const rep = await run('ha', null, { dict: bad, policy: { mode: 'gated' } });
    eq([rep.triage.decision, rep.triage.report.includes('translation')], ['md_review', true], 'a translation that fails the check holds the report');
    yes(rep.translation.some(t => t.problems.includes('side')), 'the problem is named for the reviewer');
    // no answer from the model: pending, never a failed reading
    const C = L.replay({ extract: [jsonOf(persona('ha').sample)] }); C.s = (orig => async (pr, o) => { if (/^You translate/.test(pr)) throw Object.assign(new Error('x'), { code: 'overloaded' }); return orig(pr, o); })(C.s.bind(C));
    const r2 = await readReport({ id: 't', dataClass: 'synthetic', pages: pagesOf(persona('ha').sample), member: memberOf(persona('ha')) }, { llm: C, asOf: ASOF });
    eq([r2.meta.trError, r2.translation.every(t => !t.en), r2.note.text.includes('[translation pending]')], ['overloaded', true, true], 'a failed translation call leaves the strings pending for the reviewer');
  }

  /* ---------- 1c-2. review findings (2026-11-25): words that change meaning ---------- */
  {
    const TR = require('./translate.js'), N = require('./note.js');
    eq([N.printedFlag({ key: 'hcv', value: 'Non-reactive', flag: '' }), N.printedFlag({ key: 'hbsag', value: 'Not detected', flag: '' }), N.printedFlag({ key: 'hbsag', value: 'Reactive (3.2)', flag: '' })], ['', '', 'P'], '"Non-reactive" and "not detected" are not positive');
    yes(TR.check('악성 의심', 'Suspected benign.').includes('malignancy'), 'malignant turned benign is caught');
    yes(TR.check('3년 후 추적 검사 권유.', 'Follow-up in 3 months recommended.').includes('units'), 'years turned months is caught');
    yes(TR.check('중등도 지방간.', 'Mild fatty liver.').includes('severity'), 'moderate turned mild is caught');
    yes(TR.check('조직검사 시행.', 'No biopsy.').includes('negation'), 'a negation the Korean does not have is caught');
    yes(TR.check('간 결절 1.6 cm.', 'Left liver nodule 1.6 cm.').includes('side'), 'a side the Korean does not have is caught');
    eq(TR.check('6개월 후 재검 권유.', 'Recheck in 6 months recommended.'), [], 'a faithful time interval passes');
    // a lone 이상 (abnormal) or 양성 before a lesion is never mapped by word; it goes to translation
    const j = clone(jsonOf(persona('namgoong').sample)); j.items.push({ key: 'other', label: '심전도 판정', value: '이상', unit: '', ref: '', flag: '', page: 1, confidence: 0.95 });
    const rep = await run('namgoong', j, { dict: TRANSLATED });
    eq([rep.note.text.includes('or more'), rep.translation.some(t => t.ko === '이상')], [false, true], 'a lone 이상 is translated, not turned into "or more"');
    const signed = N.buildNote(Object.assign({}, rep, { triage: Object.assign({}, rep.triage, { decision: 'md_review' }) }), { review: { signedBy: 'Reviewer', date: '2026-11-25' } });
    eq([rep.note.text.includes('CDC (2023)'), signed.text.includes('CDC (2023)')], [true, false], 'pending guidance shows in the draft only, never in a released note');
  }

  /* ---------- 1d. the member's own report: pages and identity ---------- */
  {
    const p = persona('ha'), j = jsonOf(p.sample);
    let rep = await run('ha', Object.assign(clone(j), { patient_sex: p.sex === 'F' ? 'M' : 'F' }), { dict: TRANSLATED });
    yes(rep.triage.report.includes('identity'), 'a report for the other sex is flagged as possibly not theirs');
    rep = await run('ha', Object.assign(clone(j), { patient_sex: p.sex, patient_birth_year: p.birthYear }), { dict: TRANSLATED });
    eq(rep.triage.report.includes('identity'), false, 'matching sex and birth year raise nothing');
    // page 2 fails every time: the reading goes on with page 1 and says so
    const C = { name: 'test', images: true, maxCount: 6, log: [], async s(pr) { if (/^You translate/.test(pr)) return { text: '{"t": []}' }; if (/^You double-check/.test(pr)) return { text: '{"checks": [], "missing": []}' }; if (/page 2/.test(pr)) throw Object.assign(new Error('x'), { code: 'parse' }); return { text: JSON.stringify(j) }; } };
    rep = await readReport({ id: 'p', dataClass: 'synthetic', pages: [{ n: 1, images: [Buffer.from([0xff, 0xd8, 0xff])] }, { n: 2, images: [Buffer.from([0xff, 0xd8, 0xff])] }], member: memberOf(p) }, { llm: C, asOf: ASOF });
    eq([rep.meta.failed, rep.triage.report.includes('pages')], [[2], true], 'an unread page is named and holds the report');
    const { finish } = require('./pipeline.js');
    rep.meta.ack = ['pages'];
    eq(finish(rep.meta, memberOf(p), { asOf: ASOF }).triage.report.includes('pages'), false, 'a reviewer acknowledgement clears it');
  }
  eq(Object.keys(kimLike.audit).includes('prompt'), false, 'audit holds no prompt text');

  /* ---------- 2. privacy: identifiers in the model's answer never reach the note ---------- */
  {
    const j = jsonOf(persona('yoon').sample);
    j.items.unshift({ key: 'other', label: '성명', value: '윤복희', confidence: 1 }, { key: 'other', label: '주민등록번호', value: '601012-2345678', confidence: 1 }, { key: 'other', label: '비고', value: '연락처 010-1234-5521', confidence: 1 });
    j.center += ' (010-9876-5432)';
    const rep = await run('yoon', j);
    eq(rep.meta.dropped, 3, 'three identifier rows dropped');
    const all = JSON.stringify({ note: rep.note.text, meta: rep.meta, coded: rep.coded, triage: rep.triage });
    eq(['윤복희', '601012', '1234-5521', '9876-5432'].filter(s => all.includes(s)), [], 'no identifier anywhere in the output');
  }

  /* ---------- 3. critical error types reach the reviewer ---------- */
  {
    const base = jsonOf(persona('namgoong').sample), set = (j, key, f) => { const it = j.items.find(x => x.key === key); f(it); return j; };
    // negative/positive swapped: 음성 next to an index of 3,120
    let rep = await run('namgoong', set(clone(base), 'hbsag', it => { it.value = '음성 (3,120.0)'; it.flag = ''; }));
    eq(itemOf(rep, 'hbsag').risks.includes('polarity'), true, 'flip: polarity risk');
    eq(rep.triage.priority, 'high', 'flip on a rule input: high priority');
    // SI glucose with no unit
    rep = await run('namgoong', set(clone(base), 'fpg', it => { it.value = '5.7'; it.unit = ''; it.ref = ''; it.flag = ''; }));
    eq(itemOf(rep, 'fpg').risks, ['unit'], 'missing SI unit: unit risk');
    // misread A1c of 61: held from the engine and from the note
    rep = await run('namgoong', set(clone(base), 'a1c', it => { it.value = '61'; it.ref = ''; it.flag = ''; }));
    eq(itemOf(rep, 'a1c').reasons.includes('held') && itemOf(rep, 'a1c').risks.includes('numeric'), true, 'out-of-range A1c: held, numeric risk');
    eq(rep.note.text.includes('Hemoglobin A1c: 61'), false, 'held value not in the results section');
    yes(rep.note.text.includes('Hemoglobin A1c (page'), 'held value listed for the reviewer');
    // low confidence
    rep = await run('namgoong', set(clone(base), 'ldl', it => { it.confidence = 0.6; }));
    eq(itemOf(rep, 'ldl').reasons, ['conf'], 'low confidence reaches review');
    // a grade that contradicts its own words
    rep = await run('ha', set(clone(jsonOf(persona('ha').sample)), 'breast_us', it => { it.value = '좌측 1시 방향 1.1 cm 불규칙한 저에코 종괴, BI-RADS 2. 조직검사 권유.'; }));
    eq(itemOf(rep, 'breast_us').risks, ['grade'], 'BI-RADS 2 sent to biopsy: grade risk');
    // the exam date after its own past columns
    rep = await run('baek', Object.assign(clone(jsonOf(persona('baek').sample)), { exam_date: '2024-01-01' }));
    eq(rep.triage.risks.includes('column') && rep.triage.report.includes('date'), true, 'exam date older than its past columns: column risk');
  }

  /* ---------- 4. second look: a corrected value and a skipped result ---------- */
  {
    const p = persona('namgoong'), j = jsonOf(p.sample);
    const meta0 = R.rdNormalize(clone(j), { birthYear: p.birthYear, sex: p.sex, asOf: ASOF });
    const iLdl = meta0.items.findIndex(x => x.key === 'ldl');
    const noHcv = clone(j); noHcv.items = noHcv.items.filter(x => x.key !== 'hcv');
    const C = L.replay({ extract: [noHcv], verify: { checks: [{ i: iLdl, found: true, printed: '158 mg/dL', same: false, value: '158 mg/dL' }], missing: [{ key: 'hcv', label: 'Anti-HCV', value: '음성 (0.08)', unit: 'S/CO', ref: '<1.0 음성', flag: '', page: 2 }] } });
    const rep = await readReport({ id: 'v', dataClass: 'synthetic', pages: pagesOf(p.sample), member: memberOf(p) }, { llm: C, asOf: ASOF });
    eq([rep.meta.verify.fixed, rep.meta.verify.added], [1, 1], 'second look fixed one and added one');
    eq(itemOf(rep, 'ldl').reasons.includes('fixed') && itemOf(rep, 'ldl').risks.includes('numeric'), true, 'corrected value goes to review as numeric');
    eq(itemOf(rep, 'hcv').risks, ['omission'], 'skipped result goes to review as omission');
    eq(rep.note.text.includes('Recommended follow-up'), false, 'the second look changes the reading, never adds advice');
  }

  /* ---------- 5. gate: what gated mode releases ---------- */
  {
    const allOk = T.merge(T.readList(), T.inventory()); allOk.codes.forEach(c => { c.status = 'approved'; });
    const clean = { center: '테스트 검진센터', exam_type: '종합검진', exam_date: '2026-10-01', origin: 'kr', marks_abnormal: true, summary: '', items: [
      { key: 'height', label: '신장', value: '165', unit: 'cm', confidence: 0.95 }, { key: 'weight', label: '체중', value: '58', unit: 'kg', confidence: 0.95 },
      { key: 'bp', label: '혈압', value: '112/72', unit: 'mmHg', ref: '<120/80', confidence: 0.95 }, { key: 'fpg', label: '공복혈당', value: '88', unit: 'mg/dL', ref: '70~99', confidence: 0.95 },
      { key: 'a1c', label: '당화혈색소', value: '5.2', unit: '%', ref: '4~5.6', confidence: 0.95 }, { key: 'hbsag', label: 'HBsAg', value: '음성 (0.31)', ref: '<1.0 음성', confidence: 0.95 },
      { key: 'antihbs', label: 'Anti-HBs', value: '양성 (88.0)', ref: '≥10 양성', confidence: 0.95 }, { key: 'hcv', label: 'Anti-HCV', value: '음성 (0.05)', ref: '<1.0 음성', confidence: 0.95 },
      { key: 'abd_us', label: '복부초음파', value: '간, 담낭, 췌장, 비장, 신장 특이 소견 없음.', confidence: 0.95 }] };
    const m = { ref: 'M-clean', country: 'KR', birthYear: 1990, sex: 'F', arrivalYear: 2020, plan: 'EMP', answers: { symptoms: ['none'], fh: ['none'], smoke: 'never' } };
    const dict = { '테스트 검진센터': 'Test Health Screening Center', '간, 담낭, 췌장, 비장, 신장 특이 소견 없음.': 'Liver, gallbladder, pancreas, spleen and kidneys: no significant findings.', '췌장 미부 1.2 cm 낭성 병변.': 'Pancreatic tail: 1.2 cm cystic lesion.' };
    const go = (policy, list) => readReport({ id: 'g', dataClass: 'synthetic', pages: [{ n: 1, images: [Buffer.from([0xff, 0xd8, 0xff])] }], member: m }, { llm: L.replay({ extract: [clean], translate: dict }), asOf: ASOF, policy, list });
    let rep = await go({ mode: 'gated' }, allOk);
    eq([rep.triage.decision, rep.note.status], ['auto', 'final'], 'gated: clean report with approved codes is released');
    eq(rep.note.text.includes('For the reviewing team member'), false, 'released note has no reviewer section');
    rep = await go({ mode: 'shadow' }, allOk);
    eq([rep.triage.decision, rep.triage.wouldAuto], ['md_review', true], 'shadow: same report reviewed, wouldAuto recorded');
    rep = await go({ mode: 'gated' });
    eq([rep.triage.decision, rep.triage.report], ['md_review', ['unapproved']], 'gated: unapproved codes hold the report');
    const unc = clone(clean); unc.items.push({ key: 'abd_us', label: '복부초음파', value: '췌장 미부 1.2 cm 낭성 병변.', confidence: 0.95 });
    unc.items.splice(unc.items.findIndex(x => x.value.startsWith('간, 담낭')), 1);
    rep = await readReport({ id: 'g2', dataClass: 'synthetic', pages: [{ n: 1, images: [Buffer.from([0xff, 0xd8, 0xff])] }], member: m }, { llm: L.replay({ extract: [unc], translate: dict }), asOf: ASOF, policy: { mode: 'gated' }, list: allOk });
    eq([rep.triage.decision, rep.coded.unmapped.map(u => u.key)], ['md_review', ['abd_us']], 'gated: an uncoded finding holds the report');
    yes(rep.note.text.includes('- Abdominal ultrasound: "Pancreatic tail: 1.2 cm cystic lesion."\n'), 'an uncoded finding goes out as its translation, with no code');
    rep = await go({ mode: 'gated' }, allOk);
    const signed = require('./note.js').buildNote(Object.assign({}, rep, { triage: Object.assign({}, rep.triage, { decision: 'md_review' }) }), { review: { signedBy: 'Dr. Advisor (demo)', date: '2026-11-24' } });
    eq(signed.status, 'final', 'a reviewer sign-off makes the note final');
    yes(signed.text.includes('Dr. Advisor (demo) (team member, not a physician) checked every line'), 'the note says who checked it and that they are not a physician');
  }

  /* ---------- 6. LLM adapter: data terms and consent guard, request shape ---------- */
  {
    const code = f => { try { f(); return 'ok'; } catch (e) { return e.code; } };
    const TERMS = { ANSIM_LLM_TERMS: 'Anthropic commercial terms, inputs not used for training, checked 2026-11-25' };
    eq(code(() => L.assertAllowed('anthropic', 'phi', {}, ['anthropic'])), 'terms_required', 'member data without a data terms record is refused');
    eq(code(() => L.assertAllowed('bedrock', 'phi', { ANSIM_LLM_TERMS: '  ' }, ['aws'])), 'terms_required', 'blank data terms record is refused');
    eq(code(() => L.assertAllowed('anthropic', 'phi', TERMS)), 'recipient_not_disclosed', 'member data without a consent naming the provider is refused');
    eq(code(() => L.assertAllowed('bedrock', 'phi', TERMS, ['anthropic'])), 'recipient_not_disclosed', 'consent naming Anthropic does not cover Bedrock (AWS)');
    eq(code(() => L.assertAllowed('anthropic', 'phi', TERMS, ['team', 'anthropic'])), 'ok', 'member data allowed: terms record and consent naming Anthropic');
    eq(code(() => L.assertAllowed('bedrock', 'phi', TERMS, ['aws'])), 'ok', 'Bedrock allowed when the consent names AWS');
    eq(code(() => L.assertAllowed('anthropic', 'synthetic', {})), 'ok', 'synthetic data needs neither');
    eq(code(() => L.assertAllowed('anthropic', undefined, {})), 'data_class', 'data class must be stated');
    eq(code(() => L.claude({ provider: 'anthropic', dataClass: 'phi', env: {}, recipients: ['anthropic'] })), 'terms_required', 'adapter refuses before building a client');
    eq(code(() => L.claude({ provider: 'anthropic', dataClass: 'phi', env: TERMS })), 'recipient_not_disclosed', 'adapter refuses without recipients');
    // consent texts: only a recipient that is filled in and printed in the overseas item counts
    const CS = require('./consent.js');
    eq(CS.recipients('ko.v2'), ['team', 'anthropic'], 'ko.v2 names the team and Anthropic; the cloud provider is still a [placeholder]');
    eq(CS.recipients('ko.v3'), ['team', 'anthropic', 'twilio'], 'ko.v3 adds Twilio for text messages');
    yes(CS.placeholders('ko.v3').includes('[연락처 이메일]'), 'placeholders still to fill are listed');
    const v3 = CS.text('ko.v3'), shown3 = v3.items.find(i => i.id === 'overseas').rows.map(r => r.join(' ')).join('\n');
    eq(v3.recipients.filter(r => !/\[/.test(r.name) && !shown3.includes(r.name)).map(r => r.id), [], 'ko.v3: every named recipient is printed in the overseas item');
    eq(CS.recipients('ko.v1'), [], 'ko.v1 names no provider, so member data under it never reaches a live LLM');
    const v2 = CS.text('ko.v2'), shown = v2.items.find(i => i.id === 'overseas').rows.map(r => r.join(' ')).join('\n');
    eq(v2.recipients.filter(r => !shown.includes(r.name)).map(r => r.id), [], 'every listed recipient is printed in the overseas item');
    eq(Object.keys(v2.purposes).sort(), ['followup', 'process'], 'ko.v2 purposes: processing and the follow-up survey');
    const jpg = fs.readFileSync(path.join(ROOT, 'sample/c10_p1.jpg')), png = fs.readFileSync(path.join(ROOT, 'sample/page1.png'));
    const body = L.buildRequest('read this', [jpg, png], {});
    eq([body.model, body.thinking.type, body.output_config.effort], ['claude-opus-5-5', 'adaptive', 'high'], 'Opus 5.5, adaptive thinking, high effort');
    eq(body.messages[0].content.map(b => b.type === 'image' ? b.source.media_type : b.type), ['image/jpeg', 'image/png', 'text'], 'images first, prompt last');
    eq(code(() => L.buildRequest('x', [Buffer.from('%PDF-1.7')], {})), 'image_type', 'a PDF page must be an image');
    // a stand-in for the SDK client: records the request, answers like a finished stream
    const fake = stop => { const seen = []; const s = (b, o) => { seen.push({ b, o }); return { on() {}, finalMessage: async () => ({ model: b.model, stop_reason: stop, usage: { input_tokens: 10, output_tokens: 5 }, content: [{ type: 'thinking', thinking: '' }, { type: 'text', text: '{"items": []}' }] }) }; }; return { seen, messages: { stream: s }, beta: { messages: { stream: s } } }; };
    let f = fake('end_turn'), C = L.claude({ provider: 'anthropic', dataClass: 'synthetic', client: f });
    eq((await C.s('p', { images: [jpg] })).text, '{"items": []}', 'text blocks returned, thinking skipped');
    eq([f.seen[0].b.betas, f.seen[0].b.fallbacks], [['server-side-fallback-2026-07-01'], 'default'], 'server-side fallback on by default');
    eq(Object.keys(C.log[0]).sort(), ['in', 'model', 'ms', 'out', 'stop'], 'call log holds usage only');
    f = fake('end_turn'); C = L.claude({ provider: 'anthropic', dataClass: 'synthetic', client: f, fallbacks: false });
    await C.s('p', { images: [jpg] }); eq(f.seen[0].b.fallbacks, undefined, 'fallback can be turned off');
    f = fake('end_turn'); C = L.claude({ provider: 'anthropic', dataClass: 'phi', env: TERMS, recipients: ['anthropic'], client: f });
    await C.s('p', { images: [jpg] }); eq([f.seen[0].b.betas, f.seen[0].b.fallbacks], [undefined, undefined], 'member data: no beta fallback');
    f = fake('end_turn'); C = L.claude({ provider: 'bedrock', dataClass: 'phi', env: TERMS, recipients: ['aws'], client: f });
    await C.s('p', { images: [jpg] }); eq([f.seen[0].b.model, f.seen[0].b.fallbacks], ['anthropic.claude-opus-5-5', undefined], 'Bedrock: prefixed model id, no server-side fallback');
    C = L.claude({ provider: 'anthropic', dataClass: 'synthetic', client: fake('refusal') });
    eq(await C.s('p', { images: [jpg] }).then(() => 'ok', e => e.code), 'refusal', 'a refusal is an error, not an empty reading');
    C = L.claude({ provider: 'anthropic', dataClass: 'synthetic', client: fake('max_tokens') });
    eq(await C.s('p', { images: [jpg] }).then(() => 'ok', e => e.code), 'max_tokens', 'a cut-off answer is an error');
  }

  /* ---------- 7. terminology ---------- */
  {
    eq([T.loincValid('2093-3'), T.loincValid('4548-4'), T.loincValid('718-7'), T.loincValid('2093-4'), T.loincValid('2093')], [true, true, true, false, false], 'LOINC check digit');
    eq([T.icdShape('K31.A11'), T.icdShape('Z86.0100'), T.icdShape('R17'), T.icdShape('U07.1'), T.icdShape('K31.')], [true, true, true, false, false], 'ICD-10-CM shape');
    const r = T.check();
    eq([r.badLoinc, r.badIcd, r.notListed], [[], [], []], 'every emitted code is well formed and on the review list');
    eq(T.statusOf('ICD-10-CM', 'Z99.99'), 'missing', 'an unknown code is not approved');
    eq(T.lexFindings('mammo', '치밀유방 (C). 종괴나 미세석회화 없음. BI-RADS 1.').map(f => f.icd), ['R92.30'], 'denied finding not coded');
    eq(T.lexFindings('ldct', '흉부 대동맥류 4.5 cm.').map(f => f.icd), ['I71.20'], 'an aneurysm on a chest scan is thoracic');
    eq(T.lexFindings('abd_us', '복부 대동맥류 3.4 cm.').map(f => f.icd), ['I71.40'], 'an aneurysm on abdominal ultrasound is abdominal');
    eq(T.readList().codes.filter(c => ['R16.0', 'Z86.010', 'E78.01', 'R76.8', 'K31.A1'].includes(c.code)).map(c => c.status), ['retired', 'retired', 'retired', 'retired', 'retired'].slice(0, 5), 'codes the audit replaced are retired, not left for approval');
    eq(T.lexFindings('pap', 'NILM (정상). HPV 고위험군 양성 (기타 고위험형, 16/18형 음성).').map(f => f.icd), ['R87.810'], 'HPV positive coded, 16/18 negative clause ignored');
    eq(T.lexFindings('ldct', '좌하엽 9 mm 고형 결절, Lung-RADS 4A. 경도 폐기종.').map(f => f.icd), ['R91.1', 'J43.9'], 'nodule and emphysema');
    eq(T.lexFindings('abd_us', '간 내 결절 없음.').length, 0, 'no code for a negative sentence');
    eq(T.lexObservation('체질량지수 (BMI)').loinc, '39156-5', 'BMI label coded');
    eq(isNormalText('간, 담낭, 췌장, 비장, 신장 특이 소견 없음.'), true, 'organ list with no finding is normal');
    eq(isNormalText('좌신장 낭종 1.2 cm. 그 외 특이 소견 없음.'), false, 'a finding before "그 외" is not normal');
    eq(isNormalText('정상. 용종 없음.'), true, 'normal colonoscopy');
  }

  /* ---------- 8. plumbing ---------- */
  {
    const pg = n => ({ n, blobs: new Array(n % 3 + 1).fill(Buffer.alloc(1)) });
    // images per page: 2, 3, 1, 2
    eq(batches([pg(1), pg(2), pg(3), pg(4)], 4).map(b => b.map(p => p.n)), [[1], [2, 3], [4]], 'pages grouped into calls of at most 4 images');
    eq(itemRisks({ key: 'hbsag', value: '음성', check: ['x'], xwhy: ['summary'] }), ['polarity'], 'summary disagreement on a serology is a polarity risk');
    eq(itemRisks({ key: 'mammo', value: 'BI-RADS 4A', check: ['x'], xwhy: ['summary'] }), ['grade'], 'summary disagreement on a reading is a grade risk');
    const e = await readReport({ id: 'e', dataClass: 'synthetic', pages: [], member: {} }, { llm: L.replay({}), asOf: ASOF }).then(() => 'ok', x => x.code);
    eq(e, 'empty', 'no pages is an error');
  }

  /* ---------- 9. QR: read the symbol back by the standard's layout rules ---------- */
  {
    const Q = require('./qr.js');
    eq(Q.rsRemainder([32, 91, 11, 120, 209, 114, 220, 77, 67, 64, 236, 17, 236, 17, 236, 17], Q.rsDivisor(10)), [196, 35, 39, 119, 235, 215, 231, 226, 93, 23], 'Reed-Solomon matches the 1-M "HELLO WORLD" example');
    // ISO/IEC 18004 Table 9, level M: total codewords, EC codewords per block, blocks
    const BLOCKS = { 1: [26, 10, 1], 2: [44, 16, 1], 3: [70, 26, 1], 4: [100, 18, 2], 5: [134, 24, 2], 6: [172, 16, 4], 7: [196, 18, 4], 8: [242, 22, 4], 9: [292, 22, 5], 10: [346, 26, 5], 11: [404, 30, 5], 12: [466, 22, 8], 13: [532, 22, 9], 14: [581, 24, 9], 15: [655, 24, 10] };
    const read = q => {
      const n = q.size, v = (n - 17) / 4, fn = [...Array(n)].map(() => new Array(n).fill(false)), mark = (r0, c0, h, w) => { for (let r = r0; r < r0 + h; r++) for (let c = c0; c < c0 + w; c++) if (r >= 0 && c >= 0 && r < n && c < n) fn[r][c] = true; };
      mark(0, 0, 9, 9); mark(0, n - 8, 9, 8); mark(n - 8, 0, 8, 9); mark(6, 0, 1, n); mark(0, 6, n, 1);
      const al = v === 1 ? [] : [[6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50], [6, 30, 54], [6, 32, 58], [6, 34, 62], [6, 26, 46, 66], [6, 26, 48, 70]][v - 2];
      al.forEach(a => al.forEach(b => { if (!((a === 6 && b === 6) || (a === 6 && b === al[al.length - 1]) || (a === al[al.length - 1] && b === 6))) mark(a - 2, b - 2, 5, 5); }));
      if (v >= 7) { mark(0, n - 11, 6, 3); mark(n - 11, 0, 3, 6); }
      // format: row 8 left (bits 14..9, 8, 7), column 8 up (bit 6, 5..0)
      const M = q.modules, fbits = [M[8][0], M[8][1], M[8][2], M[8][3], M[8][4], M[8][5], M[8][7], M[8][8], M[7][8], M[5][8], M[4][8], M[3][8], M[2][8], M[1][8], M[0][8]].map(Number).reduce((a, b) => (a << 1) | b, 0) ^ 0x5412;
      const level = fbits >>> 13, mask = (fbits >>> 10) & 7;
      const MASK = [(r, c) => (r + c) % 2 === 0, r => r % 2 === 0, (r, c) => c % 3 === 0, (r, c) => (r + c) % 3 === 0, (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0, (r, c) => (r * c) % 2 + (r * c) % 3 === 0, (r, c) => ((r * c) % 2 + (r * c) % 3) % 2 === 0, (r, c) => ((r + c) % 2 + (r * c) % 3) % 2 === 0][mask];
      const bits = [];
      for (let c = n - 1, up = true; c > 0; c -= 2, up = !up) { if (c === 6) c = 5; for (let k = 0; k < n; k++) { const r = up ? n - 1 - k : k; for (const cc of [c, c - 1]) if (!fn[r][cc]) bits.push(M[r][cc] !== MASK(r, cc)); } }
      const [total, ec, nb] = BLOCKS[v], cw = []; for (let i = 0; i + 8 <= total * 8; i += 8) cw.push(bits.slice(i, i + 8).reduce((a, b) => (a << 1) | (b ? 1 : 0), 0));
      const short = nb - total % nb, dlen = Math.floor(total / nb) - ec, blocks = [...Array(nb)].map(() => []);
      let k = 0; for (let i = 0; i < dlen + 1; i++) for (let b = 0; b < nb; b++) { if (i === dlen && b < short) continue; blocks[b].push(cw[k++]); }
      for (let i = 0; i < ec; i++) for (let b = 0; b < nb; b++) blocks[b].push(cw[k++]);
      const synd = blk => { let ok2 = true; for (let i = 0, a = 1; i < ec; i++) { let s = 0; for (const x of blk) s = (function mul(x2, y) { let z = 0; for (let j = 7; j >= 0; j--) { z = (z << 1) ^ ((z >>> 7) * 0x11d); z ^= ((y >>> j) & 1) * x2; } return z & 0xff; })(s, a) ^ x; if (s) ok2 = false; a = (function mul(x2, y) { let z = 0; for (let j = 7; j >= 0; j--) { z = (z << 1) ^ ((z >>> 7) * 0x11d); z ^= ((y >>> j) & 1) * x2; } return z & 0xff; })(a, 2); } return ok2; };
      const data = blocks.flatMap(b => b.slice(0, b.length - ec)), dbits = data.flatMap(x => [...Array(8)].map((_, j) => (x >>> (7 - j)) & 1));
      const take = (p, l) => dbits.slice(p, p + l).reduce((a, b) => (a << 1) | b, 0), cl = v < 10 ? 8 : 16, len = take(4, cl);
      return { level, mode: take(0, 4), rs: blocks.every(synd), text: Buffer.from([...Array(len)].map((_, i) => take(4 + cl + i * 8, 8))).toString() };
    };
    for (const t of ['HELLO WORLD', 'https://pilot.example.test/upload/#t=abc', 'https://pilot.example.test/upload/#t=' + 'eyJ0eXAiOiJxciJ9'.repeat(8), 'x'.repeat(200), 'y'.repeat(400)]) {
      const q = Q.matrix(t), r = read(q);
      eq([q.version in BLOCKS, r.level, r.mode, r.rs, r.text], [true, 0, 4, true, t], `QR v${q.version}: level M, byte mode, every block passes Reed-Solomon, text reads back`);
    }
  }

  console.log(`server: ${ok} passed, ${bad} failed`);
  process.exitCode = bad ? 1 : 0;
})().catch(e => { console.error(e); process.exit(1); });
