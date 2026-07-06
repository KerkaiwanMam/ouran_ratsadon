"""Golden-dataset unit tests for analyze/statistics.py (plan section 4.2,
"Unit (pipeline)"): every statistical primitive is checked against values that
can be verified by hand / from the textbook, so a silent math regression fails
loudly before anything is published.

Written with stdlib unittest so it runs with zero extra installs:
    py -3 -m unittest discover -s tests -v          (from pipeline/)
pytest (pinned in requirements.txt) discovers these classes too.
"""

import math
import random
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from analyze.statistics import (  # noqa: E402
    BENFORD_EXPECTED,
    _first_digit,
    benford_conformity_label,
    benford_first_digit,
    iqr_outliers,
    normalized_entropy,
    shannon_entropy,
    zscore_outliers,
)


class TestFirstDigit(unittest.TestCase):
    def test_extracts_first_significant_digit(self):
        self.assertEqual(_first_digit(2_500_000_000), 2)
        self.assertEqual(_first_digit(0.0093), 9)
        self.assertEqual(_first_digit(-738), 7)

    def test_zero_and_nonfinite_are_excluded(self):
        self.assertIsNone(_first_digit(0))
        self.assertIsNone(_first_digit(float("nan")))
        self.assertIsNone(_first_digit(float("inf")))


class TestBenford(unittest.TestCase):
    def test_expected_frequencies_match_textbook(self):
        # P(1) ≈ 30.10%, P(9) ≈ 4.58% (Benford's law, first digit)
        self.assertAlmostEqual(BENFORD_EXPECTED[0], 0.30103, places=4)
        self.assertAlmostEqual(BENFORD_EXPECTED[8], 0.04576, places=4)
        self.assertAlmostEqual(sum(BENFORD_EXPECTED), 1.0, places=9)

    def test_conforming_sample_scores_low_mad(self):
        # log-uniform magnitudes are the canonical Benford-conforming sample
        rng = random.Random(1)
        sample = [10 ** rng.uniform(0, 6) for _ in range(5000)]
        r = benford_first_digit(sample)
        self.assertIsNotNone(r)
        self.assertLess(r.mad, 0.02)
        self.assertGreater(r.p_value, 0.01)  # not rejected

    def test_uniform_sample_is_flagged_nonconforming(self):
        rng = random.Random(2)
        sample = [rng.uniform(100, 999) for _ in range(5000)]
        r = benford_first_digit(sample)
        self.assertIsNotNone(r)
        self.assertLess(r.p_value, 0.01)  # clearly rejected
        self.assertEqual(benford_conformity_label(r.mad), "nonconforming")

    def test_small_sample_returns_none(self):
        # documented fallback: < 30 usable values → not meaningful
        self.assertIsNone(benford_first_digit([1, 2, 3]))

    def test_conformity_label_boundaries(self):
        self.assertEqual(benford_conformity_label(0.005), "close")
        self.assertEqual(benford_conformity_label(0.010), "acceptable")
        self.assertEqual(benford_conformity_label(0.013), "marginal")
        self.assertEqual(benford_conformity_label(0.020), "nonconforming")


class TestEntropy(unittest.TestCase):
    def test_even_split_has_max_normalized_entropy(self):
        self.assertAlmostEqual(normalized_entropy([1, 1, 1, 1]), 1.0, places=9)

    def test_concentration_drives_entropy_toward_zero(self):
        self.assertLess(normalized_entropy([100, 0.0001, 0.0001]), 0.2)

    def test_shannon_of_uniform_4_bucket_is_2_bits(self):
        self.assertAlmostEqual(shannon_entropy([5, 5, 5, 5], base=2.0), 2.0, places=9)

    def test_degenerate_inputs(self):
        self.assertEqual(normalized_entropy([42]), 0.0)  # single bucket
        self.assertIsNone(normalized_entropy([]))  # nothing to measure
        self.assertIsNone(normalized_entropy([0, 0]))  # all-zero


class TestOutliers(unittest.TestCase):
    def test_zscore_flags_clear_outlier(self):
        values = [1] * 10 + [500]
        self.assertIn(10, zscore_outliers(values))

    def test_zscore_is_conservative_at_threshold_3(self):
        # z of 100 in this sample is ~2.24 — correctly NOT flagged
        self.assertEqual(zscore_outliers([1, 1, 1, 1, 1, 100]), [])

    def test_zscore_degenerate_inputs(self):
        self.assertEqual(zscore_outliers([]), [])
        self.assertEqual(zscore_outliers([5, 5, 5]), [])  # sd == 0

    def test_iqr_flags_tukey_fence_breach(self):
        self.assertIn(5, iqr_outliers([1, 2, 3, 4, 5, 1000]))

    def test_iqr_degenerate_inputs(self):
        self.assertEqual(iqr_outliers([1, 2, 3]), [])  # < 4 values
        self.assertEqual(iqr_outliers([7, 7, 7, 7, 7]), [])  # iqr == 0


if __name__ == "__main__":
    unittest.main()
