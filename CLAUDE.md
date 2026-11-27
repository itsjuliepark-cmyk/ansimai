# Ansim AI Repository Guidelines

This repository contains the demo, risk prediction engine, checkup report reader, and post-visit care loop for "Ansim", an AI health coordinator for first-generation immigrants. The single-HTML demo (a claude.ai artifact) and the 50-member checkup center pilot server (`server/`, `deploy/`) live in the same repository. Code work on the pilot server is done; what remains is accounts, server installation, configuration, and legal and advisory physician review (`docs/LAUNCH_CHECKLIST.md`).

Before starting work, read these two documents first.

- `docs/HANDOFF.md`: business context, demo vs. production, action items, verification status
- `docs/ARCHITECTURE.md`: code structure, data flow, key functions
- For pilot server work, also read `docs/LAUNCH_CHECKLIST.md` (remaining work before launch), `docs/PILOT_ROADMAP.md` (work list and status), and `docs/PILOT_READER.md` (server pipeline, translation, code dictionary, release decisions, LLM data terms)
  - For consent, security, deployment, incident response, and the evaluation set: `docs/PRIVACY_SECURITY.md`, `docs/DEPLOY.md`, `docs/INCIDENT_RESPONSE.md`, `docs/EVALSET_GUIDE.md`

## Working principles

- All member, hospital, doctor, result, and insurer data is fictional. Real patient data never goes into the repository, commits, test fixtures, prompt examples, or logs
  - Real reports are processed only on the pilot server, with member consent (sensitive information, cross-border transfer, and the named recipients), and on an LLM API account that does not train on inputs. Never put them into the claude.ai consumer interface or artifacts. Never keep real reports separately in an evaluation set folder
  - The repository holds only de-identified synthetic data. `data/real/` and `*.phi.*` are blocked by `.gitignore`
- The pilot runs as a free, unpaid, contract-free student project (the Ansim pilot team) without a legal entity (decided November 25, 2026). So there is no BAA with the LLM provider, and the basis for member data is consent to sensitive information processing and cross-border transfer. A BAA will be signed before the insurer pilot (Ansim Care)
  - The PCP note is limited to organizing and translating the report (`server/note.js`). Do not add new normal or abnormal judgments, disease risk predictions, recommendations for specific tests or treatments, or the word "diagnosis". The engine's guidance plan is kept for internal review only
  - Public agency recommendations (CDC, USPSTF) live in `server/guidance/public.v1.json` with their sources, and only items the advisory physician has set to `status: approved` go into released notes
  - Report text goes through the translation step (`server/translate.js`), and the reviewer is alerted if numbers, laterality, negation, positive and negative, malignancy, degree, or units change. Release requires comparing every item and translation with the original
- When changing clinical rules, always link the evidence with an `EVIDENCE` key in `engine.js`. Never add rules without evidence
- Write evaluation expectations from guidelines before running the engine. Never change expectations to make tests pass
  - `evals/cases.frozen.v1.js`, `evals/cases.frozen.v2.js`, and `evals/frozen.sha` are frozen. If they need to change, create a new version file and record the reason
  - Don't hide the fact that clinical rules and expectations have not yet been reviewed by clinicians, in outputs or commit messages
- After changes, confirm that `npm run check` (build, unit tests, evaluation) passes
- Commit and push only when the user asks

## Commands

| Command | Contents |
| --- | --- |
| `npm run build` | Concatenates `src/` to generate `index.html` (`build.sh`) |
| `npm run serve` | Local server at `http://localhost:8765/index.html` (`#member` member app, `#console` insurer console, `#bridge` Ansim Bridge) |
| `npm test` | 124 unit, 88 reading, 51 vignette, 62 care loop, 400 random members (engine intake, app question cap), 146 server pipeline, 180 API flow, and 8 SDK path checks. Exit code 1 on failure |
| `npm run eval` | Engine validation on the 40-case evaluation set, reading error injection benchmark (`evals/inject.js`), 40-case server pipeline and release gate (`server/eval40.js`), evaluation set grader validation (`server/evalset_check.js`) |
| `npm run serve:pilot` | Pilot server in development mode (`http://localhost:8780/review/`, `/upload/`, `/privacy/`). Uses only synthetic data and saved readings and translations. Staff tokens, member links, and the center QR link are printed to the console. For another port, `node server/dev.js --port 8790 --dir .data/dev2` |
| `npm run smoke:live` | If `ANTHROPIC_API_KEY` is set, reads and translates one fictional report with the real Claude API (not member data) |
| `npm run terms` | Code validation (LOINC check digits, ICD-10-CM format, unregistered codes). `-- --write` adds new codes as pending approval |
| `npm run check` | Runs the three above in order |

- The screen check tools require Python Playwright: `pip install playwright && playwright install chromium`. The Chrome path can be set with the `CHROME` environment variable
  - With `npm run serve` running, `python3 tools/care_walk.py kim`: automatically runs the care loop to the end and collects missing translations (see the member ids below)
  - `python3 tools/visit_docs.py` (from the repository root): regenerates the visit report samples `sample/v_*.jpg` and `sample/v_*.json`
  - `cd evals && python3 render.py`: regenerates the evaluation report images
- `experiments/` holds exploratory scripts and is not a gate. `experiments/voi_fuzz.js` reports missing `hp_test` items based on the old VOI logic, so treat it as reference only

## Code map

| Path | Role |
| --- | --- |
| `engine.js` | Risk prediction and guidance engine 1.3.1 (27 rules, 99 evidence entries, 11 birth-country groups, 35 questions). Pure functions, UMD (`window.Ansim`, Node `require`) |
| `src/reader.js` | Checkup report reader. Photo or PDF, Claude extraction, verification, PII removal, range checks, US codes, conversion to engine input. For PDFs, picks between `pdfjs/` (modern browsers) and `pdfjs/legacy/` (older phones) by feature detection |
| `src/care.js`, `care_data.js` | Post-visit care loop. AI booking, visits, applying results, follow-up scheduling. `care_data.js` holds fictional hospitals and visit scenarios |
| `src/member.js`, `src/intake.js` | Member app screen flow and intake questions |
| `src/journey.js`, `src/callconv.js`, `src/callcues.js` | Ansim Bridge demo journey (checkup center QR, direct upload, finding a Korean-speaking doctor) and AI counseling calls. For demos only; the real pilot member pages are in `server/public/` |
| `src/console1.js` to `console3.js` | Insurer console (operations, data and accuracy, evidence, booking and results tracking) |
| `src/core.js`, `src/events.js` | Shared state `S`, translation functions, routing and events |
| `personas.js`, `plandata.js`, `cohort.js` | 12 demo members, insurer feed format, 4,000 synthetic members |
| `i18n.js` | Translations for 6 languages keyed on English (zh, zht, vi, ja, es, hi) |
| `evals/` | 40-case evaluation set (including report images), engine validation, reading error injection benchmark |
| `server/` | Checkup center pilot server. A single Node 24 process whose only external package is the official Anthropic SDK (`node:sqlite`, `crypto`, `http`) |
| `server/pipeline.js`, `coding.js`, `triage.js`, `review.js` | Reading pipeline (reusing `src/reader.js` and the engine), code mapping, release decisions (including conditions that block release), reviewer confirmation and applying edits |
| `server/translate.js`, `note.js`, `guidance.js`, `guidance/` | Report text translation and automatic checks, PCP note (organizing and translating scope), public agency recommendations |
| `server/llm.js`, `terminology.js`, `terminology/` | LLM connection with data terms and consent checks; code list, findings lexicon, and validation |
| `server/store.js`, `crypto.js`, `consent.js`, `consent/`, `privacy.js` | Encrypted store and hash-chained access log, consent text and records, privacy policy page |
| `server/app.js`, `worker.js`, `main.js`, `config.js`, `totp.js`, `qr.js` | HTTP API, reading, notification, and destruction jobs, server commands, configuration validation, staff two-factor authentication, QR |
| `server/lifecycle.js`, `notify.js`, `metrics.js` | Member schedules (welcome, upload nudges, result notifications, 28-day survey, 30-day destruction of originals, pilot end), text messages (manual or Twilio), pilot metrics |
| `server/public/` | Member pages (`upload.*`, note printing `note.*`) and the review console (`review.*`) |
| `server/test.js`, `api_test.js`, `live_smoke.js`, `dev.js` | Pipeline tests, API flow tests, SDK path check, development server |
| `deploy/`, `tools/consent_fill.js` | Ubuntu install script, Caddy, systemd, daily backups, operations command (`ansimctl`), building the final consent form |
| `server/evalset.js`, `tools/capture_variants.py` | Real-form evaluation set grader, generating photographed versions |
| `backend-prototype/` | Prototype of a 4-step pipeline on insurer claims data. Pinned to a copy of engine 0.9.0 (`lib/`), so it needs porting to the current engine |

Demo member ids: `kim`, `lee`, `chen`, `nguyen`, `lin`, `tanaka`, `gonzalez`, `patel` (default), `baek`, `ha`, `yoon`, `namgoong` (report reading examples)

## Coding rules

- There is no bundler. `build.sh` concatenates `src/*.js` into a single block scope, so don't use module import and export. Watch out for global name collisions
  - Add new files in the order `build.sh` uses. CSS goes in the order `style2`, `style3`, `style4`
- Keep `engine.js`, `personas.js`, `care_data.js`, `plandata.js`, and `cohort.js` as pure modules that don't touch the DOM, so they can be reused on the server as is
- Write UI strings as `t(ko, en)`. The other 6 languages are looked up by the English key in `i18n.js`
  - Add new English strings to `TR` in `tools/i18n_v5.py` in 6 languages, then run `python3 tools/i18n_merge.py i18n_v5.py`
  - Ansim Bridge and the counseling call are Korean-only and are not translated
  - Strings with values use `{0}` pattern keys. Dates in `Mon D, YYYY` format are handled by `trn` in `core.js`
- The demo reference date is `AS_OF = 2026-11-23` (`src/core.js`). The care loop uses the `S.care.today` demo clock
- The reader's LLM call is tied to `window.claude.use('sample')` (a claude.ai artifact feature). Before sign-in, it replays the saved results in `sample/*precomputed.json` and `sample/v_*.json`. In production, only this call is replaced with a server API, and `rdPrompt`, `rdVerifyPrompt`, `rdNormalize`, `rdCross`, and `rdRaw` are reused
  - `server/reader_core.js` loads the part of `src/reader.js` before the `/* ---------- screens` marker as is. Change reading logic only in `src/reader.js`, and never move or delete this marker
  - On the server, member data (`dataClass: 'phi'`) is refused before the LLM call if `ANSIM_LLM_TERMS` (a record confirming that the API account doesn't train on inputs) is missing, or if the provider isn't among the recipients (`recipients`) in the consent text the member agreed to. Never turn this check off or work around it
  - Never let the LLM choose codes. Codes come only from item keys, the engine, and `server/terminology/lexicon.v1.json`, and new codes must be added to `codes.v1.json` as pending approval for tests to pass
  - Never weaken blocking processing before consent, the production configuration checks (keys, LLM data terms record, providers named in the consent text, https, approved consent text, retention period), the shadow default, or the access log
  - Server logs and error responses keep only error codes and ids. Never log messages that could contain report text
  - Screen copy uses the polite informal style (해요체) on the member upload pages and the formal polite style (합니다체) in the review console

## Copy and documentation rules

- Korean copy in the member app uses the polite informal style (해요체), and the insurer console uses the formal polite style (합니다체)
- Documentation is written in English, in a concise style: prose paragraphs in full sentences, and tables and bullets as short fragments
- Never use the em dash (U+2014) or the middle dot (U+00B7) in any copy, document, or answer
- Don't put a "Label:" style heading in front of bullets
- Never tell members a checkup is "free". Say instead that Ansim guides them to the route where it costs $0 or the least through insurance or a local health center

## User-friendliness principles (as of the November 25 revamp)

- Ask members as little as possible. The question screen cap is `Q_BUDGET` (Care 3, Bridge 2). To raise the cap, check with the user first, along with `fuzz_app.js` results
- Only confirm what's already known (insurer records, reports) and never ask again. Tests already received are not asked up front; on the guidance screen, the member removes them with one tap
- Never leave members stuck when something fails. If reading fails, offer read again and hand it to a person; if there are no results yet, book first and get results later
- In the pre-incorporation pilot, keep partner hospitals, partner insurers, direct transfer from centers, AlimTalk, and paid features off the screens

## Current priorities

Based on the action items in `docs/HANDOFF.md`.

1. Start the 50-member checkup center pilot (code done; accounts, server installation, legal review of the consent form, advisory physician review, and rehearsal are in `docs/LAUNCH_CHECKLIST.md`)
2. Tidy up the birth-country screening rule engine (guideline evidence, version control, advisory physician approval flow)
