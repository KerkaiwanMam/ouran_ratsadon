"""Provenance envelope — the traceability primitive every published number
must carry. This is the non-negotiable core of the whole pipeline:

  brief section 5  → "ทุกผลวิเคราะห์ต้อง traceable — กดดูที่มาของทุกคะแนน/ทุก flag ได้"
  brief section 6  → "ทุกข้อกล่าวหาเชิงตัวเลขต้องอธิบายที่มาได้"
  plan section 4.2 → a Provenance test FAILS THE BUILD if any output record is
                     missing these fields.

Every analysis result (Benford stat, outlier flag, residual, risk score, ...)
is wrapped so Track B can render a "ดูที่มา" (view source) affordance backed by
real metadata: the formula/params used, the source dataset + version, and when
it was computed.
"""

from __future__ import annotations

from dataclasses import dataclass, field, asdict
from datetime import datetime, timezone
from typing import Any


@dataclass(frozen=True)
class Provenance:
    """Traceability metadata attached to a single computed value or record.

    Attributes:
        method: Human-readable name of the technique, e.g. "Benford's Law
            (first-digit) + Chi-square" or "Z-score outlier". Shown in the UI.
        params: The exact parameters/thresholds used, e.g.
            {"threshold_z": 3, "min_sample": 5}. Lets a reviewer recompute.
        source_dataset: Which input produced this, e.g. "budget-2568.csv".
        source_version: Version/commit of that input + the pipeline code, e.g.
            "pipeline 0.1.0 @ a1b2c3d". Ties the number to reproducible code.
        computed_at: UTC ISO-8601 timestamp of when the value was computed.
        formula: Optional plain-text formula/definition for the most
            audit-sensitive numbers (e.g. residual = actual - predicted).
    """

    method: str
    params: dict[str, Any]
    source_dataset: str
    source_version: str
    computed_at: str = field(
        default_factory=lambda: datetime.now(timezone.utc).isoformat()
    )
    formula: str | None = None

    def to_dict(self) -> dict[str, Any]:
        d = asdict(self)
        if d.get("formula") is None:
            d.pop("formula")
        return d


# Fields that MUST be present on every provenance block. The build-time
# Provenance test (plan 4.2) asserts these against published JSON.
REQUIRED_PROVENANCE_FIELDS = (
    "method",
    "params",
    "source_dataset",
    "source_version",
    "computed_at",
)


def stamp(value: dict[str, Any], provenance: Provenance) -> dict[str, Any]:
    """Attach a provenance block to a result record under the reserved
    "_provenance" key. Returns a new dict (does not mutate the input)."""
    return {**value, "_provenance": provenance.to_dict()}


def has_valid_provenance(record: dict[str, Any]) -> bool:
    """True iff `record` carries a "_provenance" block with all required fields
    non-empty. Used by the build-failing provenance test and by publish.writer
    as a last-line guard before anything is written to apps/web/data/."""
    prov = record.get("_provenance")
    if not isinstance(prov, dict):
        return False
    for key in REQUIRED_PROVENANCE_FIELDS:
        if key not in prov or prov[key] in (None, "", {}):
            # params={} is legitimately empty for parameter-free methods, so
            # only reject when the KEY is absent — presence with {} is allowed.
            if key == "params" and "params" in prov:
                continue
            return False
    return True
