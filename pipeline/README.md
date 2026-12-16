# Budget Explorer — Data Pipeline (Track A)

Pre-computes the audit-analysis layer for the Civic Layer. This is **Track A** of
the two-track architecture in `docs/budget-explorer-execution-plan.md`: a Python
batch pipeline that ingests, cleans, analyses, and **pre-computes results into
static JSON**. The web app (**Track B**) only renders that JSON — no heavy
analysis runs on the client, and there is **no runtime dependency** from the web
app back to this pipeline.

> **Guiding principle (non-negotiable): "คัดกรอง ไม่ใช่ตัดสิน" (screen, don't judge).**
> Every flag/score is a statistical screen, never a verdict of corruption, and
> every number must be **traceable** — see `common/provenance.py`.

## Why a separate pipeline

Analysis (Benford, regression, ML risk scoring, network analysis) is heavy and
runs at most once per fiscal-year data release. The Civic Layer already serves
budget data from a cache-only read path (`apps/web/data/*.json` → in-memory
cache; see `CLAUDE.md`). This pipeline plugs into that exact model: it writes
`analysis-{year}.json` into `apps/web/data/`, and Track B joins it to the budget
tree by `fiscalYear` + entity/project id. It **supplements** — does not replace —
the existing TypeScript red-flag rules in `apps/web/lib/civic-red-flags.ts`.

## The 5 stages (brief section 5)

```
[1 INGEST] → [2 RAW STORE] → [3 CLEAN + MATCH] → [4 ANALYZE] → [5 PUBLISH]
  ingest/        raw/            clean/             analyze/      publish/
```

| Stage | Module | Status |
|---|---|---|
| 1 Ingest | `ingest/govspending.py` | scaffold — gated on `DATA_GO_TH_API_KEY` (Sprint 0) |
| 2 Raw store | `raw/` (gitignored) | ready — every fetch stored verbatim before parsing |
| 3 Clean + entity matching | `clean/entity_matching.py` | primitives ready; fuzzy match = Sprint 2 |
| 4 Analyze | `analyze/statistics.py` | **F-04 starter working** (Benford + entropy + outliers) |
| 5 Publish | `publish/writer.py` | ready — validates provenance, writes to `apps/web/data/` |

`common/provenance.py` is the traceability primitive used by every stage: no
record is published without a `_provenance` block (method, params, source
dataset + version, timestamp). `publish()` refuses to write otherwise.

## Setup

```bash
cd pipeline
python -m venv .venv
# Windows: .venv\Scripts\activate   |   macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
```

## Raw sources (`raw/`)

The civic line-item CSVs are the "Thailand's Budget" dataset (kaogeek / WeVis,
extracted from Budget Bureau documents). The three files below (57–78 MB each)
are tracked in git, byte-for-byte; everything else in `raw/` is gitignored. They
live here rather than in `apps/web/data/` so they never ship with the web app.
Every built `apps/web/data/budget-XXXX.json` records the same
checksum in `metadata.build.source_sha256`.

| File | Source document | sha256 |
|---|---|---|
| `raw/budget-2567.csv` | Budget documents for FY2567 | `09979407047d6c608decbef8abb2cb1fae9d30825d055970c783e39576fdbcea` |
| `raw/budget-2568.csv` | FY2568 budget bill | `efbf4a762efec5945882d5f806d98fd96f7c8bfb748f05ebf91a8b6cf44f8bb7` |
| `raw/budget-2569.csv` | FY2569 budget bill, snapshot 2025-05-25 (incomplete: ~89% of the bill) | `f2c83f2aa192d3fa7ea343219a8ddf367c1cc6e4bf218acc510bdecce24b883c` |

To build the civic JSON, run from `apps/web`: `npm run build:civic-data` (or
`npm run build:civic-data -- 2569` for one year). It reconciles each year with
`apps/web/data/control-totals.json`. `npm test` then fails if any year drifts
from the official total. See `docs/budget-tracking-plan.md` Phase A.

Rows whose `FISCAL_YEAR` (ค.ศ.) is not the budget year are multi-year
obligations. They are excluded from every annual figure, both here (Benford)
and in the civic build.

## Run the working starter (no API key needed)

Runs the F-04 Benford + entropy analysis per ministry over the current-year rows
of `raw/budget-2568.csv` and writes `apps/web/data/analysis-2568.json`:

```bash
python run.py benford --year 2568
python run.py benford --year 2568 --dry-run   # preview without writing
```

## Ingest (blocked on Sprint 0)

`ingest/govspending.py` calls the Thailand Government Spending API
(`https://opend.data.go.th/govspending/`). It needs a free key:

1. Register at **data.go.th** → verify email / Digital-ID → receive a User Token.
2. `export DATA_GO_TH_API_KEY=<token>` (sent in the `api-key` HTTP header).
3. Verify each endpoint (`cgdcontract`, `egpwinner`, `bb_transaction_type`,
   `dla_*`, …) with Postman first — field names may differ from the docs.

Until the key is set, `fetch()` raises a clear, actionable error instead of
returning fake data.

## Layout

```
pipeline/
├── config.py               # paths, API base/key, provenance version + git hash
├── run.py                  # CLI orchestrator
├── common/provenance.py    # traceability envelope (the non-negotiable core)
├── ingest/govspending.py   # stage 1 — data.go.th client (needs API key)
├── clean/entity_matching.py# stage 3 — amount/name cleaning + matching primitives
├── analyze/statistics.py   # stage 4 — Benford, entropy, Z-score/IQR
├── publish/writer.py       # stage 5 — provenance-checked JSON → apps/web/data/
└── raw/                    # stage 2 — raw API responses (gitignored)
```
