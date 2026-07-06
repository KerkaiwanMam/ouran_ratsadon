// Year-over-year budget-type analysis for the landing-page dashboard.
// Aggregates the civic budget tree into: overall per-type YoY, a full
// per-ministry table (with per-type breakdown), and top "movers" (biggest
// increases / decreases) at both the ministry and department level.
//
// Server-only (reads the in-memory civic cache). Memoized per year pair.

import { getBudgetYear, computeMinistryWithDepts } from "@/lib/civic-cache";
import type { BudgetTypeBreakdown } from "@/types/civic";

export type BudgetTypeKey = keyof BudgetTypeBreakdown; // personnel|operating|investment|other

export const BUDGET_TYPE_ORDER: BudgetTypeKey[] = [
  "investment",
  "operating",
  "personnel",
  "other",
];

export interface TypeStat {
  current: number;
  prev: number;
  changePct: number | null; // null = no prior-year baseline
}

export interface MinistryRow {
  id: string;
  name: string;
  total: number;
  prevTotal: number;
  totalChangePct: number | null;
  byType: Record<BudgetTypeKey, TypeStat>;
  redFlagCount: number;
}

export interface Mover {
  id: string;
  name: string;
  /** For department movers: the parent ministry (name + id) so the row can
   *  link somewhere real (there is no per-department page). Absent for
   *  ministry movers. */
  ministryName?: string;
  ministryId?: string;
  current: number;
  prev: number;
  changeAmount: number;
  changePct: number | null;
  share: number; // % of current grand total
}

export interface BudgetTypeAnalysis {
  currentYear: string;
  prevYear: string | null;
  grandTotalCurrent: number;
  grandTotalPrev: number;
  typeTotals: Record<BudgetTypeKey, TypeStat>;
  ministries: MinistryRow[];
  movers: {
    ministry: { up: Mover[]; down: Mover[] };
    department: { up: Mover[]; down: Mover[] };
  };
}

const TYPES: BudgetTypeKey[] = ["personnel", "operating", "investment", "other"];

function pctChange(cur: number, prev: number): number | null {
  if (prev <= 0) return null;
  return ((cur - prev) / prev) * 100;
}

function emptyTypes(): Record<BudgetTypeKey, number> {
  return { personnel: 0, operating: 0, investment: 0, other: 0 };
}

interface EntityAgg {
  id: string;
  name: string;
  ministryName?: string;
  ministryId?: string;
  total: number;
  byType: Record<BudgetTypeKey, number>;
  redFlagCount: number;
}

/** Build per-ministry and per-department aggregates for one fiscal year. */
function buildYear(year: string) {
  const data = getBudgetYear(year);
  const ministries = new Map<string, EntityAgg>();
  const departments = new Map<string, EntityAgg>();
  if (!data) return { ministries, departments };

  for (const m of computeMinistryWithDepts(data)) {
    const mTypes = emptyTypes();
    let mFlags = 0;
    for (const d of m.departments) {
      for (const t of TYPES) mTypes[t] += d.budgetTypes[t];
      mFlags += d.redFlagCount;
      // Departments are keyed by ministry+dept name so YoY matches across years.
      departments.set(`${m.name}|${d.name}`, {
        id: d.id,
        name: d.name,
        ministryName: m.name,
        ministryId: m.id,
        total: d.budget,
        byType: { ...d.budgetTypes },
        redFlagCount: d.redFlagCount,
      });
    }
    ministries.set(m.name, {
      id: m.id,
      name: m.name,
      total: m.budget,
      byType: mTypes,
      redFlagCount: mFlags,
    });
  }
  return { ministries, departments };
}

function toMovers(
  cur: Map<string, EntityAgg>,
  prev: Map<string, EntityAgg>,
  grandTotal: number
): { up: Mover[]; down: Mover[] } {
  const rows: Mover[] = [];
  for (const [key, c] of cur) {
    const p = prev.get(key);
    const prevTotal = p?.total ?? 0;
    rows.push({
      id: c.id,
      name: c.name,
      ministryName: c.ministryName,
      ministryId: c.ministryId,
      current: c.total,
      prev: prevTotal,
      changeAmount: c.total - prevTotal,
      changePct: pctChange(c.total, prevTotal),
      share: grandTotal > 0 ? (c.total / grandTotal) * 100 : 0,
    });
  }
  const byChange = [...rows].sort((a, b) => b.changeAmount - a.changeAmount);
  return {
    up: byChange.filter((r) => r.changeAmount > 0).slice(0, 8),
    down: byChange
      .filter((r) => r.changeAmount < 0)
      .sort((a, b) => a.changeAmount - b.changeAmount)
      .slice(0, 8),
  };
}

const cache = new Map<string, BudgetTypeAnalysis>();

export function getBudgetTypeAnalysis(
  currentYear: string,
  prevYear: string | null
): BudgetTypeAnalysis {
  const key = `${currentYear}:${prevYear ?? "none"}`;
  const hit = cache.get(key);
  if (hit) return hit;

  const cur = buildYear(currentYear);
  const prev = prevYear ? buildYear(prevYear) : { ministries: new Map(), departments: new Map() };

  const grandTotalCurrent = [...cur.ministries.values()].reduce((s, m) => s + m.total, 0);
  const grandTotalPrev = [...prev.ministries.values()].reduce((s, m) => s + m.total, 0);

  // Overall per-type totals + YoY
  const typeTotals = {} as Record<BudgetTypeKey, TypeStat>;
  for (const t of TYPES) {
    const c = [...cur.ministries.values()].reduce((s, m) => s + m.byType[t], 0);
    const p = [...prev.ministries.values()].reduce((s, m) => s + m.byType[t], 0);
    typeTotals[t] = { current: c, prev: p, changePct: pctChange(c, p) };
  }

  // Full ministry rows (for the filterable table)
  const ministries: MinistryRow[] = [...cur.ministries.values()]
    .map((m) => {
      const p = prev.ministries.get(m.name);
      const prevTotal = p?.total ?? 0;
      const byType = {} as Record<BudgetTypeKey, TypeStat>;
      for (const t of TYPES) {
        const pc = p?.byType[t] ?? 0;
        byType[t] = { current: m.byType[t], prev: pc, changePct: pctChange(m.byType[t], pc) };
      }
      return {
        id: m.id,
        name: m.name,
        total: m.total,
        prevTotal,
        totalChangePct: pctChange(m.total, prevTotal),
        byType,
        redFlagCount: m.redFlagCount,
      };
    })
    .sort((a, b) => b.total - a.total);

  const result: BudgetTypeAnalysis = {
    currentYear,
    prevYear,
    grandTotalCurrent,
    grandTotalPrev,
    typeTotals,
    ministries,
    movers: {
      ministry: toMovers(cur.ministries, prev.ministries, grandTotalCurrent),
      department: toMovers(cur.departments, prev.departments, grandTotalCurrent),
    },
  };
  cache.set(key, result);
  return result;
}
