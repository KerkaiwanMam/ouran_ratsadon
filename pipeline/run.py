"""Pipeline orchestrator (CLI). Runs the analysis stages for one fiscal year and
publishes a provenance-wrapped analysis-{year}.json into apps/web/data/.

Usage:
    python run.py benford --year 2568
    python run.py benford --year 2568 --dry-run   # print, don't write

This wires together the currently-implemented stages (ingest of e-GP is gated on
the API key — Sprint 0). The Benford/entropy job below is a working reference
implementation proving the Track A → apps/web/data → Track B contract end to end
on data we already have, without needing the API key.
"""

from __future__ import annotations

import argparse
import sys

import pandas as pd

import config
from analyze.statistics import benford_first_digit, normalized_entropy
from common.provenance import Provenance, stamp
from publish.writer import publish


def _source_version() -> str:
    return f"pipeline {config.PIPELINE_VERSION} @ {config.git_commit_hash()}"


def run_benford(year: str, dry_run: bool) -> int:
    """F-04 starter: per-ministry first-digit Benford test + budget-concentration
    entropy over the parsed budget CSV. Emits one record per ministry, each
    stamped with provenance."""
    csv_path = config.budget_csv(year)
    if not csv_path.exists():
        print(f"error: source CSV not found: {csv_path}", file=sys.stderr)
        return 1

    # Only the columns we need — these CSVs are tens of MB.
    df = pd.read_csv(
        csv_path,
        usecols=["MINISTRY", "AMOUNT", "FISCAL_YEAR"],
        dtype={"MINISTRY": "string"},
        thousands=",",  # AMOUNT is comma-grouped in the source
    )
    df = df.dropna(subset=["MINISTRY", "AMOUNT"])
    # Only the target year's own rows. The source lists multi-year obligation
    # rows (other FISCAL_YEAR values, in ค.ศ.) alongside — including them
    # analysed amounts that are not part of this year's budget
    # (docs/budget-tracking-plan.md A1).
    fy = pd.to_numeric(df["FISCAL_YEAR"], errors="coerce")
    df = df[(fy + 543 == int(year)) | (fy == int(year))]
    df["AMOUNT"] = pd.to_numeric(df["AMOUNT"], errors="coerce")
    df = df[df["AMOUNT"] > 0]

    src = _source_version()
    ministries = []
    for ministry, group in df.groupby("MINISTRY", observed=True):
        amounts = group["AMOUNT"].tolist()
        benford = benford_first_digit(amounts)
        entropy = normalized_entropy(amounts)

        record = {
            "ministry": str(ministry),
            "line_item_count": len(amounts),
            "benford": benford.to_dict() if benford else None,
            "concentration": {
                "normalized_entropy": round(entropy, 4) if entropy is not None else None,
            },
        }
        ministries.append(
            stamp(
                record,
                Provenance(
                    method="Benford's Law (first-digit) + Chi-square; Shannon entropy",
                    params={"min_sample": 30, "entropy_base": 2, "rows": "FISCAL_YEAR == target year only"},
                    source_dataset=csv_path.name,
                    source_version=src,
                    formula="P(d)=log10(1+1/d), d=1..9; MAD=mean|observed-expected|",
                ),
            )
        )

    payload = {
        "fiscalYear": year,
        "analysis": "benford_entropy",
        "ministries": ministries,
    }

    if dry_run:
        import json

        print(json.dumps(payload, ensure_ascii=False, indent=2)[:2000])
        print(f"\n… ({len(ministries)} ministries, dry-run — nothing written)")
        return 0

    out = config.analysis_output(year)
    n = publish(payload, out)
    print(f"wrote {out} — {len(ministries)} ministries, {n} provenance records")
    return 0


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Budget Explorer analysis pipeline")
    sub = parser.add_subparsers(dest="command", required=True)

    p_benford = sub.add_parser("benford", help="F-04 Benford + entropy per ministry")
    p_benford.add_argument("--year", required=True, help="Buddhist-era fiscal year, e.g. 2568")
    p_benford.add_argument("--dry-run", action="store_true", help="print instead of writing")

    args = parser.parse_args(argv)
    if args.command == "benford":
        return run_benford(args.year, args.dry_run)
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
