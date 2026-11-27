# Ansim AI

An AI health coordinator for first-generation immigrants that recommends personalized tests based on birth-country risk and home-country checkup results, and follows through to booking and managing visit results.

*All members, hospitals, doctors, and results in the demo are fictional. Clinical rules have not yet been reviewed by clinicians.*

## Quick start

```sh
npm run build      # generate index.html
npm run serve      # http://localhost:8765/index.html
npm install        # one package: the official Anthropic SDK (needed for the pilot server and tests)
npm run check      # full build, tests, and evaluation
```

- Requires Node 24 or later (`node:sqlite`) and Python 3
- The automated screen check tools require Python Playwright: `pip install playwright && playwright install chromium`

## Docs

- `CLAUDE.md`: working guidelines for Claude Code
- `docs/HANDOFF.md`: business context, demo vs. production, action items
- `docs/ARCHITECTURE.md`: code structure
- `docs/PILOT_READER.md`: pilot reading engine design (server pipeline, code dictionary, release decisions, LLM data terms)
- `docs/LAUNCH_CHECKLIST.md`: what the tech lead does before the pilot starts (accounts, server, configuration, checks)
- `docs/PILOT_ROADMAP.md`: production work list and status
- `docs/PRIVACY_SECURITY.md`, `docs/EVALSET_GUIDE.md`, `docs/DEPLOY.md`, `docs/INCIDENT_RESPONSE.md`: cross-border transfer and security, evaluation set, deployment, incident response

Pilot server development mode: after `npm run serve:pilot`, open `http://localhost:8780/review/` (review console) and `/upload/` (member pages). Uses synthetic data only
