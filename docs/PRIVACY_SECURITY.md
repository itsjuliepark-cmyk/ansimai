# Cross-Border Transfer and Security Design

As of November 25, 2026 | Written by Julie (organized with Claude)

*This document is not legal advice. The consent text, privacy policy, and retention periods must be finalized after review by a Korean privacy lawyer. Statutory provisions are based on secondary sources checked in November 2026 and need to be compared against the original text.*

## At a glance

Checkup center customers' reports mean sending Korean customers' health information (sensitive information) to US servers and a US LLM provider. So, separately from consent to collection and use under Korea's Personal Information Protection Act, we obtain consent to process sensitive information and consent to cross-border transfer, and the server is designed to protect storage and access at the level of the HIPAA Security Rule.

- The pilot is processed without a legal entity, in the personal names of the members of the "Ansim Pilot Team" (decided November 25, 2026). There is no BAA with the LLM provider, and the basis for member data is separate consent for sensitive information and cross-border transfer. HIPAA doesn't apply directly to this structure and is used only as a reference standard for the security level
- Upload and reading are blocked on the server until all 3 consents (collection and use, sensitive information, cross-border transfer) are recorded
- Member data goes only to LLM providers named as recipients in the consent text that member agreed to
- The cross-border transfer consent text contains the 5 disclosure items of Article 28-8(2) as is. Drafts that haven't had legal review can't be used in production mode
- Identity (name, contact details) and health data are separated and encrypted individually, and every time staff view health data or identity, it's recorded in a hash-chained access log
- Staff sign in with a token and an authenticator app code (two-factor authentication); sessions last 12 hours and end after 30 minutes idle. Originals are destroyed automatically 30 days after the note is released, and everything else the day after the pilot ends. The privacy policy page (`/privacy/`) is generated automatically from the consent form
- Remaining gaps are legal review, key management service integration, keeping access log hashes in immutable storage, and an external security assessment (section 6)

## 1. Data flow

| Step | From where to where | What | Protection |
| --- | --- | --- | --- |
| Registration | From the member's phone, opened via the center QR, to the Ansim server (phone registration through the coordinator screen) | Name, English name (optional), phone number, expected results date | TLS, identity field encryption, number kept separately only as a keyed hash for lookup |
| Consent | From the member's phone to the Ansim server | Consent items, text hash, time | No data stored before consent (center QR) |
| Upload | From the member's phone to the Ansim server (US) | Report image strips, PDF text | TLS, file encryption, image format checks, size limits |
| Reading | From the Ansim server to the LLM provider (US) | Report images | Only providers named in the consent text, an API account that doesn't train on inputs (`ANSIM_LLM_TERMS`), per-request data class (`phi`) |
| Review | From the Ansim server to the reviewer screen (2 team members compare with the original) | Images, reading values, draft note (no identity) | Role-based authentication, access log, no caching |
| Translation | From the Ansim server to the LLM provider (US) | Korean sentences going into the note (no images) | Same conditions as reading |
| Release | From the Ansim server to the member | Report summary (Korean), English note the member shows their PCP (the member's name is added only when the member opens it) | Member session |
| Text messages | From the Ansim server to a team phone or Twilio (US) | Phone number, a notice with no health information and a personal link | Manual sending is the default. Twilio only if named in the consent form |
| Survey | From the member's phone to the Ansim server | Answers to fixed choices, comments (optional) | Comments encrypted. Metrics use only choice counts |
| Metrics | From the Ansim server to analysis screens and insurer materials | Pseudonymous numbers and timestamps per stage | No health information |

## 2. Personal information processed and legal basis

| Item | Category | Basis (consent text `server/consent/ko.v3.json`) | Where stored | Retention |
| --- | --- | --- | --- | --- |
| Name, English name (optional), mobile number | General | `collect` (required) | `members.identity` encrypted, keyed hash of the number (`members.phone_hash`, for resending links) | The day after the pilot ends (`ANSIM_PILOT_END`) or on withdrawal |
| Birth year, sex, expected results date | General | `collect` (required) | `members.profile` encrypted | Same |
| Report images, PDF text | Sensitive (health) | `sensitive` (required, separate) | Encrypted files, `uploads.textlayer` encrypted | Destroyed automatically 30 days after the note is released (or rejected) (`store.purgeOriginals`) |
| Reading results, translations, notes, report summary | Sensitive (health) | `sensitive` | `reports.data` encrypted | The day after the pilot ends or on withdrawal |
| Survey answers and comments | Optional consent | `followup` (optional) | `surveys.answers` encrypted | Same |
| Transfer of all of the above to the US | Cross-border transfer | `overseas` (required, separate) | US [region] server, Anthropic | Same. Anthropic's retention period: [to be filled in after checking the terms] |
| Reading error counts | Service quality checks | Purpose of use under `collect` | Only aggregate figures that can't identify individuals | Used for tallying pilot results |
| Consent and withdrawal records | Evidence | Legal obligation | `consents` | Statutory period |
| Access log | Safeguards | Legal obligation | `audit` (hash chain) | 2+ years (section 4 below) |

- [Brackets] are values to fill in once contact details, the cloud provider and region, the pilot end date, and Anthropic's retention period are decided
- The optional items in the earlier `ko.v1` draft, sharing with the PCP (`pcp_share`), contact (`contact`), and use for the evaluation set (`evalset`), were removed in `ko.v2`. The note is given to the member, and real reports are not kept as an evaluation set
- `ko.v3` is a draft that lists only the items the screens actually ask for as collected items (removing birth month, year of immigration, and insurance type) and adds notification texts and Twilio. If texts are sent by hand, build the final version without Twilio with `tools/consent_fill.js --no-twilio`
- Production mode won't start if even one `[bracket]` remains in the consent form
- For members who come in through the shared center QR, nothing is stored on the server until they give all required consents

## 3. Cross-border transfer (Personal Information Protection Act Article 28-8)

### Legal basis

| Provision | Contents | How it applies |
| --- | --- | --- |
| Paragraph 1, Item 1 | Separate consent from the data subject to cross-border transfer | Adopted. The `overseas` item in the consent text |
| Paragraph 1, Item 3 | Outsourced processing or storage necessary to perform a contract, with the Paragraph 2 matters disclosed in the privacy policy or notified | Confirm through legal review whether it can be used in parallel. Even with consent, it is disclosed in the privacy policy |
| Paragraph 3 | Notify again and obtain consent if disclosed matters change | The text version (`ko.v2`) and hash are kept in the consent record. If it changes, consent is obtained again on the new version |
| Paragraph 4 | Protective measures must be carried out even when transferring abroad | Security measures in section 4 |

### Paragraph 2 disclosure items and the consent text

| Paragraph 2 | Disclosure item | Row in the consent text |
| --- | --- | --- |
| Item 1 | Personal information items transferred | "Items transferred" |
| Item 2 | Country, timing, and method of transfer | "Country, timing, and method of transfer" |
| Item 3 | Name of the recipient (corporate name, contact details) | "Recipients" (Ansim Pilot Team in personal names, Anthropic, cloud provider). The server sends member data only to providers listed in the text's `recipients` and also named in this row's wording |
| Item 4 | Recipient's purpose of use and retention period | "Purpose of use and retention period" |
| Item 5 | How to refuse the transfer, the procedure, and the effect of refusal | "How to refuse and its effect" |

- Health information is sensitive information, so consent to process sensitive information is obtained separately from consent to collection and use (Article 23)
- The LLM provider and cloud provider are outsourced processors, so the processors and the outsourced tasks are disclosed in the privacy policy
- If it's agreed that the checkup center will hand over data directly, separate consent to the center's provision to a third party is needed. The current design has members upload directly

## 4. Security measures

### HIPAA Security Rule technical safeguards (45 CFR 164.312)

| Standard | Designation | Implementation | Code |
| --- | --- | --- | --- |
| (a)(2)(i) Unique user identification | Required | Per-staff accounts and tokens, pseudonymous numbers per member | `store.addStaff`, `members.id` |
| (a)(2)(ii) Emergency access | Required | Access through the admin role and server commands (`main.js`). Procedure needs documenting | `server/main.js` |
| (a)(2)(iii) Automatic logoff | Addressable, applied | Member sessions 2 hours, personal links 30 days. Staff sessions 12 hours, ending after 30 minutes idle and discarded immediately on logout | `store.staffBySession`, `config.staff` |
| (a)(2)(iv) Encryption | Addressable, applied | Identity, health data, images, and review edits encrypted per field and file with AES-256-GCM | `server/crypto.js`, `server/store.js` |
| (b) Audit controls | Standard | Staff access to health data, images, identity, notes, codes, and metrics recorded in a hash chain, with tamper checks | `store.audit`, `store.verifyAudit` |
| (c)(2) Integrity verification | Addressable, applied | Ciphertext authentication tags and record binding (AAD), image SHA-256 comparison | `crypto.seal`, `store.pageBytes` |
| (d) Person authentication | Standard | Staff tokens (only hashes stored) and authenticator app codes (RFC 6238 TOTP, the same code can't be reused, 15-minute lockout after 5 failures). Production mode blocks sign-in for accounts without an authenticator app. Members use signed tokens | `server/totp.js`, `store.staffLogin` |
| (e) Transmission security | Standard | TLS handled by Caddy (automatic certificate renewal), HSTS header, tokens sent only in headers, member link tokens after the # in the address so they never appear in server logs | `server/app.js`, `deploy/Caddyfile` |

### Standards for securing personal information (government notice)

| Measure | Implementation | Notes |
| --- | --- | --- |
| Access rights management | 4 roles (admin, reviewer, coordinator, analyst), per-role API restrictions, an account suspension command | Records of granting, changing, and revoking rights kept at least 3 years (Article 5; check the original) |
| Access control | Two-factor authentication, failure limits and lockout, rate limits on member APIs and link requests, 20 center QR registrations per hour, 3 open uploads and 80MB per member, member tokens checked before reading the body, server accepts only local addresses with Caddy in front | 2 staff |
| Encryption | Encryption at rest (table above), TLS in transit, disk encryption (EBS) | Keys kept in a config file (640) and a password manager. KMS integration at the insurer stage |
| Keeping and checking access records | Hash-chained access log, integrity check in the admin screen | Systems processing sensitive information keep records for 2+ years; the check interval is set in the internal management plan (Article 8; check the original) |
| Malware, physical protection | Cloud provider's area of responsibility | See the deployment doc |

### What we keep to during development

- Real member data never goes into the repository, commits, tests, prompt examples, or logs. `.data/` is blocked by `.gitignore`
- Server logs and error responses keep only error codes. Error messages that could contain report text are never logged
- Metric events and access logs keep only pseudonymous numbers, timestamps, and actions. IPs are kept only as keyed hashes

## 5. Retention and destruction

| Target | When destroyed | How |
| --- | --- | --- |
| Original reports (images, PDF text) | 30 days after the note is released, rejected, or the reading fails. Uploads never submitted after 2 days | `store.purgeOriginals`, checked every minute (`server/lifecycle.js`) |
| Reading results, notes, identity, surveys, scheduled texts | Immediately on consent withdrawal, the day after the pilot ends, or at the retention cap (if set) | `store.eraseMember`: deletes files, deletes encrypted fields, deletes the number hash, cancels pending jobs and texts |
| Consent and withdrawal records | When the statutory period ends | Kept as evidence even after withdrawal |
| Metric events | After pilot analysis ends | Only pseudonymous numbers, so hard to re-identify once identity is deleted. Scope of retention to be finalized through legal review |
| Backups | 7-day rotation | Backups are encrypted with the same keys. Destroyed records disappear from the last backup within 7 days, and keys are destroyed 7 days after the pilot ends |

- All destruction is recorded in the access log (`originals.erase`, `member.erase`), and metrics keep only pseudonymous number events
- The database has `secure_delete` on to overwrite deleted cells with zeros, and the WAL file is also cleared after destruction
- Reading results that finish while a withdrawal is in progress are discarded rather than saved (`report.read_discarded`)

## 6. Remaining gaps and order

| Order | Task | Reason | Status |
| --- | --- | --- | --- |
| 1 | Legal review of the consent form and privacy policy; fill in the blanks | Production mode won't start with a draft or a consent form with blanks | CEO, legal counsel |
| 2 | Integrate so keys come from a KMS | To avoid keeping production keys directly in a config file | Insurer stage |
| 3 | Keep the last access log hash in immutable storage (e.g. S3 Object Lock) | Currently written to the server log once a day. To catch even someone rewriting the whole chain with DB admin rights | Insurer stage |
| 4 | External security assessment (penetration test) | Ties into SOC 2 preparation for insurer contracts | Insurer stage |
| 5 | (Resolved) Staff two-factor authentication and session expiry | `server/totp.js`, session table | November 25 |
| 6 | (Resolved) 30-day destruction of originals, destruction at pilot end | `server/lifecycle.js` | November 25 |
| 7 | (Resolved) Privacy policy page, breach response procedure | `/privacy/`, `docs/INCIDENT_RESPONSE.md` | November 25 |
| 8 | (Resolved) Server-side fallback model (beta) off for member data; `ANSIM_LLM_TERMS` and naming providers in the consent form instead of a BAA | `server/llm.js` | November 25 |
