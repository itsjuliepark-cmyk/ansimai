# Pilot Launch Checklist

As of November 25, 2026 | Written by Julie (organized with Claude)

*Code work is done. Below are only the tasks that code can't do for you because they need your own accounts, payment, or server access. Just go through them in order.*

## At a glance

- Member pages, reading and translation, review against the original, note release, text notifications, survey, metrics, 30-day destruction of originals, staff two-factor authentication, and deployment scripts are all in the repository (`npm run check` passes in full)
- After cloning the repository for the first time, run `npm install` and then `npm run check` to verify
- The tech lead's tasks are 3 accounts (Anthropic API, AWS, domain), server installation, entering configuration values, confirming the real connection, issuing staff accounts, and making the center QR code
- The consent form can only be finalized and operations started once the CEO's tasks (legal review, checkup center email, advisory physician review, HIO) are done

## 1. Tech lead tasks

| Order | Task | How | Done when |
| --- | --- | --- | --- |
| 1 | Anthropic API account | At console.anthropic.com, create an account in your own name with a payment method and issue an API key. Check the commercial terms clause that API inputs are not used for training, and the input retention period | Key issued, and what you confirmed written in one sentence (`ANSIM_LLM_TERMS` in step 6, Anthropic retention period in the consent form) |
| 2 | Confirm the real AI connection | On a laptop, `ANTHROPIC_API_KEY=<key> npm run smoke:live`. It sends only one fictional report, so no member consent is needed. Costs under $1 | Time, tokens, and cost are printed, followed by "every value the same" or a list of differences |
| 3 | Domain | Buy a domain (e.g. Cloudflare, Namecheap) and pick an address such as `pilot.<domain>` | Address finalized |
| 4 | AWS server | One Ubuntu 24.04 EC2 t3.small in a US region (us-east-1 recommended). Turn on disk encryption, static IP, security group 22 (your IP only), 80, 443. Daily disk snapshots with Data Lifecycle Manager | SSH works, and the domain's A record points to the server IP |
| 5 | Server installation | On the server, `git clone <repository URL> ansim && cd ansim && sudo sh deploy/setup.sh pilot.<domain>` | Completion message for Node 24, Caddy (automatic https), the service, and the backup timer |
| 6 | Enter configuration values | Create a key with `node server/main.js keygen k1`, also store it in a password manager, and fill in the key, API key, `ANSIM_LLM_TERMS`, contact email, pilot end date, and consent form version in `/etc/ansim/ansim.env` (see the notes in `deploy/ansim.env.example`) | File saved. If the key is lost, the data can't be read |
| 7 | Finalize the consent form | Once the CEO's legal review is done, build the final version with the blanks filled using `node tools/consent_fill.js --from ko.v3 --to ko.v4 ... --approve "reviewer, date"`, commit it, and apply it on the server. If texts are sent by hand, add `--no-twilio` | No `[brackets]` remain, and `status: approved` |
| 8 | Configuration check and start | When `sudo /opt/ansim/deploy/ansimctl check` prints `ok (production)`, run `sudo systemctl start ansim` | `https://pilot.<domain>/healthz` returns `ok: true` |
| 9 | Staff accounts | For each person, `sudo /opt/ansim/deploy/ansimctl staff "Name" admin`. Scan the printed SVG with an authenticator app (Google Authenticator, etc.), deliver the token to the person securely, then delete the SVG. Since two people handle both review and member management, admin is recommended | Both people sign in to `/review/` with a token and 6-digit code |
| 10 | Center QR | `sudo /opt/ansim/deploy/ansimctl center-qr center1` or the console's members and notifications tab. Put the SVG on the flyer (valid 180 days) | Scanning the QR with a phone opens the first screen |
| 11 | Rehearsal | Register via QR on your own phone, upload `sample/c28_p1.jpg` and `c28_p2.jpg` (a fictional report), compare and confirm the translation in the console and release, check the summary and note on the phone, then clean up by withdrawing consent | The whole process finishes without getting stuck |
| 12 | Automatic text sending (optional) | To send automatically, register a Twilio account, a US sending number, and A2P 10DLC (sole proprietor type), then set `ANSIM_NOTIFY=twilio` and the Twilio values. Twilio must be in the consent form. Otherwise, send from the console outbox via a team phone | Configuration check passes |

## 2. Daily tasks during operation

| Task | Where | Standard |
| --- | --- | --- |
| Work the review queue | Console review queue | Within 2 business days. The release button only opens after every item and translation has been compared with the original |
| Notifications to send | Console members and notifications | With manual sending, check at least once a day |
| Help requests | "Needs contact" under members and notifications | Call or text within one business day |
| Server status | `https://pilot.<domain>/healthz` | Check the `failed` (failed readings) and `outbox` (notifications to send) numbers. Registering with external monitoring (e.g. UptimeRobot free) is recommended |
| Backups | Automatic (daily at 09:30 UTC, keeping 7) | Every quarter, bring up a new server from a snapshot and confirm it opens |

## 3. CEO's share (in parallel)

| Task | Contents |
| --- | --- |
| Email to the checkup center confirming roles | One email, no contract. The center only displays the QR flyer; no customer information or money changes hands; responsibility lies with the Ansim team; scope of name and logo use; pilot period |
| Legal review of the consent form and privacy policy | `server/consent/ko.v3.json` and the server's `/privacy/` page. Separate consent for sensitive information and cross-border transfer; whether a student team as the consent recipient is lawful |
| Advisory physician review (1 US-licensed physician) | Note template, wording of the 5 public agency recommendations (`server/guidance/public.v1.json`; set `status` to `approved` when approved), approval of codes used in notes (console code approval tab) |
| HIO check | Explain the scope allowed by the student visa and get confirmation by email |
| Flyer | Wording for the center QR flyer, including "a free pilot by a Harvard student team, not a service of the checkup center" |
