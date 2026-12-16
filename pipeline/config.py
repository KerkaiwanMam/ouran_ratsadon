"""Central configuration + path resolution for the Budget Explorer data pipeline
(Track A). See docs/budget-explorer-execution-plan.md section 0.2 for the
architecture decision: this pipeline pre-computes analysis results into static
JSON under apps/web/data/, which the Civic Layer serves via its in-memory cache
(cache-only read path — no runtime dependency on this pipeline or Postgres).

Everything here is deliberately env-driven and side-effect-free so individual
stages can be unit-tested in isolation.
"""

from __future__ import annotations

import os
import subprocess
from pathlib import Path

# ── Paths ─────────────────────────────────────────────────────────────────────
# pipeline/ lives at the repo root (sibling of apps/), so the repo root is one
# level up from this file's directory.
PIPELINE_DIR = Path(__file__).resolve().parent
REPO_ROOT = PIPELINE_DIR.parent

# Raw API responses are stored verbatim here (brief section 5: "เก็บ raw API
# response ดิบไว้เสมอ"). Regenerable + large → gitignored (see pipeline/.gitignore).
RAW_DIR = PIPELINE_DIR / "raw"

# The single civic read directory (CLAUDE.md storage strategy). Published
# analysis JSON lands here alongside budget-XXXX.json / fiscal-summary.json.
# Files are named analysis-XXXX.json to stay clearly separate from the budget
# tree they annotate — Track B joins them by fiscalYear + entity/project id.
WEB_DATA_DIR = REPO_ROOT / "apps" / "web" / "data"

# Per-year source CSVs (kaogeek/WeVis "Thailand's Budget" line items). Moved out
# of apps/web/data on 2026-12-14 so they never ship with the web app;
# tracked in git, provenance + sha256 in pipeline/README.md.
def budget_csv(fiscal_year_be: str) -> Path:
    """Path to the budget line-item CSV for a Buddhist-era fiscal year."""
    return RAW_DIR / f"budget-{fiscal_year_be}.csv"


def analysis_output(fiscal_year_be: str) -> Path:
    """Path where the published analysis JSON for a fiscal year is written."""
    return WEB_DATA_DIR / f"analysis-{fiscal_year_be}.json"


# ── External data sources ─────────────────────────────────────────────────────
# Thailand Government Spending ("ภาษีไปไหน") — brief section 4. Free API key
# from data.go.th, sent in the api-key HTTP header. Never hard-code the key;
# read it from the environment so it never lands in git.
#
# CONFIRMED 2026-07-04 by live probe (see docs/budget-explorer-execution-plan.md
# section 0.4): the brief's documented base (opend.data.go.th/govspending/) is
# dead — data.go.th's CKAN Data API actually lives at data.go.th/api/3/action/,
# reached via GET with the key in the "api-key" header, e.g.:
#   GET https://data.go.th/api/3/action/datastore_search?resource_id=...&limit=...
# (the doc's `opend.data.go.th/get-ckan/...` path 301-redirects here).
GOVSPENDING_BASE_URL = os.environ.get(
    "GOVSPENDING_BASE_URL", "https://data.go.th/api/3/action/"
)
GOVSPENDING_API_KEY = os.environ.get("DATA_GO_TH_API_KEY")  # None until provisioned

# Known CKAN resource_ids, confirmed live via datastore_search on 2026-07-04.
# CKAN identifies data by resource_id (a dataset's package_id groups several
# resource_ids, often one per fiscal year) rather than by the endpoint "names"
# (cgdcontract, egpwinner, ...) the brief used loosely — those are package
# *names*, and each has its own per-year resource_id list below.
KNOWN_RESOURCES = {
    # package "egpwinner" — procurement winners. CONFIRMED LIVE, ~500k rows,
    # but "เลขประจำตัวนิติบุคคล" (winner TIN) is masked ("xxxx") in the API
    # response — brief's F-10 network-analysis plan (linking winners by TIN)
    # needs a fallback key (e.g. winner name) or a different, unmasked source.
    "egpwinner": {
        "1": "bf6017ec-b731-43e1-b5b8-abc2e91d1f95",
        "2": "07654f45-d1cc-4470-84b4-f421fc737990",
        "3": "9c8c4c1f-4365-4ebc-9ddc-2a02e05f95a2",
        "4": "2eba095b-f6f2-4807-8c45-e60b360a9f23",
        "5": "08eb695c-5d5a-420e-b088-6db1b26653da",
    },
    # package "summary_cgdcontract" — CONFIRMED LIVE, one resource per fiscal
    # year (2558-2568). IMPORTANT: this is AGENCY-LEVEL summary (project count
    # + total budget per unit) — it does NOT have per-contract price_build /
    # sum_price_agree / winner fields the brief's F-05/F-06 need. A per-contract
    # detail dataset has not been located yet; more discovery needed before F-05.
    "summary_cgdcontract": {
        "2558": "f2ef4e39-bfc1-4b19-8653-e18da7931fa7",
        "2559": "6d725a50-84bc-4f50-9281-4dc82bce34a3",
        "2560": "d5f0e49e-8b52-458a-a9ad-1e9477a9a0d9",
        "2561": "3cf182b1-568b-42d4-bbca-8112f8824e9b",
        "2562": "6301419c-2a46-4b5e-9176-dc5ae35d1da2",
        "2563": "f97a4295-a6e4-4a07-9b3a-5d1275d62233",
        "2564": "2c1026dd-e676-4e69-a8be-7137f8ae6078",
        "2565": "c2892fd4-70ce-4c74-a01a-0e4c9333a1c8",
        "2566": "888230fc-eb66-4eb3-9fcd-7a915e1462b5",
        "2567": "fb90d773-51e9-431a-ac30-18a100f9cdd9",
        "2568": "ef2c6a07-afdf-4b3a-b8d3-223a2bc2ad83",
    },
}


# ── Provenance / versioning ───────────────────────────────────────────────────
# Every published record carries provenance (traceability is a hard requirement,
# not optional — brief section 5 + plan section 4.2). The pipeline version is
# bumped when analysis logic changes so stale outputs are detectable.
PIPELINE_VERSION = "0.1.0"


def git_commit_hash() -> str:
    """Short commit hash of the repo at pipeline-run time, embedded in provenance
    so any published number can be traced back to the exact code that made it.
    Returns 'unknown' outside a git checkout (e.g. a released tarball)."""
    try:
        return (
            subprocess.check_output(
                ["git", "rev-parse", "--short", "HEAD"],
                cwd=REPO_ROOT,
                stderr=subprocess.DEVNULL,
            )
            .decode()
            .strip()
        )
    except (subprocess.CalledProcessError, FileNotFoundError):
        return "unknown"
