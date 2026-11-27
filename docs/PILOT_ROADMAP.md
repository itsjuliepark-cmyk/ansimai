# Pilot Production Work List

As of November 25, 2026 | Written by Julie (organized with Claude)

*Clinical rules, code mappings, public agency recommendation wording, and consent text have not yet had clinical and legal review. Reflects the decision, as of November 25, 2026, to proceed as a student project without a legal entity.*

## At a glance

The entire process is now complete in code: 50 customers of a partner checkup center register via QR code, upload their report themselves when results are out, receive an English note and a Korean summary that a team member has compared with the original, and answer whether they visited their PCP 4 weeks later. What remains is work people have to do, such as accounts, servers, and legal and medical review (`docs/LAUNCH_CHECKLIST.md`).

- The pilot runs as a free, unpaid, contract-free student project without a legal entity. There is no BAA, and real member data goes only to LLM providers named in the consent text the member agreed to
- Notes and member guidance are limited to organizing and translating the report. No new normal or abnormal judgments, disease risk predictions, or recommendations for specific tests or treatments. The engine's guidance items are used only for internal reference and metrics
- Every report is released only after a team member has compared every item and translation with the original (shadow)

## 1. Overall flow

```
Partner checkup center ──QR flyer──> member's phone
                                │ name, number, expected results date, consent (collection and use, sensitive information, cross-border transfer, optional: 4-week survey)
                                │ registration text (personal link)
                                │ morning of the expected results date: "Please upload your report" text
                                │ birth year and sex, photo or PDF (converted to page strips in the browser)
                                v
                      Ansim server (US region, encrypted storage, access log)
                                │ reading (LLM named in the consent form) -> second-pass check -> codes -> translation -> translation check
                                v
                      Review console (team member compares every item and translation with the original, two-factor authentication)
                                │ release -> "Your note is ready" text
                  ┌─────────────┴─────────────┐
                  v                           v
        English note (member shows or prints it)   Korean report summary, questions to ask the PCP
                  │
        originals destroyed after 30 days | survey text after 4 weeks -> PCP visit, extra tests, how helpful -> pilot metrics
        everything destroyed the day after the pilot ends
```

## 2. Code work (all done)

| ID | Task | Contents | Files |
| --- | --- | --- | --- |
| A1 | Reading pipeline | Extraction, normalization, second-pass reading, engine (internal), codes, release decision. Aligned with the revamped reader (text layer, 2 pages per call, per-page retries) | `server/pipeline.js` |
| A2 | Code dictionary and validation | Code list, findings lexicon, LOINC check digit, ICD-10-CM format, blocking unregistered codes. Applied the code check (27 reviewed, including liver nodule R93.2); unused codes marked retired | `server/terminology*` |
| A3 | Release decision | Critical error types, translation, unread pages, confirming the member's own report, shadow and gated policies | `server/triage.js` |
| A4 | Encrypted store and access log | Separating identity and health data, AES-256-GCM, hash-chained access log, automatic migration of existing DBs | `server/store.js` |
| A5 | Consent | Consent form ko.v3 draft (in the student team's name, 3 required, optional survey), blocking processing before consent, destruction on withdrawal, blank checks, a tool to build the final version | `server/consent*`, `tools/consent_fill.js` |
| A6 | Note and Korean summary | Rewritten to the organizing and translating scope. Translation of the checkup physician's findings, report flags kept as is, translation of reading text, list of questions for the PCP, 5 CDC and USPSTF recommendations (shown only after advisory physician approval), "not a diagnosis" wording | `server/note.js`, `server/guidance*` |
| A7 | Translation and translation checks | One translation call for Korean sentences; checks that numbers, grades, laterality, negation, positive, suspected, and recommendation wording are preserved | `server/translate.js` |
| A8 | Member pages | QR first screen, registration and consent on one screen, expected results date, upload and hand-off to the Ansim team, report summary, viewing and printing the note, survey, resending the link, withdrawing consent | `server/public/upload.*` |
| A9 | Review console | Two-factor sign-in, comparison with the original (individual confirmation items and bulk confirmation), translation confirmation, release blocking reasons, members and notifications, outbox, survey, metrics, code approval, access log | `server/public/review.*` |
| A10 | Staff authentication | Token and TOTP, 12-hour sessions ending after 30 minutes idle, lockout after 5 failures, required in production mode | `server/totp.js` |
| A11 | Text notifications | Registration, expected results date, note ready, 4-week survey, link requests. Manual outbox by default, Twilio optional | `server/notify.js`, `server/lifecycle.js` |
| A12 | Destruction | Originals after 30 days, everything the day after the pilot ends, retention cap, withdrawal | `server/lifecycle.js` |
| A13 | Pilot metrics | Stage-by-stage conversion, share with a results report, PCP delivery rate, follow-up test completion rate, things the PCP didn't know, review time, cost per report, reading correction rate (real-form accuracy), translation corrections | `server/metrics.js` |
| A14 | Privacy policy and incident response | `/privacy/` built from the consent form, breach response procedure | `server/privacy.js`, `docs/INCIDENT_RESPONSE.md` |
| A15 | Real AI connection check | Request format confirmed with the official SDK (fake API); `npm run smoke:live` once there is an API key | `server/live_smoke.js` |
| A16 | Deployment | Ubuntu install script, Caddy automatic https, systemd, daily backups, operations commands | `deploy/` |
| A17 | Demo cleanup | Merged the revamped frontend and the server into one repository; aligned the demo consent wording with the real consent form | `src/`, `docs/` |
| A18 | Two independent reviews applied | Server (exiting on a bad address, discarding readings during withdrawal, reviewer translating directly when translation fails, negative values misflagged, stronger translation checks, excluding unapproved recommendations, input validation, stronger destruction, request limits) and screens (keeping the link, revisiting via center QR, note print page, PDFs on older phones, blocking release before saving, keeping the console session) | Commit `3636fd0` |

## 3. External work

| ID | Task | Owner | Status |
| --- | --- | --- | --- |
| X0 | Proceed without a legal entity | CEO | Decided (November 25) |
| X1 | Anthropic API account and data terms check, `npm run smoke:live` | Tech lead | Remaining |
| X2 | Domain, AWS server, installation, configuration values, staff accounts, center QR | Tech lead | Remaining (`docs/LAUNCH_CHECKLIST.md`) |
| X3 | Email to the checkup center confirming roles | CEO | Remaining |
| X4 | Advance check of the center's report form (a blank form or fictional example) | CEO | Remaining |
| X5 | Legal review of consent form ko.v3 and the privacy policy; approval of the final version (ko.v4) | CEO, legal counsel | Remaining |
| X6 | Advisory physician review: note template, 5 public agency recommendations, code approval | CEO | Remaining |
| X7 | Decide the text message method (manual or Twilio) | CEO, tech lead | Remaining. Manual needs no extra account |
| X8 | HIO check | CEO, tech lead | Remaining |

## 4. Pilot start conditions

| Condition | How to confirm |
| --- | --- |
| HIO check | Received an email confirming the scope allowed by the student visa |
| Production configuration | `ansimctl check` prints `ok (production)` (keys, `ANSIM_LLM_TERMS`, consent form approved with no blanks, providers named, https, contact, end date) |
| Real AI connection | `npm run smoke:live` reads and translates a fictional report end to end |
| Note scope | The advisory physician has reviewed the note template and recommendation wording. Unapproved recommendations don't appear in released notes or member pages |
| Review setup | 2 staff sign in with two-factor authentication; agreement to handle cases within 2 business days |
| Rehearsal | Run end to end from registration to note on the real server with a fictional report |

## 5. After the pilot (insurer stage)

| Task | Reason |
| --- | --- |
| Sign BAAs (LLM, cloud, text message vendor) | Insurer data is subject to HIPAA |
| KMS integration, keeping access log hashes in immutable storage, external security assessment | SOC 2 preparation |
| Consider switching to gated based on real-form reading accuracy | The current automatic release gate misses 21 of 197 plan-harming injected errors. Measure again with correction counts from review records (metrics) |
| Showing the engine's personalized guidance to members and PCPs | After clinical review, a legal entity, and a contract structure are in place |
| Port `backend-prototype/` to the current engine | Finding risk groups from insurer claims data |
