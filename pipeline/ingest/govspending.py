"""Ingest stage — data.go.th CKAN Data API client for Thailand Government
Spending datasets (brief section 4).

CONFIRMED WORKING 2026-07-04 (see docs/budget-explorer-execution-plan.md
section 0.4 for the full discovery trail):

  base:     https://data.go.th/api/3/action/
  auth:     GET request, key in the "api-key" HTTP header
  action:   datastore_search?resource_id=<id>&limit=&offset=

The brief's documented base (opend.data.go.th/govspending/) and bare endpoint
names (cgdcontract, egpwinner) do not exist as paths — CKAN identifies data by
package name (dataset) -> resource_id (often one per fiscal year), not by a
single stable endpoint URL. Known resource_ids are in config.KNOWN_RESOURCES;
package_search()/package_show() below let you discover more.

Two data-quality caveats already confirmed, both relevant before building on
top of this data:
  - egpwinner: "เลขประจำตัวนิติบุคคล" (winner TIN) arrives masked ("xxxx") —
    breaks the brief's F-10 plan to link winners by TIN; needs a fallback key.
  - summary_cgdcontract: is an AGENCY-level rollup (project count + total
    budget), not the per-contract detail (price_build / sum_price_agree /
    winner) that F-05/F-06 need. The per-contract dataset has not been located
    yet — do not build F-05/F-06 on this resource without re-confirming shape.

Every fetch is stored verbatim to pipeline/raw/ (brief section 5: keep raw
responses; pull incrementally to respect rate limits) BEFORE any parsing, so
transform logic can always be re-run against the original bytes.
"""

from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path

from config import GOVSPENDING_API_KEY, GOVSPENDING_BASE_URL, RAW_DIR


class ApiKeyMissingError(RuntimeError):
    """Raised when an ingest call is attempted without DATA_GO_TH_API_KEY set."""


def _raw_path(action: str, params: dict) -> Path:
    """Deterministic raw-store path for an action + query, timestamped so
    incremental pulls are appended rather than overwritten."""
    stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    param_slug = "_".join(f"{k}-{v}" for k, v in sorted(params.items())) or "all"
    return RAW_DIR / action / f"{action}__{param_slug}__{stamp}.json"


def _call(action: str, params: dict) -> dict:
    """Low-level CKAN action call: GET {base}/{action}?params, with the api-key
    header, storing the raw response before returning the parsed JSON."""
    if not GOVSPENDING_API_KEY:
        raise ApiKeyMissingError(
            "DATA_GO_TH_API_KEY is not set. Register at data.go.th, subscribe "
            "your key to the target dataset via the register_api flow (a bare "
            "key is not enough), then export DATA_GO_TH_API_KEY=<token>. See "
            "docs/budget-explorer-execution-plan.md section 0.4."
        )

    import httpx  # imported lazily so the rest of the pipeline runs without it

    url = GOVSPENDING_BASE_URL.rstrip("/") + "/" + action
    resp = httpx.get(url, params=params, headers={"api-key": GOVSPENDING_API_KEY}, timeout=60)
    resp.raise_for_status()
    data = resp.json()

    out = _raw_path(action, params)
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")

    return data


def datastore_search(resource_id: str, limit: int = 100, offset: int = 0, **extra) -> dict:
    """Fetch a page of records from a CKAN datastore resource. Returns the raw
    CKAN envelope ({"success", "result": {"records": [...], "total": N, ...}})
    — callers decide how to page/accumulate."""
    return _call(
        "datastore_search",
        {"resource_id": resource_id, "limit": limit, "offset": offset, **extra},
    )


def package_show(package_name: str) -> dict:
    """Fetch dataset metadata (title, resources[] with their resource_ids) for
    a package name, e.g. "egpwinner" or "summary_cgdcontract". Use this to
    discover/refresh resource_ids — CKAN datasets are usually one resource per
    fiscal year, so ids change as new years are published."""
    return _call("package_show", {"id": package_name})


def package_search(query: str, rows: int = 10) -> dict:
    """Search the CKAN catalog by keyword. Useful for locating new datasets
    (e.g. the still-unlocated per-contract detail dataset for F-05/F-06)."""
    return _call("package_search", {"q": query, "rows": rows})
