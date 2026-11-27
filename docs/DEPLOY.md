# Pilot Server Deployment and Operations

As of November 25, 2026 | Written by Julie (organized with Claude)

## At a glance

The pilot server is a single process running on Node 24. Its only external package is the official Anthropic SDK, and it handles the API, member pages, review console, reading jobs, and notification and destruction jobs together. Data is stored in an SQLite file and encrypted image files. At the scale of a 50-member pilot, one server and an encrypted disk are enough, and the same structure can later move to Postgres and object storage. The first-time installation order is in `docs/LAUNCH_CHECKLIST.md`.

- Production mode won't start without an encryption key, an LLM data terms record, a real LLM provider named in the consent form, an https address, a consent form that has passed legal review with no blanks, a contact email, and a pilot end date
- Staff sign in with a token and a 6-digit authenticator app code. In production mode, accounts without an authenticator app can't sign in
- The pilot runs without a legal entity, in the personal names of the student team. Cloud and LLM accounts are personal accounts too, with no BAA. The basis is members' consent to sensitive information processing and cross-border transfer
- Local development runs with `npm run serve:pilot` using synthetic data only

## 1. Setup (AWS)

| Component | Contents | File |
| --- | --- | --- |
| Region | One US region (matching "US [region]" in the consent form) | |
| Server | Ubuntu 24.04, one EC2 t3.small, static IP, security group 22 (admin IPs only), 80, 443 | `deploy/setup.sh` |
| https | Caddy obtains and renews certificates automatically. The app only listens on 127.0.0.1:8780 | `deploy/Caddyfile` |
| Service | systemd. The app can only write to `/var/lib/ansim`, and restarts 5 seconds after an abnormal exit | `deploy/ansim.service` |
| Disk | EBS encryption, daily Data Lifecycle Manager snapshots | |
| Backups | Copies of the database and encrypted files daily at 09:30 UTC, keeping 7 (destroyed records also disappear from backups within 7 days). Fields and files stay encrypted in the copies, and keys are not included | `deploy/ansim-backup.*` |
| Configuration | `/etc/ansim/ansim.env` (root:ansim, 640) | `deploy/ansim.env.example` |
| Commands | Runs server commands with the production configuration | `deploy/ansimctl` |
| LLM | Anthropic API (under its commercial terms, API inputs are not used for training). To use Bedrock, AWS must first be listed as a recipient in the consent form | `server/llm.js` |
| Text messages | Manual by default (sent from the console outbox via a team phone). Using Twilio requires Twilio in the consent form | `server/notify.js` |
| Monitoring | Register `/healthz` (pending readings, failed readings, notifications to send) with external monitoring. Logs via `journalctl -u ansim` | |

## 2. Environment variables

| Variable | Required | Contents |
| --- | --- | --- |
| `ANSIM_ENV` | Production | If `production`, the required items below are checked before starting |
| `ANSIM_KEYS` | Production | Comma-separated `kid:base64` list. Generate with `node server/main.js keygen k1`. Also keep it in a password manager |
| `ANSIM_KEY_ID` | Optional | Key id used to encrypt new data. When rotating keys, add the new key and change this value |
| `ANTHROPIC_API_KEY` | Production | Anthropic API key (read by the SDK) |
| `ANSIM_LLM` | Production | `anthropic` or `bedrock` (`replay` for development) |
| `ANSIM_LLM_TERMS` | Production | A record of who confirmed the API account's data terms (no training on inputs, retention period) and when. Without it, reading member data is refused |
| `ANSIM_MODEL`, `ANSIM_EFFORT` | Optional | Defaults `claude-opus-5-5`, `high` |
| `ANSIM_LLM_FALLBACK` | Optional | `off` turns off the server-side fallback model (beta). It's always off for member data regardless of this value |
| `ANSIM_PUBLIC_URL` | Production | The https address used in QR codes and text message links |
| `ANSIM_DATA_DIR` | Optional | Default `./.data`; production `/var/lib/ansim` |
| `ANSIM_CONSENT_VERSION` | Production | The finalized consent form version (e.g. `ko.v4`). In production, `status: approved`, no blanks, and named providers must all hold |
| `ANSIM_CONTACT_EMAIL` | Production | Team contact. Appears in the consent form, privacy policy, and notes |
| `ANSIM_PILOT_END` | Production | Last day of the pilot (YYYY-MM-DD). The next day, all member information is destroyed and new registrations are blocked |
| `ANSIM_ORIGINALS_DAYS` | Optional | Days until originals are destroyed. Default 30; can't exceed 30 (a promise in the consent form) |
| `ANSIM_SURVEY_DAYS` | Optional | Days from note release to the survey. Default 28 |
| `ANSIM_RETENTION_DAYS` | Optional | A cap counted from the registration date (applied in addition if set) |
| `ANSIM_NOTIFY` | Optional | `manual` (default) or `twilio` |
| `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM` or `TWILIO_MESSAGING_SERVICE_SID` | Twilio | Text message sending account |
| `ANSIM_POLICY` | Optional | Default `shadow` (review every case). `gated` requires `ANSIM_GATED_SIGNOFF` |
| `ANSIM_STAFF_SESSION_HOURS`, `ANSIM_STAFF_IDLE_MIN` | Optional | Staff sessions 12 hours, ending after 30 minutes idle |
| `ANSIM_QR_TTL_DAYS`, `ANSIM_SESSION_TTL_MIN` | Optional | Personal links 30 days, member sessions 120 minutes |
| `ANSIM_TRUST_PROXY` | Production | `1` behind Caddy, so request rate limits work on the real client address (included in the example file) |
| `ANSIM_HOST`, `ANSIM_PORT` | Optional | Production `127.0.0.1`, `8780` |

## 3. Server commands (`sudo /opt/ansim/deploy/ansimctl <command>`)

| Command | Contents |
| --- | --- |
| `check` | Checks the production configuration. Must print `ok (production)` before starting |
| `staff "Name" admin` | Adds a staff member. Shows the token and authenticator app QR (SVG) only once. Roles are admin, reviewer, coordinator, analyst |
| `staff-list`, `staff-totp <id>`, `staff-disable <id>` | Staff list, reissuing the authenticator app after a lost phone, suspending an account |
| `center-qr center1` | Shared center QR address and SVG (180 days) |
| `housekeeping` | Runs the destruction rules now (30-day originals, pilot end, retention cap) |
| `backup /var/backups/ansim` | Immediate backup |
| `audit` | Checks the access log hash chain |

## 4. Operations

| Task | Frequency | How |
| --- | --- | --- |
| Review queue | Daily | Console. Target 2 business days. Release requires comparing every item and translation with the original |
| Failed readings | Daily | "Reading failed" in the queue. Reread for transient problems; reject for problems with the report |
| Notifications to send, help requests | Daily | Console members and notifications |
| Access log integrity | Daily, automatic | The server logs the end of the hash chain once a day. Admins check it in the console's access log tab |
| Backup restore drill | Quarterly | Bring up a new server from a snapshot and check `audit` and report viewing |
| Key rotation | Once a year or after an incident | Add the new key to `ANSIM_KEYS` and change `ANSIM_KEY_ID`. Keep the old key while old data is still being read |
| Cost check | Weekly | AI cost per report in the console's pilot metrics |
| Incident response | When it happens | `docs/INCIDENT_RESPONSE.md` |

- If the server exits abnormally, reading jobs that were running go back to the queue on the next start
- Transient failures (429, 529, 5xx, dropped connections) are retried after 30 seconds, 2 minutes, and 10 minutes, and a fourth failure or a refusal moves to "Reading failed"
- Failed Twilio sends are retried three times at 10-minute intervals, then move to the outbox

## 5. Deploying code changes

```sh
cd ~/ansim && git pull                      # the server's copy of the repository
sudo sh deploy/setup.sh pilot.<domain>      # copies the app files to /opt/ansim again (configuration and data stay as is)
sudo systemctl restart ansim
```

## 6. Local development

```sh
npm install                 # one package: the official Anthropic SDK
npm run serve:pilot         # http://localhost:8780/review/ ; staff tokens, member links, and the center QR link are printed to the console
npm test                    # units, reading, server pipeline, API flow, SDK path
npm run eval                # evaluation set, error injection, server gate, evaluation set grader validation
npm run smoke:live          # with an API key, reads one fictional report with the real Claude API
```

- The development server stores data in `.data/dev` and, instead of the real model, returns the reading of `sample/c28.json` (a fictional member) and the translations in `sample/translations.json`. The survey opens right away
- If another server is using 8780, run `node server/dev.js --port 8790 --dir .data/dev2`
- Only in development mode, fictional report images such as `/dev/sample/c28_p1.jpg` are served so uploading can be tested in the browser
