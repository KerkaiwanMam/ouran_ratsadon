/**
 * ETL (admin upload path): BudgetLineItemRow[] → CivicBudgetYear tree →
 * data/budget-{year}.json, then invalidate the in-memory cache.
 *
 * Tree building lives in lib/civic-build.ts (shared with the offline build
 * script scripts/build-civic-data.ts) so both paths apply the same accuracy
 * rules: current-year rows only in totals, obligations kept separately,
 * 5 official budget types.
 *
 * Enrichment is done HERE (at upload/ETL time) and stored in the JSON so that
 * getBudgetYear() / cache loads are just a JSON.parse + cache.set.
 */

import fs from "fs/promises";
import path from "path";
import type { Prisma } from "@prisma/client";
import type { CivicBudgetYear } from "@/types/civic";
import { getBudgetYear, invalidateYear } from "@/lib/civic-cache";
import { enrichWithRedFlags } from "@/lib/civic-red-flags";
import { buildCivicYear, type EtlRow } from "@/lib/civic-build";
import { getControlTotals } from "@/lib/data-status";

export type { EtlRow } from "@/lib/civic-build";

export async function buildAndPersistCivicYear(
  rows: EtlRow[],
  fiscalYear: number,
  source: string
): Promise<CivicBudgetYear> {
  const previousData = getBudgetYear(String(fiscalYear - 1));
  const ctl = getControlTotals()[String(fiscalYear)];
  const civicYear = buildCivicYear(rows, {
    fiscalYear,
    source,
    previousData,
    control: ctl ? { total: ctl.total, source: ctl.source } : null,
  });

  const historicalYears: CivicBudgetYear[] = previousData ? [previousData] : [];
  const enrichedYear = enrichWithRedFlags(civicYear, [civicYear, ...historicalYears]);

  const dataDir = path.join(process.cwd(), "data");
  await fs.mkdir(dataDir, { recursive: true });
  await fs.writeFile(
    path.join(dataDir, `budget-${fiscalYear}.json`),
    JSON.stringify(enrichedYear),
    "utf-8"
  );

  invalidateYear(String(fiscalYear));
  return enrichedYear;
}

/**
 * BudgetLineItem rows belonging to the document uploaded for `fiscalYear`,
 * including its obligation rows for other years. Rows from before
 * `sourceFiscalYear` existed only know their own year.
 */
export function documentYearWhere(fiscalYear: number): Prisma.BudgetLineItemWhereInput {
  return {
    OR: [{ sourceFiscalYear: fiscalYear }, { sourceFiscalYear: null, fiscalYear }],
  };
}

/** Count red-flagged projects in a built CivicBudgetYear. */
export function countRedFlags(data: CivicBudgetYear): number {
  return data.ministries.reduce(
    (s, m) =>
      s + m.departments.reduce((s2, d) => s2 + d.projects.filter((p) => p.flags.length > 0).length, 0),
    0
  );
}
