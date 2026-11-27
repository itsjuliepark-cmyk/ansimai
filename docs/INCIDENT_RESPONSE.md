# Privacy Incident Response Procedure

As of November 25, 2026 | Written by Julie (organized with Claude)

*This is not legal advice. Reporting thresholds and deadlines are based on Korea's Personal Information Protection Act and Enforcement Decree as checked in November 2026 (secondary sources), and must be compared against the original text in the legal review before the pilot starts.*

## At a glance

If member information has been leaked or a leak is suspected, first stop the damage and preserve records, then notify members without delay and file the statutory report. Pilot member information is health information (sensitive information), so even a small leak may need to be reported.

- The incident lead is Suyeon Park (privacy officer), and technical response is the tech lead
- The standard is to complete member notification and reporting within 72 hours of becoming aware

## 1. What counts as an incident

| Example | What to do right away |
| --- | --- |
| A staff token or phone (authenticator app) is lost | Suspend the account with `ansimctl staff-disable <id>` and issue a new account |
| Suspected server intrusion, unknown access | Block port 22 in the security group, stop the service, keep a disk snapshot |
| A member link or note went to someone else | Contact that member and, if needed, guide them through withdrawing consent and registering again |
| Access log hash chain broken (`audit` returns `ok: false`) | Treat it as possible log tampering, stop the service, keep a snapshot |
| Encryption keys (`ANSIM_KEYS`) exposed | Add a new key and switch `ANSIM_KEY_ID`; investigate how it was exposed |

## 2. Steps

| Order | Task | Deadline |
| --- | --- | --- |
| 1 | Stop the damage: suspend accounts, stop the service, rotate keys | Immediately |
| 2 | Preserve records: disk snapshot, `journalctl -u ansim`, Caddy access logs, console access log | Immediately |
| 3 | Determine the scope: which members (pseudonymous numbers), which items (identity, reports, notes), since when | Within 24 hours |
| 4 | Notify members: by text or phone, tell them what was leaked, when and how, what they can do to minimize harm, what the team has done, and who to contact | Within 72 hours of becoming aware |
| 5 | Report: if sensitive information was leaked, 1,000+ people are affected, or it was unlawful outside access, report to the Personal Information Protection Commission or the Korea Internet & Security Agency (KISA) | Within 72 hours |
| 6 | Prevent recurrence and document: write up the cause, actions taken, and what was notified and reported | Within 2 weeks |

- For members living in the US, their state's breach notification law may also apply, so check this in the legal review too
- The checkup center holds no customer information, so there is no separate duty to notify it, but whether to inform it depends on the scope of the role confirmation email
