# Unitwise

Condo and co-op project intelligence: public records, a project review scorecard, insurance checks and a lender-style questionnaire for every building, behind a sign-in and a Stripe subscription.

"Unitwise" is a working name. See [docs/NAMING.md](docs/NAMING.md) before it goes public: the name is already in use by other property software.

## How it fits together

```mermaid
flowchart LR
  U[User browser] -->|static files| P[GitHub Pages<br/>site/]
  U -->|JSON + bearer token| W[Cloudflare Worker<br/>worker/ + api/]
  W --> D[(D1 database<br/>db/schema.sql)]
  W -->|live lookups| N[NYC Open Data<br/>PLUTO, ACRIS, DOB, HPD]
  W -->|checkout, portal| S[Stripe]
  S -->|signed webhook| W
  I[ingest/ loaders] --> D
```

GitHub Pages can only serve static files, so sign-in, the database and payments run in a small API. The API is written against web-standard APIs and the D1 interface, so the same code runs on Cloudflare Workers in production and on plain Node locally (no dependencies to install).

Until the API is deployed, the Pages site runs in **preview mode**: a 300-building sample of NYC public records, the scorecard computed in the browser, entries kept in that browser only, sign-in switched off.

## What is in the box

| Path | What it is |
|---|---|
| `site/` | The GitHub Pages front end (landing, sign-in / registration, app) |
| `api/` | Auth, buildings, scorecard, questionnaire, Stripe billing, NYC live lookups |
| `worker/` | Cloudflare Worker entry point and `wrangler.toml` |
| `db/` | SQLite / D1 schema |
| `ingest/` | Data loaders, one per source (NYC, Florida, Cook County IL, Connecticut, Maryland, Philadelphia) |
| `data/sources/` | The 50-state + DC source registry (JSON) |
| `docs/` | [Data sources](docs/DATA_SOURCES.md), [deploy steps](docs/DEPLOY.md), [naming](docs/NAMING.md), [roadmap](docs/ROADMAP.md) |
| `test/` | API tests (`npm test`) |

## Run it locally

Needs Node 22.13 or newer. Nothing to install.

```bash
npm run ingest:all     # loads ~84,000 condo and co-op buildings in 6 states from public data (a few minutes)
npm run dev            # http://localhost:8787
npm test
```

## What works today

- Registration, sign-in, sessions (PBKDF2 password hashing, hashed session tokens, login lockout)
- Search by address, building name, ZIP, state, type and size across 84,269 buildings (3.1 million units)
- Building profile with live pulls of recorded documents (ACRIS) and violations (DOB, HPD)
- Project review scorecard: reserves (10%, 15% from 2027-01-04), delinquencies, single-entity ownership, commercial space, litigation, critical repairs, co-op underlying mortgage and land lease
- Insurance checks: property, liability, fidelity, flood, D&O, lapsed dates
- Questionnaire per building, pre-filled, printable
- Free plan metering (5 building profiles a day) and Stripe Checkout / customer portal / signed webhooks
- Document reader: budget, reserve study or insurance certificate (PDF text or pasted text) fills the forms; the user confirms each figure
- Shared building data: figures a user opts to share (never their name or notes) feed the scorecard for the next user
- Public 15% reserve check page (`site/check.html`), no sign-in, shareable result link
- Lender packet: print-ready project file per building; included in paid plans or bought singly through Stripe
- Alerts on watched buildings: daily check for new violations and recorded documents (NYC), registry status changes (Florida)
- Source map for all 50 states and DC

## What is loaded

| Where | Buildings | Units | Source | Limits |
|---|---|---|---|---|
| New York City | 17,795 | 871,770 | NYC PLUTO | Complete: condos and co-ops. Live deeds and violations |
| Florida (statewide) | 28,737 | 1,635,500 | DBPR registry | Complete registry: condos and co-ops, with association, manager, status |
| Illinois: Cook County | 18,658 | 372,608 | Cook County Assessor | Condos only. Rest of Illinois not loaded |
| Maryland (statewide) | 10,967 | 139,234 | SDAT | Condo addresses with 2+ units; no complex names |
| Connecticut (statewide) | 5,633 | 62,568 | State CAMA file | Condo addresses with 2+ units; no complex names; misses complexes where each unit has its own street number |
| Pennsylvania: Philadelphia | 2,479 | 30,310 | Philadelphia OPA | Condo addresses with 2+ units. Rest of Pennsylvania not loaded |

Counts as loaded on 2026-12-30. Outside NYC and Florida, co-ops are not identified in the source data.

## What it is not

A screening aid, not a warrantability, eligibility or insurability determination. Scorecard thresholds live in `api/review-rules.js`; agency guides change, so check them against the current Fannie Mae, Freddie Mac and HUD guides.
