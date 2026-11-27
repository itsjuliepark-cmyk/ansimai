# Pilot Reading Engine Design

As of November 25, 2026 | Engine 1.3.1 | Written by Julie (organized with Claude)

*Clinical rules, code mappings, and evaluation expectations have not yet been reviewed by clinicians. All figures in this document are based on synthetic reports.*

## At a glance

We built a pipeline (`server/`) that runs the demo reader on a server. It uses the pure functions of the reader and engine as is and replaces only the LLM call with a server API call. Member data goes only to providers named in the consent text the member agreed to. Code mapping is handled with a version-controlled code dictionary and validation tests, without a knowledge graph or RAG. The PCP note is limited to organizing and translating the report, and the engine's guidance plan is kept for internal review only.

- The processing flow is: upload, item extraction, normalization and cross-checks, second-pass reading, confirming the member's own report, engine, US code mapping, reading text translation, release decision, and the English note for the PCP
- The LLM only reads and translates. Codes, checks, guidance, and note composition all come from deterministic code, with line-by-line traceability
- The pilot runs with review of every case (shadow mode). The release button only opens after every item and translation has been compared with the original. With the automatic release gate alone, 21 of 197 plan-harming injected errors would go out without review
- Storage and security, the review console, pilot metrics, and member schedules are implemented. The key remaining work is measuring accuracy on real reports and advisory physician review

## 1. Processing flow

| Stage | File | Contents | LLM |
| --- | --- | --- | --- |
| Input | `server/pipeline.js` | Splits page images into call batches (up to 6 images). Same rules as the demo's `rdIntake` | None |
| Extraction | `server/reader_core.js` | Loads `rdPrompt` and `rdExtract` from `src/reader.js` as is. Fixed-vocabulary JSON | Yes |
| Normalization | Same | `rdNormalize`: PII removal, unit conversion, range checks, cross-checks (`rdCross`) | None |
| Second-pass reading | Same | `rdVerify`, `rdVerifyApply`: rechecks values used in the plan against the images and looks for missing items | Yes |
| Engine | `engine.js` | `rdRaw`, `parseRecord`, `evaluate`. Same input and same guidance as the demo | None |
| Code mapping | `server/coding.js`, `server/terminology.js` | LOINC (by item key), ICD-10-CM (engine findings, findings lexicon), CPT (engine guidance) | None |
| Release decision | `server/triage.js` | Decides what needs review from critical error signals, findings without codes, codes pending approval, and urgent results | None |
| Translation | `server/translate.js` | Translates the reading text and the checkup's overall findings into English. Sent together in one call, and flagged as a problem if numbers, grades, laterality, negation, positive and negative, malignancy, degree, units, suspected, or recommended wording change | Yes |
| Note | `server/note.js`, `server/guidance.js` | English note for the PCP (organizing and translating scope). Before review, marked as a draft and includes items for the reviewer. Only public agency recommendations approved by the advisory physician go into released notes | None |

- `server/reader_core.js` loads the front part of the screen code in `src/reader.js` as is. The reading logic still lives in only one place
- `server/test.js` checks with 4 samples that server results match the demo path (raw records and guidance both match)
- Audit records keep only the time, data class, model, and token counts per call. Prompts, responses, and images are not kept

### Note scope

| What goes in | What stays out |
| --- | --- |
| Checkup center, checkup date, abnormal items flagged on the report (exactly as flagged), English translation of the reading text and overall findings, earlier tests, questions the member wants to ask, CDC and USPSTF recommendations approved by the advisory physician (with sources), "Suggested" ICD-10-CM | New normal or abnormal judgments, disease risk predictions, recommendations for specific tests or treatments, the word "diagnosis", the engine's guidance plan |

- Even if the translation call fails, reading continues, and the reviewer writes the translation directly in the console. Translations written by hand go through the same checks
- Report values that mean negative, such as "Non-reactive" or "Not detected", are never flagged as positive. Cells containing only the word for abnormal are not converted into a word but sent for translation

## 2. Code mapping: deciding on DB, KG, or RAG

### Conclusion

| Approach | Decision | Reason |
| --- | --- | --- |
| Fixed vocabulary and code dictionary (DB) | Adopted | Korean checkup items are a closed list. The LLM only picks the item key, and codes are attached deterministically from the dictionary. The advisory physician can approve and audit each code |
| RAG | Only as an aid, later | For suggesting a few ICD-10-CM candidates for finding text not in the dictionary, to cut review time. Never confirmed automatically. Low priority at 50 members |
| Knowledge graph (KG) | Not needed | The links from findings to conditions, guidelines, and follow-up tests are already handled deterministically by engine rules. No queries need graph traversal |

- If the LLM picks codes directly, plausible but wrong codes slip in, and the same finding can get a different code each time
- With the dictionary approach, a wrong code only needs fixing in one place, and codes pending approval are marked in notes and block automatic release

### Dictionary contents

| File | Contents | Current |
| --- | --- | --- |
| `server/terminology/codes.v1.json` | Every code the system can output and its approval status (`pending`, `approved`, `rejected`), reviewer, notes | 37 LOINC, 92 ICD-10-CM, all pending approval |
| `server/terminology/lexicon.v1.json` | Draft codes for reading text the engine doesn't code (chronic superficial gastritis, gallstones, ASC-US, emphysema, etc.) and result names (BMI, CA125) | 23 findings, 2 results, all pending approval |

- The code list was built by combining the codes the engine produced on 52 synthetic reports (40 evaluation cases, 12 demo members), the code strings in `engine.js`, and the dictionary codes
- The findings lexicon matches text split at commas and periods, and negating phrases such as "none" or "negative" get no code
- Codes in the dictionary drafts must be checked against the CMS ICD-10-CM FY2026 code file before approval

### Validation tests

| Check | Method | Result |
| --- | --- | --- |
| LOINC check digit | LOINC Mod 10 algorithm | All 37 pass |
| ICD-10-CM format | Letters, digits, digits after the decimal point | All 92 pass |
| Blocking unregistered codes | The test fails if the engine or dictionary outputs a code not in the list | Passing. New codes are added as pending approval with `npm run terms -- --write` |
| Code existence check (optional) | Pass the CMS code file path in `ICD10CM_FILE` to check that codes are real | Not run yet because the code file isn't installed |

- Validation already found one issue. The engine uses `Z86.010` for surveillance endoscopy after gastric adenoma removal, but this code is personal history of colon polyps, and since FY2024 it has been a parent code split into subcodes (`Z86.0100` to `Z86.0109`). The engine was not changed; it is noted in the code list

### Storing findings per member (next step)

| Table | Contents |
| --- | --- |
| `report` | Pseudonymous member number, checkup date, institution, reading status (pending review, reviewed, released) |
| `observation` | Item key, value, unit, reference range, flag, LOINC, second-pass reading result |
| `finding` | Reading text, ICD-10-CM, source (engine, dictionary, reviewer), approval status |
| `plan_item` | Engine guidance id, priority, ICD-10-CM, CPT, evidence |
| `review` | Reviewer, decision, edits, signing time |

- Codes a reviewer assigns to findings without codes stay in `finding`, and recurring text is added to the findings lexicon. The structure means the dictionary grows and uncoded findings shrink as the pilot goes on

## 3. Release decisions and critical error types

### Critical error types

| Type | Reader signals | Harmful injected errors the reader missed | Of those, passed the gate |
| --- | --- | --- | --- |
| Value misreads (magnitude, decimal point, last digit) | Out of range, not a number, high/low flag mismatch, lipid calculation, creatinine and eGFR, overall findings mismatch, second-pass correction | 10 | 6 |
| Unit mix-ups | Estimated conversion of SI values without units | 0 | 0 |
| Negative/positive flips | Index and negative/positive mismatch, overall findings mismatch | 4 | 4 |
| Grade misreads (BI-RADS, K-TIRADS, Lung-RADS) | Grade and reading text mismatch, overall findings mismatch | 18 | 11 |
| Confusion with earlier result columns | Checkup date and earlier result date mismatch | 0 | 0 |
| Missing results | Newly found in the second-pass reading | Not measured | Not measured |

- Injected errors are 3,549 cases made by inserting one error at a time into the 40 evaluation cases (`evals/inject.js`)
- Passing the gate is the number that would go out without review when the automatic release gate is applied, assuming every code is approved (`server/eval40.js`). The second-pass reading is not simulated
- Grade misreads and negative/positive flips are hard to catch with reader checks alone, since the report often has no numbers to cross-check against

### Release policy

| Mode | Behavior | When used |
| --- | --- | --- |
| shadow | Advisory physician reviews every case. Only records whether the gate would have released it automatically (`wouldAuto`) | Pilot default |
| gated | Only reports with no review reasons are released automatically | After all the conditions below are met |

- The conditions for switching to gated are measurements showing 0 harmful errors passing the gate on a real checkup form evaluation set, every code in use approved, and the second-pass reading catching errors independently of the first
- Review reasons are held numbers, low confidence, cross-check mismatches, second-pass corrections and additions, date mismatches, obscured areas, findings without codes, codes pending approval, and urgent guidance arising from the report
- Priority is `urgent` if there is urgent guidance, `high` if items used in the plan have critical error signals, and `routine` otherwise

## 4. LLM and member data terms

| Item | Contents |
| --- | --- |
| Model | `claude-opus-5-5`, adaptive thinking, effort `high`, streaming (`server/llm.js`) |
| Provider | Anthropic API (under its commercial terms, API inputs are not used for training). Amazon Bedrock is also wired up, but using it requires listing AWS as a recipient in the consent text |
| Data class | Each request explicitly states `synthetic` or `phi` (member data) |
| Member data conditions | A `phi` request is only built if both conditions hold: `ANSIM_LLM_TERMS` records who confirmed the API account's data terms (no training on inputs) and when, and the provider is in the `recipients` of the consent text the member agreed to and is named in the on-screen cross-border transfer wording. Otherwise the request is refused before it is built with `terms_required` or `recipient_not_disclosed` |
| Why no BAA | The pilot runs as a student project without a legal entity, so no BAA is signed (decided November 25, 2026). Since Korean members upload directly, the applicable law is Korea's Personal Information Protection Act, and the basis is separate consent for sensitive information and cross-border transfer |
| Handling refusals | The server-side fallback model (beta) is used only for synthetic data. It can switch to a different model and is a beta feature, so it's automatically off for member data |
| Tests | The `replay` provider replays saved readings. Runs with no network and no SDK |

- The official SDK `@anthropic-ai/sdk` 1.14.0 is pinned in `package.json` (`npm install`). To use Bedrock, also install `@anthropic-ai/bedrock-sdk`
- The SDK path check in `npm test` (`server/live_smoke.js`) confirms the model, adaptive thinking, effort, streaming, and the beta fallback model being off for member data, against a fake API. Real API checks use `npm run smoke:live`
- Claude Fable models require 30-day data retention, so they're not used for member data. Using them would first require aligning the retention period disclosed in the consent text
- Since this is a cross-border transfer of Korean customer data, the provider and region must be chosen together with the cross-border transfer consent design

## 5. Current measurements

| Check | Command | Result |
| --- | --- | --- |
| Server pipeline units | `node server/test.js` | 146 passing (matching the demo path, note scope, translation and translation checks, unread pages, confirming the member's own report, PII, critical error signals, second-pass reading, gate, data terms and consent checks, code validation) |
| API flow | `node server/api_test.js` | 180 passing (from registration to release, survey, destruction, withdrawal, and pilot end) |
| 40-case server pipeline | `node server/eval40.js` | 37 of 40 correct readings can pass the gate; 0 misflagged rows on correct readings |
| Injected error gate | Same | 21 of 197 plan-harming errors pass the gate (baseline 21; fails if it increases) |
| Code validation | `npm run terms` | 0 format errors, 0 unregistered, 129 pending approval, 8 retired |

- All are included in `npm run check`
- 3 of the 40 correct readings go to review because of text not in the dictionary (reactive cellular changes, BI-RADS 2 fatty breast, bilateral breast cysts)
- All figures are based on synthetic reports and must be measured again on real checkup reports

## 6. Remaining work

| Order | Task | Notes |
| --- | --- | --- |
| 1 | Confirm the real API connection | One fictional report with `npm run smoke:live`. Launch checklist item 2 |
| 2 | Accuracy on the real form | Real reports are not kept in an evaluation set folder. During the pilot, reviewer correction records are tallied by error type (accuracy in the console's pilot metrics). Compare the first 10 cases especially carefully |
| 3 | Advisory physician review | Note template, wording of the 5 public agency recommendations, approval of codes used in notes (console code approval tab) |
| 4 | Finalize the consent form | Legal review of the text and finalizing the [bracketed] values (`docs/PRIVACY_SECURITY.md`, `tools/consent_fill.js`) |
| 5 | Code check | Confirm existence with the CMS ICD-10-CM FY2026 code file. `Z86.010` is no longer used (follow-up after gastric adenoma removal uses `Z86.018`) |
