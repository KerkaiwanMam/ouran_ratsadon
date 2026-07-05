"""Clean + entity-matching stage — the critical-path work for F-05/F-06/F-08/F-10.

Brief section 5 flags this as "งานที่กินเวลาจริง": Thai agency names are written
inconsistently across the budget documents and e-GP, amounts arrive as strings
with commas, and matching a budget line to its procurement contract needs fuzzy
matching + a reviewed mapping table. Every mapping must carry a confidence score;
low-confidence pairs are NOT shown (better to omit than to link the wrong
contract — plan risk #3).

STATUS: scaffold. Provides the small, testable cleaning primitives that are
needed regardless of the matching strategy; the fuzzy-match + reviewed mapping
table are built in Sprint 2 once the e-GP ingest returns real data to match
against (blocked on the API key).
"""

from __future__ import annotations

import re


def parse_thai_amount(raw: str | float | int) -> float | None:
    """Parse an amount that may arrive as a comma-grouped string ("2,500,000")
    or already numeric. Returns None for blank / non-numeric so callers can skip
    rather than coerce to 0 (which would corrupt Benford + sums)."""
    if isinstance(raw, (int, float)):
        return float(raw)
    if raw is None:
        return None
    s = str(raw).strip().replace(",", "")
    if s == "" or s.lower() in ("nan", "none", "null"):
        return None
    try:
        return float(s)
    except ValueError:
        return None


# Common suffixes/prefixes that vary between the budget docs and e-GP and add
# noise to name matching. Extended as real mismatches are found in Sprint 2.
_NAME_NOISE = (
    "กระทรวง",
    "สำนักงาน",
    "กรม",
    "จังหวัด",
    "แห่งประเทศไทย",
)


def normalize_agency_name(name: str) -> str:
    """Normalise an agency name for matching: collapse whitespace, strip common
    structural words, and drop punctuation. Deliberately conservative — this is
    the blocking key for fuzzy matching, not the display name."""
    s = re.sub(r"\s+", " ", (name or "").strip())
    for token in _NAME_NOISE:
        s = s.replace(token, " ")
    s = re.sub(r"[()（）.\-/]", " ", s)
    s = re.sub(r"\s+", " ", s).strip()
    return s
