# Ansim AI Handoff Document

As of November 25, 2026 | Written by Julie (organized with Claude)

*Clinical rules and evaluation expectations were written from guidelines but have not yet been reviewed by clinicians. All members, hospitals, doctors, and results in the demo are fictional.*

## At a glance

Ansim is an AI health coordinator for first-generation immigrants. Based on birth-country risk and home-country checkup results, it guides members to the tests and care that US screening standards miss, and follows through to actual visits and ongoing management. The repository currently contains a single-HTML demo with the member app and insurer console, risk prediction engine 1.3.1, the checkup report reader, and the post-visit care loop, plus the pilot server that will actually run the 50-member checkup center pilot (`server/`, including member pages and the review console) and a deployment kit (`deploy/`).

- Code work on the pilot server is done (November 25). What remains is accounts, server installation, and legal and medical review; the tech lead's share is listed in order in `docs/LAUNCH_CHECKLIST.md`
- Pilot notes and member guidance are limited to organizing and translating the checkup report. The engine's personalized guidance is for the demo and the insurer stage; in the pilot it is used only for internal reference and metrics
- The pilot runs without a legal entity. So the bridge demo was changed to "the center only shares a QR code, members upload results themselves, no partner hospitals or partner insurers, free during the pilot" (November 25 revamp; see section 1 below)
- The demo runs inside a claude.ai artifact, and the reader's LLM calls are also tied to the artifact feature. In production this moves to our own server and a commercial LLM API that does not train on inputs (`server/`)
- The bridge pilot is unlikely to be covered by a BAA, so it runs on members' consent to sensitive information processing and cross-border transfer. A BAA will be signed before the insurer pilot (Ansim Care)
- About 750 tests and the 40-case evaluation set run together with `npm run check` (section 4)

## 1. Current demo

### Deployed links (claude.ai)

| Name | Link | Contents |
| --- | --- | --- |
| Ansim AI demo | https://claude.ai/artifact/NeZscMpyhyyfVqavyPvGsh | Deployed copy of this repository's `index.html` |
| Ansim engine evaluation | https://claude.ai/artifact/8d5XbHPHEKEg5eu38PZhxg | Deployed copy of `evals/page`; live reading of the 40-case evaluation set |

- The demo is redeployed from a claude.ai chat. After `npm run build`, upload `index.html`, `engine.js`, `i18n.js`, `personas.js`, `cohort.js`, `plandata.js`, `care_data.js`, `sample/`, `pdfjs/`, `call/`

### Member app flow (`#member`, Ansim Care)

1. Starts from a text message link; the member picks their native language and phone or text
2. The member only confirms birth country, birth year, and sex from insurer records in one line (and corrects them if wrong). Year of immigration is not asked
3. The member uploads a Korean checkup report or US hospital record as a photo or PDF, and the reader extracts it. The member corrects it on the confirmation screen
4. The member picks symptoms and history on one screen, and only the selected items are asked about in detail. At most 3 question screens (2.6 on average); the list of tests already received is not asked up front but confirmed with "Already had it?" on the guidance screen
5. The personalized guidance screen shows the reason for each test, the cost route, and an English request letter for the primary care physician
6. With "Let AI book N appointments", the member picks booking preferences and the AI books with each hospital (live booking integration or an AI phone call, including waiting for referrals and prior authorization)
7. Advancing the demo clock with "Next notification" walks through the visit-day reminder, results arriving, reading the results report, updated guidance, and the next appointment

### Ansim Bridge demo flow (`#bridge`, no-legal-entity version)

The screens members actually use in the pilot are the server's member pages (`server/public/upload.*`, section 2 below); this demo is for explaining the business and designing screens. It also includes features outside the Phase 1 pilot scope, such as AI calls to hospitals, finding and booking a Korean-speaking doctor, and the care loop.

| Step | Screen | Contents |
| --- | --- | --- |
| 1 | QR first screen (`jqr`) | 3-step overview and the notice "free during the pilot; the center only shares the QR code". Registration by phone available |
| 2 | Number and consent (`jreg`) | Collects the phone number, optional KakaoTalk channel add, 3 required consents (personal information, health information, cross-border transfer), and 1 optional consent (AI calls) on one screen |
| 3 | Waiting for results (`jhome`) | "I already have it" lets the member upload right away. The demo skips ahead with a "Jump to results day" button |
| 4 | Notifications (`jlock`) | Reminder on the expected results date and again two days later; if still nothing, an AI call |
| 5 | Upload (`upload`) | PDF or photo. If reading fails, retry or hand it to the Ansim team |
| 6 | Confirmation and questions | After confirming the extraction, at most 2 question screens |
| 7 | Results explanation (`plan`) | Korean explanation and an English note for the primary care physician |
| 8 | Find a Korean-speaking doctor (`jdoc`) | The member picks only their city and insurance type (including no insurance and don't know). The AI calls ordinary Korean-American clinics, checks whether they accept the insurance or the cash price, and books |
| 9 | Care loop (`care`) | Visit reminders, incorporating results, recheck reminders. In the bridge, members upload the results screen or report they received |

- The consent recipient is written as "Ansim AI Pilot Team (Boston, USA)". Legal review is needed on whether this wording is lawful without a legal entity
- The demo's cross-border transfer consent text omits the AI reading vendor (USA). The production consent form must list it as a recipient as well (see Priority 1 in section 3)
- Whether the center will pass results directly to Ansim with member consent is undecided. The demo does not use it
- KakaoTalk AlimTalk can only be sent from a business channel verified with a business registration number. The pilot substitutes text messages and a regular KakaoTalk channel (added by the member)
- The newly written counseling call script has no recording, so it plays with device speech (speechSynthesis) and captions. It needs re-recording before the pilot
- The registration call was cut to 4 AI sentences and 1 member answer, and the reminder call to 4 member answers

### Insurer console (`#console`)

| Group | Screens |
| --- | --- |
| Operations | Overview, outreach list, booking and results tracking |
| Data and accuracy | Insurer data and questions, who to contact first, learning from results |
| Evidence | Comparison with standard guidance, risk model and evidence, threshold tuning |

- 4,000 synthetic members (`cohort.js`) are run through the engine in the browser and aggregated. Console figures are example pilot targets

### Demo members

| id | Name | Birth country, birth year | What it shows |
| --- | --- | --- | --- |
| `kim` | Kim Soon-ja | Korea 1958 | The full care loop: H. pylori eradication, surveillance endoscopy for intestinal metaplasia, prediabetes prevention program, booking gastroenterology by AI call |
| `lee` | Lee Jung-ho | Korea 1966 | The case with the most questions: hepatitis B, gastroscopy, lung CT, tuberculosis, etc. |
| `chen` | 陈美玲 (Chen Meiling) | China 1972 | Hepatitis B and H. pylori risk based on birth year and region |
| `nguyen` | Nguyễn Văn Minh | Vietnam 1960 | Hepatitis B, lung CT, gastroscopy |
| `lin` | 林淑芬 (Lin Shufen) | Taiwan 1970 | Liver ultrasound surveillance for a hepatitis B carrier |
| `tanaka` | 田中由美子 (Tanaka Yumiko) | Japan 1955 | H. pylori, gastroscopy, bone density |
| `gonzalez` | María González | Mexico 1983 | Comparison with a non-Asian birth country |
| `patel` | Rajesh Patel | India 1978 | Comparison with a non-Asian birth country |
| `baek` | Baek Sang-hyun | Korea 1963 | Report reading. After confirming chronic kidney disease G3aA2, potassium recheck and nephrology booking |
| `yoon` | Yoon Bok-hee | Korea 1960 | Report reading. Confirms the cause of anemia with upper and lower endoscopy and tracks iron treatment |
| `namgoong` | Namgoong Chul | Korea 1968 | Report reading. After confirming a hemangioma on liver MRI, restarts the liver cancer surveillance cycle |
| `ha` | Ha Yoon-seo | Korea 1985 | Report reading. Retrieves breast biopsy results without an appointment and chooses an earlier date with an interpreted visit in Boston |

## 2. Demo vs. production

| Area | How the demo handles it | What production needs |
| --- | --- | --- |
| Report reading | Calls Claude via `window.claude.use('sample')`. Before sign-in, replays saved readings | Implemented: the pilot server reads and translates with the Anthropic API (an account that does not train on inputs, based on member consent), with encrypted storage, access logs, and team review of every case |
| Member data | Browser memory (the `S` object). Reset on refresh | Implemented: SQLite and encrypted files, consent records, access logs, originals destroyed after 30 days, destruction at pilot end |
| Insurer data | `plandata.js` synthetic feed (eligibility, medical claims, pharmacy claims, lab results), `cohort.js` synthetic members | Receiving real insurer feeds; validating the estimation method when birth country is missing |
| Finding a hospital | Fictional hospitals and doctors in `care_data.js` (3 per city and specialty) | Insurance network doctor lists, languages, sex, distance, first available appointment |
| Booking | Channel (`api` or `call`) preset in the scenario. The bridge AI-calls every hospital with no partnerships | FHIR scheduling, booking platform APIs, voice AI calls, a human coordinator screen |
| AI calls | Hospital calls shown as text transcripts (English original and translation). Member counseling calls use recorded audio clips (`call/*.mp3`) and transcription | Voice AI platform and phone network, recording notice, prior consent for AI voice calls to members (TCPA) |
| Referrals, prior authorization | Only dates are simulated (`refDate`, `paDate`) | Insurer prior authorization routes, coordinator workflow |
| Retrieving visit results | Results prewritten in the scenario; report images `sample/v_*.jpg` | Hospital record connections (FHIR), TEFCA individual access, visit confirmation via claims, member photo uploads |
| Notifications | Screens styled like a KakaoTalk lock screen | Implemented: registration, expected results date, note ready, and 4-week survey texts. Manual outbox (team phone texts or KakaoTalk) or Twilio. AlimTalk after incorporation |
| Console metrics | Example pilot targets | Implemented: pilot metrics in the review console (share with a results report, PCP delivery rate, follow-up test completion rate, review time, cost per report, correction rate for real-form readings) |

## 3. Action items

### Priority 1: 50-member checkup center pilot

- Status (November 25, third round): code work done. The revamped frontend and the server were merged into one repository, and every feature needed before the pilot was added (`docs/PILOT_ROADMAP.md` section 2)
  - Notes and member guidance were rewritten to the scope of organizing and translating. The checkup physician's findings and reading text are translated and passed on; flags and reference ranges are kept exactly as on the report; a list of questions for the PCP; 5 CDC and USPSTF recommendations (shown only after advisory physician approval)
  - A translation step and translation checks (numbers, grades, laterality, negation, positive, suspected, recommendation wording); release only after a team member has compared every item and translation against the original
  - Member pages (QR first screen, registration and consent, expected results date reminders, upload and hand-off to the Ansim team, report summary, viewing and printing the English note, 4-week survey, resending the link) and the review console (two-factor authentication, comparison with the original, outbox, survey, metrics)
  - Destroying originals after 30 days, destruction at pilot end, two-factor authentication and session expiry for staff, privacy policy page, breach response procedure, consent form ko.v3 draft and final-version tool
  - US code check: found 27 problems among 129 codes and fixed the codes that go out in notes (liver nodule R16.0 to R93.2, eGFR and LDL LOINC, etc.) and 4 retired parent codes. Engine 1.3.1
  - Verified the real call path end to end against a fake API with the official Anthropic SDK. Once there is an API key, a single `npm run smoke:live` confirms the real connection
  - Deployment kit: Ubuntu install script, automatic https, systemd, daily backups
- Remaining for the tech lead: `docs/LAUNCH_CHECKLIST.md` (Anthropic API account, domain, AWS server, installation, configuration values, applying the final consent form, staff accounts, center QR code, rehearsal)
- Design principles (do not change)
  - Member health data is never processed in claude.ai artifacts (a consumer product), only on our own server and a commercial LLM API that does not train on inputs
  - The bridge pilot involves no US healthcare entity, so HIPAA and BAAs likely don't apply. It runs on separate consent for sensitive information and cross-border transfer under Korea's Personal Information Protection Act, and data goes only to providers named in the consent form
  - A BAA is required at the Ansim Care stage, which handles insurer data, so before then BAAs are signed with every subcontractor that handles health information, including the LLM API and cloud
  - Code mapping is done with a version-controlled code dictionary, without a KG or RAG. The LLM only reads and translates and never chooses codes
  - With the automatic release gate alone, 21 of 197 injected errors that harm the plan would go out without review, so the pilot runs with team review of every case (shadow)
- During the pilot
  - Accuracy on the real checkup form is measured from correction records in the review console (the reading correction rate metric), without keeping the reports
  - For the first few cases, adjust effort and review criteria based on reading time, cost, and translation correction rate

### Priority 2: birth-country screening rule engine

- Requests for tidying up the rule engine
  - State the guideline evidence for each item and apply version control
  - Build a review flow where the advisory physician approves each rule
- Move the existing tests (about 350) over as regression tests

## 4. Verification status

| Area | Command | Result |
| --- | --- | --- |
| Engine unit tests | `node test.js` | 124 passing |
| Reading normalization | `node rdtest.js` | 88 passing (including PII removal, recovering truncated output, continued reading, per-page retries, text layer detection) |
| Clinical vignettes | `node vignettes.js` | 51 cases match the plan; all 51 hold even with the short intake; 5.5 screens on average |
| Care loop | `node care_test.js` | 62 passing |
| Random members | `node fuzz2.js` | 400 members, 0 missing out of 1,679 required items (engine intake with no question cap) |
| App question cap | `node fuzz_app.js` | Running the same 400 members with the app cap (3 question screens) drops or downgrades 3.2% (53 items); 0.8% with no cap. Fails above 5% |
| Evaluation set | `cd evals && node run_engine.js` | All 40 cases pass reading, plan, and intake |
| Reading error injection | `cd evals && node inject.js --quiet` | Catches 71.6% of 3,549 errors; 32 silent errors that harm the plan (0.9%) |
| Server pipeline | `node server/test.js` | 146 passing (matching the demo path, note scope, translation and translation checks, unread pages, confirming the member's own report, PII, critical error signals, gate, data terms and consent checks, code validation, QR) |
| 40-case server pipeline | `node server/eval40.js` | 0 misflagged normal readings. Assuming every code is approved and every translation confirmed, 37 of 40 cases pass the gate, and 21 of 197 plan-harming injected errors pass the gate |
| Code validation | `npm run terms` | LOINC 37, ICD-10-CM 93, 0 format errors or unregistered codes. 129 pending approval, 8 retired |
| API flow | `node server/api_test.js` | 180 passing (two-factor authentication, QR and consent, upload, reading and translation, release after comparison with the original, member note, outbox and Twilio, survey, resending the link, help requests, metrics, 30-day destruction of originals, withdrawal, retention cap, pilot end, privacy policy, production configuration checks) |
| SDK path | `node server/live_smoke.js` | 8 passing (reading, second-pass check, and translation against a fake API with the official SDK; model, adaptive thinking, effort, streaming, image order, beta fallback model disabled for member data) |
| Evaluation set grader | `node server/evalset_check.js` | 0 errors on 40 correct readings, 99.8% type match on injected errors, 109 items matched across 4 saved real-model readings |
| Screens | Development server, phone-sized browser | Clicked through by hand from center QR registration to upload, reading, comparison with the original, release, member note, survey, outbox, and metrics (November 25) |

- The 40 evaluation cases are fictional members modeled on real Korean comprehensive checkup report forms, and expectations were written from guidelines before running the engine
- 100% reading accuracy is on these fictional reports and must be measured again on the real checkup form
- The 32 silent harmful errors in the reading error injection benchmark are the starting point for the Priority 1 evaluation set work. The pilot reviews every case, and the review console has reviewers check grades, positive and negative results, reading text, and the values shown on the report one by one

| Error type | Silent harmful errors | Description |
| --- | --- | --- |
| Grade read too high (`grade_up`) | 14 | Reads a grade such as BI-RADS or LI-RADS one level higher |
| Last digit misread (`digit_last`) | 7 | Misreads the last digit of a value |
| Negative/positive flipped (`flip`) | 4 | Reads a test result's negative and positive the wrong way around |
| Grade read too low (`grade_down`) | 4 | Reads a grade one level lower |
| First digit or decimal point misread | 3 | Misreads the magnitude of a value |

## 5. Known limitations

- Clinical rules (including post-visit rules) and evaluation expectations have not been reviewed by clinicians
- The demo's reader depends on the claude.ai artifact feature. Outside an artifact, only replay of saved results works (the pilot server uses the Anthropic API)
- `backend-prototype/` is pinned to a copy of engine 0.9.0. In the current engine 1.3.1, answers to history questions became arrays, so connecting it as is causes errors
- `experiments/voi_fuzz.js` reports 40 missing `hp_test` items based on the old VOI logic. It is not a current gate and needs checking
- There is no record yet of reading a real form with the real Claude API. Once the API account exists, start by checking a fictional report with `npm run smoke:live`
- Some codes used in the engine's internal guidance (items among the 27 code check findings that don't go out in notes: H. pylori B96.81, cervical R87.610 as a blanket code, etc.) must be fixed before the insurer stage. Codes that go out in notes have been fixed, and since all are pending advisory physician approval, they are marked with * in notes
- Items dropped by the question cap are mostly smoking details (lung CT, abdominal aortic ultrasound, smoking cessation) and gastroscopy finding details (intestinal metaplasia, atrophic gastritis follow-up). They can be recovered with "A few more questions" on the guidance screen, which is optional
- Birth-country-specific wording (e.g. the hepatitis B wording for Taiwanese members) is translated only into that member's language. Members in other languages who follow the same path see English
- Translations exist in 6 languages, but some names and date fragments remain in the original
- AI hospital calls are shown only as text transcripts, with no audio

## 6. References

- `docs/PILOT_READER.md`: design of the pilot reading engine (server pipeline, code dictionary, release decisions, LLM data terms, remaining work)
- `docs/PILOT_ROADMAP.md`: production work list and status, external work, pilot start conditions
- `docs/LAUNCH_CHECKLIST.md`: what the tech lead does before the pilot (accounts, server, configuration, checks), daily tasks during operation, the CEO's share
- `docs/INCIDENT_RESPONSE.md`: privacy incident response procedure
- `docs/PRIVACY_SECURITY.md`, `docs/EVALSET_GUIDE.md`, `docs/DEPLOY.md`: cross-border transfer and security, building the evaluation set, deployment and operations

- AI voice call regulation: the FCC treats AI-generated voice calls as artificial voice under the TCPA, requiring the recipient's prior consent
  - https://www.fcc.gov/document/fcc-makes-ai-generated-voices-robocalls-illegal
  - https://www.federalregister.gov/documents/2024/09/10/2024-19028/implications-of-artificial-intelligence-technologies-on-protecting-consumers-from-unwanted-robocalls
