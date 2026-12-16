// Year-over-year budget-type analysis for the landing-page dashboard.
// Aggregates the civic budget tree into: overall per-type YoY, a full
// per-ministry table (with per-type breakdown), and top "movers" (biggest
// increases / decreases) at both the ministry and department level.
//
// Server-only (reads the in-memory civic cache). Memoized per year pair.

import { getBudgetYear, computeMinistryWithDepts, onYearInvalidated } from "@/lib/civic-cache";
import type { BudgetTypeBreakdown } from "@/types/civic";

export type BudgetTypeKey = keyof BudgetTypeBreakdown; // see lib/budget-types.ts

export const BUDGET_TYPE_ORDER: BudgetTypeKey[] = [
  "investment",
  "subsidy",
  "operating",
  "personnel",
  "other",
  "central",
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

export interface Movers {
  /** Increases/decreases among entities present in BOTH years — real YoY. */
  up: Mover[];
  down: Mover[];
  /** Entities present only this year / only last year. Reported as counts (not
   *  mixed into up/down) because name-based matching can't tell a genuinely new
   *  unit from a renamed one — surfacing them as huge movers would mislead. */
  appearedCount: number;
  disappearedCount: number;
}

export interface BudgetTypeAnalysis {
  currentYear: string;
  prevYear: string | null;
  grandTotalCurrent: number;
  grandTotalPrev: number;
  typeTotals: Record<BudgetTypeKey, TypeStat>;
  ministries: MinistryRow[];
  movers: {
    ministry: Movers;
    department: Movers;
  };
}

const TYPES: BudgetTypeKey[] = ["personnel", "operating", "investment", "subsidy", "other", "central"];

function pctChange(cur: number, prev: number): number | null {
  if (prev <= 0) return null;
  return ((cur - prev) / prev) * 100;
}

function emptyTypes(): Record<BudgetTypeKey, number> {
  return { personnel: 0, operating: 0, investment: 0, subsidy: 0, other: 0, central: 0 };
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

// Normalise a name for cross-year matching. Whitespace-only (collapse runs +
// trim) so it can NEVER merge two genuinely different names — matching stays
// conservative. Real source-spelling drift (e.g. "กรมขนส่งทางบก" vs
// "กรมการขนส่งทางบก") is deliberately NOT bridged, and is instead reported via
// the appeared/disappeared counts so we never show a wrong YoY comparison.
function normKey(name: string): string {
  return name.replace(/\s+/g, " ").trim();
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
      departments.set(`${normKey(m.name)}|${normKey(d.name)}`, {
        id: d.id,
        name: d.name,
        ministryName: m.name,
        ministryId: m.id,
        total: d.budget,
        byType: { ...d.budgetTypes },
        redFlagCount: d.redFlagCount,
      });
    }
    ministries.set(normKey(m.name), {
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
): Movers {
  // Real YoY movers use only entities matched across both years.
  const matched: Mover[] = [];
  let appearedCount = 0;
  for (const [key, c] of cur) {
    const p = prev.get(key);
    if (!p || p.total <= 0) {
      appearedCount++; // present only this year (or no prior baseline)
      continue;
    }
    matched.push({
      id: c.id,
      name: c.name,
      ministryName: c.ministryName,
      ministryId: c.ministryId,
      current: c.total,
      prev: p.total,
      changeAmount: c.total - p.total,
      changePct: pctChange(c.total, p.total),
      share: grandTotal > 0 ? (c.total / grandTotal) * 100 : 0,
    });
  }
  // Entities present last year but gone this year.
  let disappearedCount = 0;
  for (const key of prev.keys()) if (!cur.has(key)) disappearedCount++;

  const byChange = [...matched].sort((a, b) => b.changeAmount - a.changeAmount);
  return {
    up: byChange.filter((r) => r.changeAmount > 0).slice(0, 8),
    down: byChange
      .filter((r) => r.changeAmount < 0)
      .sort((a, b) => a.changeAmount - b.changeAmount)
      .slice(0, 8),
    appearedCount,
    disappearedCount,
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
      const p = prev.ministries.get(normKey(m.name));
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

// Drop any memoized analysis that used a reloaded year (as either current or
// prior year) so the landing dashboard reflects admin re-uploads.
onYearInvalidated((year) => {
  for (const key of cache.keys()) {
    if (key.startsWith(`${year}:`) || key.endsWith(`:${year}`)) cache.delete(key);
  }
});
