/**
 * Pure builder: budget line-item rows → CivicBudgetYear tree (unenriched).
 *
 * Shared by the admin upload ETL (lib/civic-etl.ts) and the offline build
 * script (scripts/build-civic-data.ts). Deliberately has NO runtime imports
 * (type-only) so the script can run it under `node --experimental-strip-types`
 * without a bundler or path-alias resolution.
 *
 * Accuracy rules (docs/budget-tracking-plan.md, Phase A):
 *  - A1: only rows whose FISCAL_YEAR equals the target year count toward
 *    `amount`. Rows for other years are multi-year obligations listed in the
 *    same document; they go to `commitments`, never into totals.
 *  - A4: every row is classified into the 5 official expenditure categories
 *    (+ งบกลาง, which the act lists separately);
 *    projects carry per-category amounts so charts don't rely on one
 *    "dominant" type per project.
 *  - A5: rows with neither a project nor an output name are plan-level
 *    aggregates — marked `name_level: "plan"` so red-flag rules can skip them.
 */

import type {
  BudgetDepartment,
  BudgetHistory,
  BudgetMinistry,
  BudgetProject,
  BudgetType,
  CivicBudgetYear,
  ColorCategory,
  NameLevel,
  SourceStage,
} from "@/types/civic";

// Raw row shape (mirrors BudgetLineItemRow in the Python parser / the
// kaogeek "Thailand's Budget" CSV columns).
export interface EtlRow {
  refDoc: string;
  refPageNo?: number;
  ministry: string;
  budgetaryUnit: string;
  budgetPlan: string;
  output?: string | null;
  project?: string | null;
  categoryLv1?: string | null;
  categoryLv2?: string | null;
  categoryLv3?: string | null;
  categoryLv4?: string | null;
  categoryLv5?: string | null;
  categoryLv6?: string | null;
  itemDescription?: string | null;
  /** Year the AMOUNT belongs to. ค.ศ. (2025) or พ.ศ. (2568) — normalised by toBuddhistYear. */
  fiscalYear: number;
  amount: number;
  strategy?: string | null;
  motherPlan?: string | null;
  crossFunc?: boolean;
  obliged?: boolean;
}

export interface BuildOptions {
  fiscalYear: number; // พ.ศ.
  source: string;
  sourceStage?: SourceStage;
  previousData: CivicBudgetYear | null;
  control?: { total: number; source: string } | null;
  /** Relative tolerance for "matched" reconciliation. Default 0.5%. */
  tolerance?: number;
}

const COLOR_CYCLE: ColorCategory[] = ["purple", "amber", "teal", "coral", "gray"];
const TYPES: BudgetType[] = ["personnel", "operating", "investment", "subsidy", "other", "central"];

export function toBuddhistYear(year: number): number {
  return year < 2400 ? year + 543 : year;
}

/** Repair text-extraction artefacts common in Thai PDF→CSV output:
 *  decomposed sara am (ํ + า → ำ, e.g. "งบดําเนินงาน") and stray whitespace. */
export function normalizeThai(s: string): string {
  return s.replace(/ํา/g, "ำ").replace(/\s+/g, " ").trim();
}

const NAN_STRINGS = new Set(["nan", "none", "null", "nat", "n/a", "-"]);
export function isBlank(val: string | null | undefined): boolean {
  return !val || NAN_STRINGS.has(val.trim().toLowerCase());
}

/** Classify a row into one of the 5 official categories. CATEGORY_LV1 is the
 *  official level ("งบลงทุน", "งบเงินอุดหนุน", …) but sometimes carries OCR
 *  noise ("งบเงินอุดหนุน 10,839,833,100") or a misplaced plan name, so fall
 *  back to LV2/LV3 keywords before giving up. */
export function classifyBudgetType(
  lv1: string | null | undefined,
  lv2?: string | null,
  lv3?: string | null,
  ministry?: string | null
): BudgetType {
  // งบกลาง (central fund) is its own group in the budget act — not one of the
  // five agency expenditure types — and its rows carry no CATEGORY_LV1.
  if (ministry && normalizeThai(ministry) === "งบกลาง") return "central";
  for (const raw of [lv1, lv2, lv3]) {
    if (isBlank(raw)) continue;
    const c = normalizeThai(raw!);
    if (c.includes("บุคลากร") || c.includes("เงินเดือน")) return "personnel";
    if (c.includes("ดำเนินงาน") || c.includes("ใช้สอย") || c.includes("สาธารณูปโภค")) return "operating";
    if (c.includes("ลงทุน") || c.includes("ครุภัณฑ์") || c.includes("สิ่งก่อสร้าง")) return "investment";
    if (c.includes("อุดหนุน")) return "subsidy";
    if (c.includes("รายจ่ายอื่น")) return "other";
  }
  return "other";
}

function slugify(text: string): string {
  return text
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "-")
    .replace(/[^฀-๿a-z0-9-]/g, "")
    .replace(/-+/g, "-")
    .slice(0, 30);
}

interface ProjectAccum {
  amount: number;
  typeAmounts: Map<BudgetType, number>;
  catAmounts: Map<string, number>; // cleaned categoryLv1 text → amount (for category_name)
  plan: string;
  projectName: string;
  nameLevel: NameLevel;
  itemAmounts: Map<string, number>;
  commitments: Map<number, number>; // พ.ศ. year → amount
}

const prevKey = (ministry: string, dept: string, name: string) =>
  `${ministry}|||${dept}|||${name}`;

function resolveName(row: EtlRow): { name: string; level: NameLevel } {
  if (!isBlank(row.project)) return { name: normalizeThai(row.project!), level: "project" };
  if (!isBlank(row.output)) return { name: normalizeThai(row.output!), level: "output" };
  if (!isBlank(row.budgetPlan)) return { name: normalizeThai(row.budgetPlan), level: "plan" };
  return { name: "(ไม่ระบุชื่อโครงการ)", level: "plan" };
}

export function buildCivicYear(rows: EtlRow[], opts: BuildOptions): CivicBudgetYear {
  const year = opts.fiscalYear;
  const yearStr = String(year);
  const prevYearStr = String(year - 1);

  const prevAmounts = new Map<string, number>();
  if (opts.previousData) {
    for (const m of opts.previousData.ministries)
      for (const d of m.departments)
        for (const p of d.projects) prevAmounts.set(prevKey(m.name, d.name, p.name), p.amount);
  }

  const ministryOrder: string[] = [];
  const ministryDepts = new Map<string, string[]>();
  const deptProjects = new Map<string, string[]>();
  const accums = new Map<string, ProjectAccum>();
  const typeTotals: Record<BudgetType, number> = { personnel: 0, operating: 0, investment: 0, subsidy: 0, other: 0, central: 0 };
  const commitmentsByYear = new Map<number, number>();
  // Obligation rows whose project has no current-year row at all — still
  // counted in commitments_by_year, just not attachable to a tree node.
  const pendingCommitments: { key: string; year: number; amount: number }[] = [];

  for (const raw of rows) {
    const ministry = normalizeThai(raw.ministry);
    const dept = normalizeThai(raw.budgetaryUnit);
    const { name, level } = resolveName(raw);
    const key = `${ministry}|||${dept}|||${name}`;
    const rowYear = toBuddhistYear(raw.fiscalYear);

    if (rowYear !== year) {
      commitmentsByYear.set(rowYear, (commitmentsByYear.get(rowYear) ?? 0) + raw.amount);
      pendingCommitments.push({ key, year: rowYear, amount: raw.amount });
      continue;
    }

    let acc = accums.get(key);
    if (!acc) {
      if (!ministryDepts.has(ministry)) {
        ministryOrder.push(ministry);
        ministryDepts.set(ministry, []);
      }
      const deptKey = `${ministry}|||${dept}`;
      if (!deptProjects.has(deptKey)) {
        ministryDepts.get(ministry)!.push(dept);
        deptProjects.set(deptKey, []);
      }
      deptProjects.get(deptKey)!.push(name);
      acc = {
        amount: 0,
        typeAmounts: new Map(),
        catAmounts: new Map(),
        plan: normalizeThai(raw.budgetPlan ?? ""),
        projectName: name,
        nameLevel: level,
        itemAmounts: new Map(),
        commitments: new Map(),
      };
      accums.set(key, acc);
    }

    acc.amount += raw.amount;
    const type = classifyBudgetType(raw.categoryLv1, raw.categoryLv2, raw.categoryLv3, ministry);
    acc.typeAmounts.set(type, (acc.typeAmounts.get(type) ?? 0) + raw.amount);
    typeTotals[type] += raw.amount;
    if (!isBlank(raw.categoryLv1)) {
      // Strip OCR'd trailing amounts: "งบเงินอุดหนุน 10,839,833,100" → "งบเงินอุดหนุน"
      const cat = normalizeThai(raw.categoryLv1!).replace(/[\s\d,.]+$/, "");
      acc.catAmounts.set(cat, (acc.catAmounts.get(cat) ?? 0) + raw.amount);
    }
    if (!isBlank(raw.itemDescription)) {
      const item = normalizeThai(raw.itemDescription!);
      acc.itemAmounts.set(item, (acc.itemAmounts.get(item) ?? 0) + raw.amount);
    }
  }

  for (const c of pendingCommitments) {
    const acc = accums.get(c.key);
    if (acc) acc.commitments.set(c.year, (acc.commitments.get(c.year) ?? 0) + c.amount);
  }

  // ── Build tree ──
  const usedIds = new Set<string>();
  const uniqueId = (base: string) => {
    if (!usedIds.has(base)) {
      usedIds.add(base);
      return base;
    }
    let i = 2;
    while (usedIds.has(`${base}-${i}`)) i++;
    usedIds.add(`${base}-${i}`);
    return `${base}-${i}`;
  };

  const ministries: BudgetMinistry[] = [];
  ministryOrder.forEach((ministryName, mi) => {
    const mSlug = slugify(ministryName);
    const departments: BudgetDepartment[] = [];
    let mTotal = 0;

    for (const deptName of ministryDepts.get(ministryName) ?? []) {
      const dSlug = slugify(deptName);
      const projects: BudgetProject[] = [];
      let dTotal = 0;

      for (const projectName of deptProjects.get(`${ministryName}|||${deptName}`) ?? []) {
        const acc = accums.get(`${ministryName}|||${deptName}|||${projectName}`);
        if (!acc) continue;

        let budgetType: BudgetType = "other";
        let best = -Infinity;
        const typeAmounts: Partial<Record<BudgetType, number>> = {};
        for (const t of TYPES) {
          const v = acc.typeAmounts.get(t);
          if (v === undefined) continue;
          typeAmounts[t] = v;
          if (v > best) {
            best = v;
            budgetType = t;
          }
        }
        let categoryName: string | undefined;
        let bestCat = -Infinity;
        for (const [cat, v] of acc.catAmounts) {
          if (v > bestCat && cat) {
            bestCat = v;
            categoryName = cat;
          }
        }

        const prevAmount = prevAmounts.get(prevKey(ministryName, deptName, projectName)) ?? 0;
        const changePct =
          prevAmount > 0 ? Math.round(((acc.amount - prevAmount) / prevAmount) * 10000) / 100 : 0;
        const commitments: BudgetHistory[] = [...acc.commitments]
          .sort((a, b) => a[0] - b[0])
          .map(([y, amount]) => ({ year: String(y), amount }));

        projects.push({
          id: uniqueId(`p-${mSlug}-${dSlug}-${slugify(projectName)}`),
          name: projectName,
          amount: acc.amount,
          previous_amount: prevAmount,
          change_pct: changePct,
          budget_type: budgetType,
          type_amounts: typeAmounts,
          name_level: acc.nameLevel,
          category_name: categoryName,
          items:
            acc.itemAmounts.size > 0
              ? Array.from(acc.itemAmounts, ([name, amount]) => ({ name, amount }))
              : undefined,
          commitments: commitments.length > 0 ? commitments : undefined,
          province: "",
          plan_name: acc.plan,
          flags: [],
          history: prevAmount > 0 ? [{ year: prevYearStr, amount: prevAmount }] : [],
        });
        dTotal += acc.amount;
      }

      projects.sort((a, b) => b.amount - a.amount);
      departments.push({ id: uniqueId(`d-${mSlug}-${dSlug}`), name: deptName, budget: dTotal, projects });
      mTotal += dTotal;
    }

    departments.sort((a, b) => b.budget - a.budget);
    ministries.push({
      id: uniqueId(`m-${mSlug}`),
      name: ministryName,
      budget: mTotal,
      color_category: COLOR_CYCLE[mi % COLOR_CYCLE.length],
      departments,
    });
  });

  ministries.sort((a, b) => b.budget - a.budget);
  const totalBudget = ministries.reduce((s, m) => s + m.budget, 0);

  let reconciliation: CivicBudgetYear["metadata"]["reconciliation"];
  if (opts.control && opts.control.total > 0) {
    const coverage = (totalBudget / opts.control.total) * 100;
    const tol = (opts.tolerance ?? 0.005) * 100;
    reconciliation = {
      control_total: opts.control.total,
      control_source: opts.control.source,
      coverage_pct: Math.round(coverage * 100) / 100,
      status: Math.abs(coverage - 100) <= tol ? "matched" : "incomplete",
    };
  }

  return {
    fiscal_year: yearStr,
    total_budget: totalBudget,
    ministries,
    metadata: {
      source: opts.source,
      parsed_at: new Date().toISOString(),
      rules_version: "2.0",
      source_stage: opts.sourceStage,
      reconciliation,
      type_totals: typeTotals,
      commitments_by_year: [...commitmentsByYear]
        .sort((a, b) => a[0] - b[0])
        .map(([y, amount]) => ({ year: String(y), amount })),
    },
  };
}
