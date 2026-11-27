# Ansim AI Code Structure

As of November 25, 2026, engine 1.3.1

## At a glance

The demo is a single HTML page with no bundler. `build.sh` concatenates the HTML, CSS, and JS in `src/` into `index.html`, and the engine and data modules are loaded as separate `<script>` tags. The engine and data modules are pure modules that don't touch the DOM, so they are tested by `require`-ing them directly in Node and can be reused in the production server.

```
Member input ──┐
Report ────────┼─> Reader (src/reader.js) ─> raw record ─┐
Insurer feed ──┘                                          ├─> engine.evaluate() ─> guidance items (tier, due, evidence, codes)
Visit results ───> Care loop (careApply) ─> updated profile ┘            │
                                                                         ├─> Member app (src/member.js, src/care.js)
                                                                         └─> Insurer console (src/console*.js)
```

## 1. Files

| File | Form | Role |
| --- | --- | --- |
| `engine.js` | UMD (`window.Ansim`) | Risk calculation, rules, intake question order, record parsing, comparison with standard guidance, applying the care loop |
| `personas.js` | UMD (`window.AnsimPersonas`) | 12 demo members and their records |
| `care_data.js` | UMD | Fictional hospitals and doctors, visit scenarios (`SCEN`), generic results (`GEN`), prescriptions (`RX`) |
| `plandata.js` | UMD (`window.AnsimPlanData`) | Insurer feed format (eligibility, medical claims, pharmacy claims, lab results) and conversion to engine input |
| `cohort.js` | UMD (`window.AnsimCohort`) | Synthetic member generation for the console (fixed seed), targeting and calibration calculations |
| `i18n.js` | Global (`window.AnsimI18n`) | Array of English keys and translation arrays for 6 languages |
| `src/core.js` | App | State `S`, language functions (`t`, `trn`), shared utilities |
| `src/member.js` | App | Member app screen flow, personalized guidance, booking help |
| `src/intake.js` | App | One-screen basic information, step-by-step progress, one-tap confirmation on the guidance screen |
| `src/reader.js` | App | Checkup report reader |
| `src/journey.js` | App | Ansim Bridge pilot journey (checkup center QR, number and consent on one screen, waiting for results, notifications, direct upload, finding a Korean-speaking doctor). Based on the no-legal-entity pilot |
| `src/callconv.js`, `src/callcues.js` | App | AI counseling call dialogue and recorded audio segments. New lines without a recording (`CV_TTS`) play with device speech (speechSynthesis) and captions |
| `src/care.js` | App | Care loop screens (AI booking, demo clock, results, before/after comparison) |
| `src/console1.js` to `console3.js` | App | Insurer console |
| `src/events.js` | App | Rendering, click handling (`data-act`), hash routing |

- Routing is hash-based: `#member` (default), `#console`, `#bridge`
- Clicks are handled through the `data-act` attribute. Care loop actions are first passed to `careAct(act, v)` in `events.js`
- The screen check tools read state through `window.__ansim.S`

## 2. Engine (`engine.js`)

### Input profile

| Field | Contents |
| --- | --- |
| `country`, `birthYear`, `birthMonth`, `sex`, `arrivalYear` | Basic information |
| `answers` | Intake answers (keyed by question id) |
| `claims` | Facts from insurer data (past tests, prescriptions, etc.) |
| `rawRecord` or reading result | Report record structured by `parseRecord` |
| `plan` | Insurance type (e.g. `MA` Medicare Advantage) |

### Key functions

| Function | Contents |
| --- | --- |
| `evaluate(profile, opts)` | Returns `{ version, asOf, profile, items, standard, trace, factors, record, risk, summary }`. Supports `opts.asOf` and `opts.params` |
| `parseRecord(raw)` | Structures line-based records from the reader or scenarios into `labs`, `meas`, `hbsag`, `hp`, `egd`, `colo`, `mammo`, `hist`, etc. |
| `nextQuestion(p, asOf)`, `nextQuestionVOI(p, asOf, opts)` | Picks the next question. VOI asks first the questions whose answers are most likely to change the guidance |
| `standardPlan(profile, opts)` | Plan based on standard US guidance (USPSTF, etc.). Used for comparison with Ansim guidance |
| `careApply(profile, visits, asOf)` | Merges visit results into the record. Earlier values of the same test move to `hist` to keep the trend, and answers, claims, prescriptions, referrals, follow-up orders, and closures go into `p.care` |
| `computeRisk`, `itemTitle`, `intakePath`, etc. | Helper functions. See the `api` object at the end of the file for the full list |

### Guidance items (`items[]`)

- Key fields are `id`, `tier`, `score`, `due`, `title {ko, en}`, `why`, `evidence`, `icd`, `tests`, `cov`, `diff`, `rule`, `source`
- `tier` order is `urgent < now < next < routine < info < done` (`TIER_RANK`)
- `diff` is the difference from standard US guidance (not in the standard, prioritized over the standard, earlier start, etc.)
- `source` is where the judgment came from (report, insurance record, member answer, estimate based on birth country and age)

### Rules and evidence

- 27 rules: `alarm hbv hcv masld fluke hpylori gastric crc breast cervix lung diabetes lipids bp_kidney_blood abdomen afib thyroid bone tb chagas panc npc hbv_core tumor_markers thyroid_fn prostate vaccines`
- 99 evidence entries (`EVIDENCE`), 11 birth-country groups (`COUNTRIES`), 35 questions (`QUESTIONS`)
- Risk is calculated in this order: defaults for birth country and birth year, years lived in the birth country, family history and lifestyle weights, home-country test results (adjusted for test accuracy)

### Care loop (`careLoop`)

- Runs inside `evaluate`, right before `standardPlan`
- Treatment tracking handlers `CARE_TX`: `hp_quad` (eradication confirmation), `statin` (lipid recheck), `arb` (potassium and creatinine recheck), `iron` (hemoglobin recheck), `hepb_vax` (second dose), `mdpp` (diabetes prevention program)
- Referrals (`ref_*`) stay at `now` until closed by a visit. A doctor's follow-up orders get a tier based on their due date
- Also handles confirming chronic kidney disease (G and A stages), resetting the liver cancer surveillance cycle after liver imaging, confirming the cause of anemia after both endoscopies, and closures ("completion date and details")

## 3. Reader (`src/reader.js`)

| Stage | Function | Contents |
| --- | --- | --- |
| Input | `rdIntake` | Turns photos and PDFs into per-page image strips and splits them into call batches (up to 2 pages per call, `RD_PAGES_PER_CALL`). For PDFs, pdf.js also extracts text, and if the text layer is intact (`rdTextOK`), it reads from text alone without images. Instruction pages with no result values (not matching `rdResultPage`) are skipped |
| Extraction | `rdExtract`, `rdCall`, `rdPrompt` | Claude produces JSON with a fixed vocabulary (`key`, `label`, `value`, `unit`, `ref`, `flag`, `date`, `past[]`, `confidence`, `patient_sex`, `patient_birth_year`). Two batches in parallel. If output is truncated, `rdSalvage` keeps only complete items and makes continuation calls (up to 2); `rate_limited` retries once after 5 seconds; failed batches are reread page by page, and it proceeds even if only some succeed (marking `failed` pages) |
| Merge | `rdMerge` | Combines the results of multiple calls into one |
| Verification | `rdVerify`, `rdVerifyPrompt`, `rdVerifyApply` | A second call rechecks against the images. Optional, with a 60-second limit; reading continues even if it fails (`meta.verifySkipped`) |
| Normalization | `rdNormalize`, `rdScrub`, `rdConvert`, `rdRef` | PII removal (name, resident registration number, contact details), unit conversion, reference range interpretation |
| Cross-check | `rdCross`, `rdEgfr` | Flags contradictions between values, out-of-range values, confusion with earlier columns, etc., and sends them for member confirmation |
| Engine input | `rdRaw` -> `A.parseRecord` | Converts to the line-based record the engine reads |

- The only LLM call is the single function `rdClaude()` obtains from `window.claude.use('sample')`. When moving to a server, replace this function with a server call using the same interface (prompt, image array, streaming text), and everything else can be used as is
- Before sign-in, it replays `sample/precomputed.json` (Korean report), `sample/us_precomputed.json` (US record), `sample/c*.json` (example reading members), and `sample/v_*.json` (visit reports)
- The example report (`rdsample`) replays the saved reading immediately with no live call. This removes from the example path the live call errors that were the main cause of reading failures in the demo
- If a live reading ultimately fails, the member screen shows "Read again" and "Hand it to the Ansim team" (a person organizes it within a day). In pilot operations, a person must handle this queue
- Sex and birth year are read from the sex, date of birth, and age on the report; if missing, only the year and sex are calculated from the front part and first digit of the back part of the masked resident registration number. The resident registration number itself is never stored
- PII removal, truncated output recovery, continued reading, per-page retries, and text layer detection are tested by `rdtest.js`

## 4. Care loop screens (`src/care.js`, `care_data.js`)

- State lives in `S.care`: `today` (demo clock), `prefs` (booking preferences), `appts` (appointments), `visits` (visits), `read` (documents the AI read), `seen` (notifications seen)
- `careP()` builds the current profile with `A.careApply(S.p, careVisits(), today)`, and `evalMe()` evaluates it
- Booking routes
  - `api`: live booking integration (assumes FHIR scheduling or a booking platform)
  - `call`: the AI calls the hospital (English call transcript and translation)
  - `fetch`: retrieves records only, with no booking
- For HMOs, the booking date (`bookOn`) is set after the referral (`refDate`) and prior authorization (`paDate`)
- Doctor selection is sorted by language match, sex preference, distance, and first available appointment. For an urgent member, if a native-language doctor is more than 14 days out, it picks a faster option with an interpreter
- Notification types are `booked`, `visit`, `result`, and `due` (10 days before the due date), and the "Next notification" button moves the demo clock to the next notification
- Scenario format (`SCEN[member id]` in `care_data.js`)

| Field | Contents |
| --- | --- |
| `id`, `stop`, `day`, `time`, `resDay` | Visit identifier, specialty, days from the reference date, time, day results arrive |
| `ch`, `src`, `claims` | Booking route, result source (`fhir`, `doc`, `program`), claim CPT |
| `lines` | Result lines (`L(label, value, en, date)`) |
| `ans`, `rx`, `ref`, `follow`, `close` | Answer updates, prescriptions, referrals, follow-up orders, closure |
| `docs`, `needs`, `interp`, `alt`, `fetch` | Visit reports, referral and prior authorization needs, interpreter, alternative visit, record retrieval |

## 5. Insurer data pipeline (`backend-prototype/`)

- A Node prototype that processes a synthetic insurer feed (30 members of a fictional insurer) in 4 steps
  1. Birth country estimation (`output/step1_birth_country.csv`)
  2. Screening gap flags (`step2_gap_flags.csv`)
  3. Question plan (`step3_question_plan.csv`)
  4. Outreach list (`step4_outreach_list.csv`)
- Run `python3 backend-prototype/make_inputs.py`, then `node backend-prototype/pipeline.js`
- `lib/engine.js` is a copy of engine 0.9.0. Switching to the current engine causes errors in `hxApply` because of the difference in history answer format (arrays), so input conversion must be aligned first

## 6. Evaluation (`evals/`)

| File | Contents |
| --- | --- |
| `cases.js` | Definitions of the 40 evaluation cases (fictional members, report contents, expectations, evidence) |
| `cases.frozen.v1.js`, `cases.frozen.v2.js`, `frozen.sha` | Frozen versions and hashes. Do not modify |
| `img/` | Report images (including simulated photos) |
| `render.py`, `render_data.json` | Report image generation |
| `run_engine.js`, `evalcore.js` | Plan validation on perfectly read records and intake simulation |
| `inject.js` | Injects one error at a time and classifies the result as caught, harmless, plan change, or harmful |
| `build_page.sh` | Builds the live reading evaluation page (`evals/page/`). Uploaded to claude.ai to measure real Claude reading accuracy |

## 7. What to reuse when moving to production

| Reuse | What to change |
| --- | --- |
| All of `engine.js`, `parseRecord`, `careApply` | Storage and version control, per-rule approval records |
| `rdPrompt`, `rdVerifyPrompt`, `rdNormalize`, `rdCross`, `rdRaw` | Replace `rdClaude` with a server API call; a review queue for low-confidence items |
| Feed parsing in `plandata.js` | Support real insurer feed formats |
| Evaluation set and about 350 tests | Add an evaluation set on the real checkup form |

## 8. Pilot server (`server/`, `deploy/`)

This is the implementation that takes the reader reuse in section 7 into a real service. It is a single Node 24 process whose only external package is the official Anthropic SDK. Design decisions and measurements are in `docs/PILOT_READER.md`, installation in `docs/DEPLOY.md`, and remaining work before launch in `docs/CTO_CHECKLIST.md`.

```
Member phone ─ QR ─> 3 consents ─> report photos, PDF ─> reading job (worker.js)
                                                     │
                     Extraction and second-pass reading (llm.js, reader_core.js) ─> engine, codes (pipeline.js, coding.js)
                                                     │
                     Report text translation and automatic checks (translate.js) ─> note (note.js, guidance.js)
                                                     │
Review console ─ compare every item and translation with the original (review.js) ─> release ─> member summary and English note, result notification
                                                     │
                     28-day survey, 30-day destruction of originals, destruction at pilot end (lifecycle.js)
```

| File | Role |
| --- | --- |
| `reader_core.js` | Loads the front part of the screen code in `src/reader.js` as is and exports the reading functions |
| `llm.js` | Implements the `C.s(prompt, { images })` interface the reader calls. `replay`, `anthropic` (official SDK, `claude-opus-5-5`, adaptive thinking, streaming), `bedrock`. Member data is refused if `ANSIM_LLM_TERMS` is missing or the provider isn't in the consent text the member agreed to, and the beta fallback model is always off |
| `pipeline.js` | `readReport(input, opts)`: extraction, normalization, second-pass reading, confirming the member's own report, engine, codes, translation, release decision, note |
| `translate.js` | English translation of report reading text and deterministic checks (numbers, grades, laterality, negation, positive and negative, malignancy, degree, units, suspected, recommended). Translations written by reviewers go through the same checks |
| `note.js`, `guidance.js`, `guidance/public.v1.json` | English note for the PCP (organizing and translating scope, marked as a draft before review), Korean summary for the member, 5 public agency recommendations (only items approved by the advisory physician go into released notes) |
| `terminology.js`, `terminology/` | Code list and approval status, findings lexicon, LOINC check digit and ICD-10-CM format validation |
| `coding.js` | LOINC, ICD-10-CM, CPT, and findings without codes for one report (shown in notes only as "Suggested") |
| `triage.js` | Critical error types, review reasons, `shadow` and `gated` policies |
| `review.js` | Reviewer value confirmation, edits, exclusions, translation confirmation and edits, code assignment. Conditions that block release (`releaseBlockers`) |
| `crypto.js`, `store.js` | AES-256-GCM field and file encryption, signed tokens, SQLite store (secure_delete), hash-chained access log, notifications, surveys, staff sessions, withdrawal and destruction |
| `consent.js`, `consent/ko.v3.json`, `privacy.js` | Consent text (collection and use, sensitive information, cross-border transfer) and records, recipient checks, privacy policy page built from the consent text |
| `app.js` | HTTP API, role-based authentication, request size and rate limits, security headers, serving member pages and the review console |
| `worker.js` | Reading job queue, retries for transient failures, discarding finished readings after withdrawal, cost and version records, sending notifications and destruction every minute |
| `lifecycle.js`, `notify.js` | Schedules for welcome, upload nudges, result notifications, and the 28-day survey (US morning), 30-day destruction of originals, destruction at pilot end, text messages (manual outbox or Twilio) |
| `totp.js` | Staff two-factor authentication (RFC 6238), 15-minute lockout after 5 failures |
| `main.js`, `config.js`, `dev.js` | Server commands (serve, check, staff, center-qr, housekeeping, backup, keygen, audit), production configuration checks, development mode |
| `qr.js`, `metrics.js` | QR codes (SVG), pilot funnel metrics, survey tallies, cost per report, CSV |
| `public/upload.*`, `public/note.*`, `public/review.*` | Member pages (photos organized with the demo's `rdIntake`), note print page, review console |
| `evalset.js`, `evalset_check.js` | Real-form evaluation set runner and grader, grader validation |
| `test.js`, `api_test.js`, `live_smoke.js`, `eval40.js` | 146 pipeline tests, 180 API flow tests, 8 SDK path tests, release gate measurement on the 40-case evaluation set and injected errors |
| `deploy/` | Ubuntu 24.04 installation (`setup.sh`), Caddy automatic https, systemd service, daily backup timer (keeps 7), operations command (`ansimctl`) |

### API summary

| Path | Role | Contents |
| --- | --- | --- |
| `GET /api/m/start`, `POST /api/m/consent` | Member (QR token) | Consent text, consent record, member session issuance. With a shared center QR, creates the member along with name and phone number |
| `POST /api/m/profile`, `/api/m/uploads`, `PUT .../pages/:n/:strip`, `POST .../submit` | Member (session) | Basic information, uploads, image strips, queuing a reading job after submission |
| `GET /api/m/reports`, `GET /api/m/reports/:id/note` | Member (session) | Progress status, Korean summary, released English note |
| `GET`, `POST /api/m/survey`, `POST /api/m/help`, `/api/m/link`, `/api/m/withdraw` | Member (session) | 28-day survey, help requests, resending the link, withdrawing consent and destruction |
| `POST /api/staff/login`, `/logout`, `GET /api/staff/me` | Staff | Token and 6-digit code sign-in, 12-hour session (ends after 30 minutes idle) |
| `GET`, `POST /api/staff/members`, `.../qr`, `.../identity`, `.../link`, `POST /api/staff/center-qr`, `POST /api/events` | Coordinator | Member list and registration, issuing QR codes, identity lookup (logged), resending links, recording note delivery and PCP visits |
| `GET /api/staff/outbox`, `POST .../:id/:action`, `GET /api/staff/surveys` | Coordinator | Notifications to send (sent, skipped, retry), survey responses |
| `GET /api/review/queue`, `/done`, `/reports/:id`, `/pages/:id`, `POST .../edit`, `.../sign`, `GET .../note` | Reviewer | Review queue, details, original images, confirmation and edits, release, rereading, and rejection, note |
| `GET /api/codes`, `POST /api/codes/decide` | Reviewer | Code approval and rejection |
| `GET /api/metrics/funnel`, `.csv` | Analyst, coordinator | Pilot metrics |
| `GET /api/admin/audit`, `GET /healthz`, `GET /privacy/` | Admin, public | Access log integrity, health check (pending readings, failed readings, notifications to send), privacy policy |

## 9. Intake question cap (`src/member.js`, `src/intake.js`)

- The question screen cap is `Q_BUDGET` (Care 3, Bridge 2). Symptoms and history are one screen (`rCombo`), so they count once. Basic information (`Q_BASIC`) doesn't count
- The list of tests already received (`scr`) and year of immigration aren't asked up front. They're confirmed with "Already had it?" for each test on the guidance screen (`startWith`; `brTrim` for the bridge)
- When the cap is reached, `qState()` returns `capped` and `more`, and the guidance screen shows "Answer a few more questions for better accuracy" (`qmore`, optional)
- `fuzz_app.js` measures the cost of this policy. With 400 random members, 3.2% of 1,679 required items are dropped or downgraded one level (0.8% with no cap). It fails above 5%
