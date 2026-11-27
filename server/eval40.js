/* The server pipeline over the 40 eval reports and every injected reading mistake (evals/inject.js).
   Answers two pilot questions on synthetic data:
   1. With every code approved and every translation assumed checked, how many perfect reads would the gate release
      without review, and what
      keeps the rest in review (uncoded findings, urgent results)?
   2. Of the mistakes that silently harm the plan, how many would the gate still release? Must be 0.
   Run after evals/build_page.sh (npm run eval does): node server/eval40.js [--quiet] */
'use strict';
const A = require('../engine.js');
const E = require('../evals/evalcore.js');
const I = require('../evals/inject.js');
const L = require('./llm.js');
const T = require('./terminology.js');
const { readReport } = require('./pipeline.js');
const D = require('../evals/page/cases.json');
const RD = require('../evals/render_data.json');
const QUIET = process.argv.includes('--quiet');

// every code approved: isolates what the gate itself holds back
const ALL_OK = (() => { const l = T.merge(T.readList(), T.inventory()); l.codes.forEach(c => { c.status = 'approved'; }); return l; })();
const PAGE = [{ n: 1, images: [Buffer.from([0xff, 0xd8, 0xff])] }];   // replay ignores the image; the pipeline needs one

async function run(c, json) {
  const member = Object.assign({ ref: c.id, answers: c.truth }, c.profile);
  const rep = await readReport({ id: c.id, dataClass: 'synthetic', pages: PAGE, member }, { llm: L.replay({ extract: [json] }), asOf: D.asOf, policy: { mode: 'gated' }, list: ALL_OK, translate: false, translationGate: false });
  const r = E.runCase(A, c, rep.record, D.asOf);
  return { rep, bad: r.readErr.length + r.planErr.length + r.intErr.length };
}

(async () => {
  const why = {}, unmappedText = {}, out = { reports: 0, auto: 0, review: 0, falseAlarm: 0, variants: 0, harmful: 0, harmfulReleased: 0, releasedByType: {} };
  for (const c of D.cases) {
    const pj = I.perfect(RD.find(x => x.id === c.id)), P = await run(c, pj);
    out.reports++;
    if (P.rep.triage.decision === 'auto') out.auto++; else out.review++;
    if (P.rep.triage.items.length) out.falseAlarm++;
    P.rep.triage.report.forEach(k => { why[k] = (why[k] || 0) + 1; });
    P.rep.coded.unmapped.forEach(u => { const k = `${u.key}: ${u.text}`; unmappedText[k] = (unmappedText[k] || 0) + 1; });
    if (P.bad) continue;
    for (const v of I.variants(pj)) {
      if (v.benign) continue;
      const V = await run(c, v.json);
      out.variants++;
      if (!V.bad) continue;
      out.harmful++;
      if (V.rep.triage.decision === 'auto') { out.harmfulReleased++; out.releasedByType[v.type] = (out.releasedByType[v.type] || 0) + 1; if (!QUIET) console.log('   ! released', c.id, v.type, v.key, v.label); }
    }
  }
  console.log(`server pipeline, 40 perfect reads, every code approved, translation not gated: ${out.auto} released by the gate, ${out.review} to review, ${out.falseAlarm} with a row flagged on a perfect read`);
  console.log(`  why reviewed: ${Object.entries(why).map(([k, n]) => `${k} ${n}`).join(', ')}`);
  const top = Object.entries(unmappedText).sort((a, b) => b[1] - a[1]);
  console.log(`  uncoded findings: ${top.length} distinct; most common: ${top.slice(0, 5).map(([k, n]) => `${k} (${n})`).join('; ')}`);
  console.log(`${out.variants} injected mistakes: ${out.harmful} harm the plan, ${out.harmfulReleased} of those would be released without review (gated policy, no second look simulated): ${Object.entries(out.releasedByType).map(([k, n]) => `${k} ${n}`).join(', ')}`);
  // The gate is not safe on its own yet, so the pilot runs in shadow mode. This baseline only stops it getting worse.
  const BASELINE_RELEASED = 21;
  if (out.harmfulReleased > BASELINE_RELEASED) console.log(`FAIL: ${out.harmfulReleased} harmful mistakes released, baseline ${BASELINE_RELEASED}`);
  process.exitCode = out.harmfulReleased > BASELINE_RELEASED || out.falseAlarm ? 1 : 0;
})().catch(e => { console.error(e); process.exit(1); });
