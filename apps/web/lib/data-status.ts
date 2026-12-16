// Data-quality status shown next to every civic total (docs/budget-tracking-plan.md
// A-4/A-8). Server-only: reads metadata from the cached budget JSON plus the
// official control totals in data/control-totals.json.

import fs from "node:fs";
import path from "node:path";
import type { CivicBudgetYear, SourceStage } from "@/types/civic";

export interface ControlTotal {
  total: number;
  stage: string;
  source: string;
}

export interface DataStatus {
  fiscalYear: string;
  stage: SourceStage | null;
  stageLabel: string;
  /** "matched" = within 0.5% of the act; "incomplete" = known gap; null = never reconciled */
  status: "matched" | "incomplete" | null;
  coveragePct: number | null;
  controlTotal: number | null;
  /** Control total − shown total, when the data is incomplete. */
  missingAmount: number | null;
  controlSource: string | null;
}

const STAGE_LABELS: Record<SourceStage, string> = {
  draft_bill: "ร่าง พ.ร.บ. งบประมาณ",
  budget_document: "เอกสารงบประมาณ (ขาวคาด)",
  enacted: "พ.ร.บ. งบประมาณ (ประกาศแล้ว)",
};

let controlCache: Record<string, ControlTotal> | null = null;

export function getControlTotals(): Record<string, ControlTotal> {
  if (controlCache) return controlCache;
  try {
    const raw = fs.readFileSync(path.join(process.cwd(), "data", "control-totals.json"), "utf-8");
    controlCache = (JSON.parse(raw) as { years: Record<string, ControlTotal> }).years;
  } catch {
    controlCache = {};
  }
  return controlCache;
}

export function getDataStatus(data: CivicBudgetYear): DataStatus {
  const meta = data.metadata;
  const rec = meta.reconciliation;
  const stage = meta.source_stage ?? null;
  return {
    fiscalYear: data.fiscal_year,
    stage,
    stageLabel: stage ? STAGE_LABELS[stage] : "ไม่ระบุ",
    status: rec?.status ?? null,
    coveragePct: rec?.coverage_pct ?? null,
    controlTotal: rec?.control_total ?? null,
    missingAmount: rec && rec.status === "incomplete" ? rec.control_total - data.total_budget : null,
    controlSource: rec?.control_source ?? null,
  };
}

/** Fiscal years that have an official total but no line-item file yet — e.g.
 *  FY2570, enacted 30 Sep 2569, whose project detail isn't in open data. */
export function getHeadlineOnlyYears(availableYears: string[]): Array<{ year: string } & ControlTotal> {
  const have = new Set(availableYears);
  return Object.entries(getControlTotals())
    .filter(([y]) => !have.has(y))
    .map(([year, c]) => ({ year, ...c }))
    .sort((a, b) => a.year.localeCompare(b.year));
}
