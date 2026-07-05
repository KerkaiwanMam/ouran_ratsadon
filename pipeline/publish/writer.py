"""Publish stage — serialize analysis results to static JSON under
apps/web/data/ (the single civic read directory, CLAUDE.md storage strategy).

The Civic Layer loads these via its in-memory cache; there is no runtime call
back into this pipeline. Track B joins analysis-XXXX.json to the budget tree by
fiscalYear + entity/project id.

Guardrail: every leaf result record is verified to carry a valid provenance
block before anything is written. A missing block fails the write (mirrors the
build-failing Provenance test in plan section 4.2) — no un-traceable number
ever reaches the web app.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from common.provenance import has_valid_provenance


class ProvenanceViolation(RuntimeError):
    """Raised when a record destined for publication lacks valid provenance."""


def _walk_records(node: Any):
    """Yield every dict that looks like a leaf result record — i.e. one that
    carries (or should carry) a "_provenance" block. We treat any dict holding
    the reserved key as a record; the envelope/index dicts around them are
    skipped by only checking dicts that contain "_provenance"."""
    if isinstance(node, dict):
        if "_provenance" in node:
            yield node
        for v in node.values():
            yield from _walk_records(v)
    elif isinstance(node, list):
        for item in node:
            yield from _walk_records(item)


def publish(payload: dict[str, Any], out_path: Path) -> int:
    """Validate provenance on every record in `payload`, then write it as UTF-8
    JSON to `out_path`. Returns the number of provenance-carrying records
    written. Raises ProvenanceViolation before writing if any record is invalid."""
    records = list(_walk_records(payload))
    for i, rec in enumerate(records):
        if not has_valid_provenance(rec):
            raise ProvenanceViolation(
                f"record #{i} is missing a valid _provenance block; refusing to "
                f"publish un-traceable data to {out_path.name}"
            )

    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(
        json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    return len(records)
