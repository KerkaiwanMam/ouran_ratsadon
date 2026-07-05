"""F-04 statistics starter — Benford's Law, Shannon entropy, and outlier
helpers. Pure functions over plain number sequences so each can be unit-tested
against a hand-computed golden dataset (plan section 4.2, "Unit (pipeline)").

These are analysis primitives, not the full F-04 feature: the orchestrator
(run.py) applies them per-ministry and wraps every result in a Provenance
block before publishing. Techniques + tooling per brief appendix B.1 / B.4.

NOTE: intentionally implemented with numpy/scipy only (no benford_py) so the
math is transparent and directly checkable against the textbook expected
frequencies. benford_py can be adopted later once F-04 is validated at scale.
"""

from __future__ import annotations

import math
from dataclasses import dataclass
from typing import Sequence

import numpy as np
from scipy import stats


# ── Benford's Law (first significant digit) ──────────────────────────────────
# Expected first-digit distribution: P(d) = log10(1 + 1/d), d = 1..9.
# (digit 1 ≈ 30.1% … digit 9 ≈ 4.6%). A large deviation is a screening signal
# for fabricated / split figures — NOT proof of fraud (brief section 6).
BENFORD_EXPECTED = [math.log10(1 + 1 / d) for d in range(1, 10)]


@dataclass(frozen=True)
class BenfordResult:
    n: int  # sample size actually used (after filtering)
    observed_freq: list[float]  # length 9, digits 1..9
    expected_freq: list[float]  # length 9
    chi_square: float
    p_value: float
    mad: float  # mean absolute deviation — standard Benford conformity measure

    def to_dict(self) -> dict:
        return {
            "n": self.n,
            "observed_freq": [round(f, 4) for f in self.observed_freq],
            "expected_freq": [round(f, 4) for f in self.expected_freq],
            "chi_square": round(self.chi_square, 3),
            "p_value": round(self.p_value, 4),
            "mad": round(self.mad, 4),
            "conformity": benford_conformity_label(self.mad),
        }


def _first_digit(x: float) -> int | None:
    """First significant digit of |x| (ignores sign, leading zeros, decimals).
    Returns None for zero / non-finite so such rows are excluded, not miscounted."""
    x = abs(float(x))
    if x == 0 or not math.isfinite(x):
        return None
    while x < 1:
        x *= 10
    while x >= 10:
        x /= 10
    return int(x)


def benford_first_digit(amounts: Sequence[float]) -> BenfordResult | None:
    """First-digit Benford test with a Chi-square goodness-of-fit against the
    expected distribution. Returns None if fewer than 30 usable values (below
    which the test is not meaningful — a documented fallback, not a silent skip)."""
    digits = [d for d in (_first_digit(a) for a in amounts) if d is not None]
    n = len(digits)
    if n < 30:
        return None

    counts = np.bincount(digits, minlength=10)[1:10]  # index 1..9
    observed_freq = counts / n
    expected_counts = np.array(BENFORD_EXPECTED) * n

    chi_square, p_value = stats.chisquare(f_obs=counts, f_exp=expected_counts)
    mad = float(np.mean(np.abs(observed_freq - np.array(BENFORD_EXPECTED))))

    return BenfordResult(
        n=n,
        observed_freq=[float(f) for f in observed_freq],
        expected_freq=list(BENFORD_EXPECTED),
        chi_square=float(chi_square),
        p_value=float(p_value),
        mad=mad,
    )


def benford_conformity_label(mad: float) -> str:
    """Nigrini's conformity ranges for first-digit MAD. Kept as labels (not a
    verdict) to honour "คัดกรอง ไม่ใช่ตัดสิน"."""
    if mad < 0.006:
        return "close"
    if mad < 0.012:
        return "acceptable"
    if mad < 0.015:
        return "marginal"
    return "nonconforming"


# ── Shannon entropy (concentration) ──────────────────────────────────────────
def shannon_entropy(values: Sequence[float], base: float = 2.0) -> float | None:
    """Shannon entropy of a set of non-negative magnitudes treated as a
    distribution (normalised to sum 1). Low entropy = budget/wins concentrated
    in few buckets (brief B.4). Returns None for empty / all-zero input."""
    arr = np.asarray([v for v in values if v > 0], dtype=float)
    if arr.size == 0:
        return None
    p = arr / arr.sum()
    return float(stats.entropy(p, base=base))


def normalized_entropy(values: Sequence[float]) -> float | None:
    """Entropy scaled to [0, 1] by dividing by log(k) so concentration is
    comparable across groups with different bucket counts. 1 = perfectly even,
    →0 = concentrated in one bucket."""
    arr = [v for v in values if v > 0]
    k = len(arr)
    if k <= 1:
        return 0.0 if k == 1 else None
    h = shannon_entropy(arr, base=2.0)
    return None if h is None else float(h / math.log2(k))


# ── Outlier helpers (Z-score / IQR) ──────────────────────────────────────────
def zscore_outliers(values: Sequence[float], threshold: float = 3.0) -> list[int]:
    """Indices of values whose |z| exceeds `threshold`. Empty if sd == 0 or
    fewer than 2 values."""
    arr = np.asarray(values, dtype=float)
    if arr.size < 2:
        return []
    sd = arr.std(ddof=0)
    if sd == 0:
        return []
    z = np.abs((arr - arr.mean()) / sd)
    return [int(i) for i in np.where(z > threshold)[0]]


def iqr_outliers(values: Sequence[float], k: float = 1.5) -> list[int]:
    """Indices of values outside [Q1 - k*IQR, Q3 + k*IQR] (Tukey's fences)."""
    arr = np.asarray(values, dtype=float)
    if arr.size < 4:
        return []
    q1, q3 = np.percentile(arr, [25, 75])
    iqr = q3 - q1
    if iqr == 0:
        return []
    lo, hi = q1 - k * iqr, q3 + k * iqr
    return [int(i) for i in np.where((arr < lo) | (arr > hi))[0]]
