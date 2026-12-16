// Regression tests over the shipped civic data files (apps/web/data).
//
// Guards against the FY2569 backfill bug (fixed 2026-07-04): budget-2569.json
// was built BEFORE budget-2568.json existed, so every project had
// previous_amount = 0 → the "เพิ่มผิดปกติ" (unusual increase) red flag — one of
// the two headline Phase-0 rules — was silently absent on the default explore
// year. Nothing in the app errors when that happens; the flag just vanishes.
// These tests make that failure loud: for any year whose PRIOR year's file is
// also shipped, YoY matching must have actually happened.
//
// Run: npm test (see package.json) — uses node's built-in test runner.

import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const DATA_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "data");

const years = fs
  .readdirSync(DATA_DIR)
  .filter((f) => /^budget-\d{4}\.json$/.test(f))
  .map((f) => f.slice("budget-".length, -".json".length))
  .sort();

function loadYear(year) {
  return JSON.parse(fs.readFileSync(path.join(DATA_DIR, `budget-${year}.json`), "utf-8"));
}

function* projects(data) {
  for (const m of data.ministries)
    for (const d of m.departments)
      for (const p of d.projects) yield p;
}

test("at least one budget year is shipped", () => {
  assert.ok(years.length > 0, `no budget-XXXX.json files found in ${DATA_DIR}`);
});

for (const year of years) {
  const data = loadYear(year);

  test(`budget-${year}: basic shape + enrichment stamp`, () => {
    assert.equal(data.fiscal_year, year);
    assert.ok(data.total_budget > 0, "total_budget must be positive");
    assert.ok(data.ministries.length > 0, "must have ministries");
    assert.equal(data.metadata.enriched, true, "file must be red-flag enriched");
    assert.ok(data.metadata.enriched_version, "must carry enriched_version");
  });

  const prevYear = String(Number(year) - 1);
  const hasPrevFile = years.includes(prevYear);

  if (hasPrevFile) {
    test(`budget-${year}: YoY backfill happened (prior-year file ${prevYear} exists)`, () => {
      let withPrev = 0;
      let unusualIncrease = 0;
      let total = 0;
      for (const p of projects(data)) {
        total++;
        if (p.previous_amount > 0) withPrev++;
        if (p.flags.some((f) => f.rule === "unusual_increase")) unusualIncrease++;
      }
      // The exact numbers move with each data release; what must never happen
      // again is the degenerate case (0 matched, 0 flagged) while the prior
      // year's data is sitting right next to it. Thresholds are deliberately
      // loose — >100 matched projects, >0 flags — to fail only on real breakage.
      assert.ok(
        withPrev > 100,
        `only ${withPrev}/${total} projects have previous_amount > 0 — ` +
          `YoY matching against ${prevYear} looks broken (backfill bug regression)`
      );
      assert.ok(
        unusualIncrease > 0,
        `no project carries the unusual_increase flag despite ${withPrev} YoY matches — ` +
          "rule 1 enrichment looks broken"
      );
    });
  }
}

// ─── Accuracy guards (docs/budget-tracking-plan.md, Phase A) ─────────────────
// Until 2026-12-14 the shipped totals were ~25% too high: multi-year obligation
// rows were summed into the annual budget and nothing compared the result with
// the enacted act. These tests pin every shipped year to an official control
// total (data/control-totals.json) so that can never ship silently again.

const control = JSON.parse(fs.readFileSync(path.join(DATA_DIR, "control-totals.json"), "utf-8"));
const MATCH_TOLERANCE_PCT = 0.5;

for (const year of years) {
  const data = loadYear(year);

  test(`budget-${year}: tree sums are internally consistent`, () => {
    let ministrySum = 0;
    for (const m of data.ministries) {
      let deptSum = 0;
      for (const d of m.departments) {
        const projectSum = d.projects.reduce((s, p) => s + p.amount, 0);
        assert.ok(Math.abs(projectSum - d.budget) < 1, `${m.name} / ${d.name}: projects ≠ dept budget`);
        deptSum += d.budget;
      }
      assert.ok(Math.abs(deptSum - m.budget) < 1, `${m.name}: departments ≠ ministry budget`);
      ministrySum += m.budget;
    }
    assert.ok(Math.abs(ministrySum - data.total_budget) < 1, "ministries ≠ total_budget");
  });

  test(`budget-${year}: total reconciles with the official control total`, () => {
    const ctl = control.years[year];
    assert.ok(ctl, `no control total for ${year} in data/control-totals.json`);
    const coverage = (data.total_budget / ctl.total) * 100;
    const rec = data.metadata.reconciliation;
    assert.ok(rec, "metadata.reconciliation missing — rebuild with npm run build:civic-data");
    if (Math.abs(coverage - 100) <= MATCH_TOLERANCE_PCT) {
      assert.equal(rec.status, "matched");
    } else {
      // A known gap is allowed ONLY when the file declares it (so the UI shows
      // a warning) and the declared coverage is the true coverage.
      assert.equal(
        rec.status,
        "incomplete",
        `total ${data.total_budget} is ${coverage.toFixed(2)}% of control ${ctl.total} but not declared incomplete`
      );
      assert.ok(Math.abs(rec.coverage_pct - coverage) < 0.05, "declared coverage_pct is stale");
    }
    // Never more than the act: an overshoot means rows are being double-counted
    // (e.g. obligations for other years summed in — the original bug).
    assert.ok(coverage <= 100 + MATCH_TOLERANCE_PCT, `total exceeds the enacted act (${coverage.toFixed(2)}%)`);
  });

  test(`budget-${year}: every baht is classified and flags stay a signal`, () => {
    const tt = data.metadata.type_totals;
    assert.ok(tt, "metadata.type_totals missing");
    const typed = Object.values(tt).reduce((s, v) => s + v, 0);
    assert.ok(Math.abs(typed - data.total_budget) < 1, "type_totals do not sum to total_budget");

    let n = 0;
    let flagged = 0;
    for (const p of projects(data)) {
      n++;
      if (p.flags.length) flagged++;
    }
    // ~68% of projects carried a flag before the plan-level / standard-name
    // fixes — at that rate a flag means nothing. Keep it under 15%.
    assert.ok(flagged / n < 0.15, `${((flagged / n) * 100).toFixed(1)}% of projects flagged`);
  });
}
