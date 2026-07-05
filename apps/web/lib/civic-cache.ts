import fs from "fs";
import fsPromises from "fs/promises";
import path from "path";
import type {
  CivicBudgetYear,
  BudgetMinistry,
  BudgetProject,
  BudgetDepartment,
  MinistryListItem,
  DepartmentListItem,
  DepartmentWithProjects,
  MinistryWithFullData,
  BudgetTypeBreakdown,
  ProjectListItem,
  ProjectSummary,
  SearchFilters,
  BudgetType,
  BudgetHistory,
} from "@/types/civic";
// enrichWithRedFlags is imported ONLY for auto-migration of JSON files that
// either pre-date the enrichment-at-ETL change or were enriched with an older
// rule version. Normal cache loads are just JSON.parse + cache.set — no O(n²)
// Rule 3 on every cold start.
import { enrichWithRedFlags, CURRENT_ENRICHMENT_VERSION } from "@/lib/civic-red-flags";
import { primaryProvince } from "@/lib/thai-provinces";

const cache = new Map<string, CivicBudgetYear>();
// Tracks years currently being written back during auto-migration so two
// simultaneous cold-start requests don't both try to write the same file.
const migrating = new Set<string>();

const DATA_DIR = path.join(process.cwd(), "data");

function loadRawYear(year: string): CivicBudgetYear | null {
  const filePath = path.join(DATA_DIR, `budget-${year}.json`);
  try {
    const raw = fs.readFileSync(filePath, "utf-8");
    return JSON.parse(raw) as CivicBudgetYear;
  } catch {
    return null;
  }
}

export function getBudgetYear(year: string): CivicBudgetYear | null {
  if (cache.has(year)) return cache.get(year)!;

  const data = loadRawYear(year);
  if (!data) return null;

  // ── Auto-migration: re-enrich files that are unenriched or on stale rules ──
  // Triggered by:
  //   1. metadata.enriched absent  → file pre-dates enrichment-at-ETL change
  //   2. enriched_version mismatch → rule thresholds/labels/logic changed
  //      (e.g. v1.0 had no nan-filtering or ฿1M guard; v1.1 adds both)
  // Runs once per file on first access, writes back async so subsequent starts
  // are instant. This is the only time enrichment runs in this module; all new
  // uploads will have the current version stamped by buildAndPersistCivicYear.
  const needsMigration =
    !data.metadata.enriched ||
    data.metadata.enriched_version !== CURRENT_ENRICHMENT_VERSION;

  if (needsMigration) {
    const reason = !data.metadata.enriched
      ? "unenriched"
      : `stale rules (${data.metadata.enriched_version ?? "none"} → ${CURRENT_ENRICHMENT_VERSION})`;
    console.log(`[civic-cache] Migrating year ${year} (${reason})…`);
    // Load the previous year as historical context (may be null — that's fine)
    const prevYear = String(Number(year) - 1);
    const prevData = prevYear !== year ? loadRawYear(prevYear) : null;
    const historicalYears: CivicBudgetYear[] = prevData ? [prevData] : [];
    const enriched = enrichWithRedFlags(data, [data, ...historicalYears]);
    // Write back asynchronously — don't block the first page load.
    // Guard with `migrating` set so concurrent cold-start requests don't both
    // try to write the same file at the same time.
    const filePath = path.join(DATA_DIR, `budget-${year}.json`);
    if (!migrating.has(year)) {
      migrating.add(year);
      fsPromises
        .writeFile(filePath, JSON.stringify(enriched, null, 2), "utf-8")
        .then(() => migrating.delete(year))
        .catch((err) => {
          migrating.delete(year);
          console.error(`[civic-cache] Failed to write migrated file for ${year}:`, err);
        });
    }
    cache.set(year, enriched);
    return enriched;
  }

  // Flags already baked in by the ETL pipeline at the current rule version — cache as-is.
  cache.set(year, data);
  return data;
}

export function getAvailableYears(): string[] {
  try {
    return fs
      .readdirSync(DATA_DIR)
      .filter((f) => f.startsWith("budget-") && f.endsWith(".json"))
      .map((f) => f.replace("budget-", "").replace(".json", ""))
      .sort();
  } catch {
    return ["2568"];
  }
}

export function computeMinistryList(data: CivicBudgetYear): MinistryListItem[] {
  return data.ministries.map((m) => {
    const projectCount = m.departments.reduce(
      (sum, d) => sum + d.projects.length,
      0
    );
    const redFlagCount = m.departments.reduce(
      (sum, d) =>
        sum + d.projects.reduce((s2, p) => s2 + (p.flags.length > 0 ? 1 : 0), 0),
      0
    );
    return {
      id: m.id,
      name: m.name,
      budget: m.budget,
      percentage: (m.budget / data.total_budget) * 100,
      departmentCount: m.departments.length,
      projectCount,
      redFlagCount,
      colorCategory: m.color_category,
    };
  });
}

/**
 * Compute ministry summaries with department-level breakdowns including budget
 * type amounts (personnel / operating / investment / other).
 * Used by Treemap drill-down and Sunburst chart level-2 view.
 */
export function computeMinistryWithDepts(data: CivicBudgetYear): MinistryWithFullData[] {
  const ministries = computeMinistryList(data);
  return ministries.map((m) => {
    const raw = data.ministries.find((rm) => rm.id === m.id);
    const departments: DepartmentWithProjects[] = (raw?.departments ?? []).map((d) => {
      const budgetTypes: BudgetTypeBreakdown = { personnel: 0, operating: 0, investment: 0, other: 0 };
      for (const p of d.projects) {
        budgetTypes[p.budget_type] = (budgetTypes[p.budget_type] ?? 0) + p.amount;
      }
      return {
        id: d.id,
        name: d.name,
        budget: d.budget,
        projectCount: d.projects.length,
        redFlagCount: d.projects.reduce((s, p) => s + (p.flags.length > 0 ? 1 : 0), 0),
        budgetTypes,
      };
    });
    return { ...m, departments };
  });
}

/** Project name filter — exclude aggregates / unnamed rows */
const NAN_NAMES = new Set(["nan", "none", "null", "(ไม่ระบุชื่อโครงการ)"]);
export function isNamedProject(name: string): boolean {
  return !!name && !NAN_NAMES.has(name.trim().toLowerCase()) && name.trim().length >= 3;
}

/**
 * Return top-N named projects for a specific department (sorted by amount desc).
 * Used by /api/civic/dept-projects to lazy-load treemap level 3.
 */
export function getDeptProjects(
  data: CivicBudgetYear,
  ministryId: string,
  deptId: string,
  limit = 50
): ProjectSummary[] {
  const ministry = data.ministries.find((m) => m.id === ministryId);
  const dept = ministry?.departments.find((d) => d.id === deptId);
  if (!dept) return [];
  return dept.projects
    .filter((p) => isNamedProject(p.name))
    .sort((a, b) => b.amount - a.amount)
    .slice(0, limit)
    .map((p) => {
      // Pick most severe flag first (critical > warning)
      const sortedFlags = [...p.flags].sort((a, b) =>
        a.severity === "critical" && b.severity !== "critical" ? -1 : 1
      );
      const top = sortedFlags[0];
      return {
        id: p.id,
        name: p.name,
        amount: p.amount,
        budgetType: p.budget_type,
        hasFlag: p.flags.length > 0,
        firstFlag: top ? { severity: top.severity, label: top.label } : undefined,
      };
    });
}

export function computeTotalRedFlags(data: CivicBudgetYear): number {
  return data.ministries.reduce(
    (sum, m) =>
      sum +
      m.departments.reduce(
        (s2, d) =>
          s2 + d.projects.reduce((s3, p) => s3 + (p.flags.length > 0 ? 1 : 0), 0),
        0
      ),
    0
  );
}

export function computeProjectCount(data: CivicBudgetYear): number {
  return data.ministries.reduce(
    (sum, m) =>
      sum + m.departments.reduce((s2, d) => s2 + d.projects.length, 0),
    0
  );
}

export function getAllProjects(data: CivicBudgetYear): ProjectListItem[] {
  const results: ProjectListItem[] = [];
  for (const ministry of data.ministries) {
    for (const dept of ministry.departments) {
      for (const project of dept.projects) {
        results.push({
          id: project.id,
          name: project.name,
          ministryId: ministry.id,
          ministryName: ministry.name,
          departmentId: dept.id,
          departmentName: dept.name,
          amount: project.amount,
          previousAmount: project.previous_amount,
          changePct: project.change_pct,
          budgetType: project.budget_type,
          province: project.province,
          flags: project.flags.map((f) => ({
            severity: f.severity,
            label: f.label,
          })),
        });
      }
    }
  }
  return results;
}

// Maps natural-language / Thai category keywords to underlying data fields so
// a free-text search like "งบบุคลากรกระทรวงสาธารณสุข" or "โครงการที่ถูกตั้งธงแดง"
// finds results by *meaning* (budget type / red-flag status), not just literal
// substrings in the project name. Each query is split into tokens; a project
// matches if ANY token matches ANY field — letting users type loose phrases
// ("ค้นหาด้วยประโยคหรือคำ") instead of exact project names.
const BUDGET_TYPE_KEYWORDS: Record<BudgetType, string[]> = {
  personnel: ["บุคลากร", "เงินเดือน", "ค่าจ้าง", "บุคคล", "personnel"],
  operating: ["ดำเนินงาน", "operating", "ปฏิบัติการ"],
  investment: [
    "ลงทุน",
    "ครุภัณฑ์",
    "ก่อสร้าง",
    "ที่ดินและสิ่งก่อสร้าง",
    "วัสดุ",
    "investment",
  ],
  other: ["อื่นๆ", "other"],
};

const FLAG_KEYWORDS = ["ธงแดง", "ผิดปกติ", "red flag", "ซ้ำซ้อน", "เพิ่มผิดปกติ"];
const INCREASE_KEYWORDS = ["เพิ่มขึ้น", "เพิ่ม", "พุ่ง", "โต"];

function matchesBudgetType(token: string, budgetType: BudgetType): boolean {
  return BUDGET_TYPE_KEYWORDS[budgetType].some((kw) => token.includes(kw) || kw.includes(token));
}

export function searchProjects(
  data: CivicBudgetYear,
  filters: SearchFilters
): ProjectListItem[] {
  let projects = getAllProjects(data);

  if (filters.q) {
    // Split the query into tokens so a multi-word phrase ("สาธารณสุข วัคซีน")
    // matches projects that satisfy any of the words across any of the fields.
    const tokens = filters.q
      .toLowerCase()
      .split(/[\s,]+/)
      .map((t) => t.trim())
      .filter(Boolean);

    if (tokens.length > 0) {
      projects = projects.filter((p) => {
        const haystacks = [
          p.name.toLowerCase(),
          p.ministryName.toLowerCase(),
          p.departmentName.toLowerCase(),
          p.province.toLowerCase(),
          ...p.flags.map((f) => f.label.toLowerCase()),
        ];

        return tokens.some((token) => {
          if (haystacks.some((h) => h.includes(token))) return true;
          if (matchesBudgetType(token, p.budgetType)) return true;
          if (FLAG_KEYWORDS.some((kw) => token.includes(kw) || kw.includes(token))) {
            return p.flags.length > 0;
          }
          if (INCREASE_KEYWORDS.some((kw) => token.includes(kw) || kw.includes(token))) {
            return p.changePct > 0;
          }
          return false;
        });
      });
    }
  }

  if (filters.ministries && filters.ministries.length > 0) {
    projects = projects.filter((p) =>
      filters.ministries!.includes(p.ministryId)
    );
  }

  if (filters.budgetTypes && filters.budgetTypes.length > 0) {
    projects = projects.filter((p) =>
      filters.budgetTypes!.includes(p.budgetType)
    );
  }

  if (filters.minAmount !== undefined) {
    projects = projects.filter((p) => p.amount >= filters.minAmount!);
  }

  if (filters.maxAmount !== undefined) {
    projects = projects.filter((p) => p.amount <= filters.maxAmount!);
  }

  if (filters.status && filters.status.length > 0) {
    projects = projects.filter((p) => {
      if (filters.status!.includes("red_flag") && p.flags.length > 0) return true;
      if (filters.status!.includes("increased_50") && p.changePct >= 50) return true;
      if (
        filters.status!.includes("duplicate") &&
        p.flags.some((f) =>
          f.label.toLowerCase().includes("ซ้ำ")
        )
      )
        return true;
      return false;
    });
  }

  switch (filters.sort) {
    case "amount_asc":
      projects.sort((a, b) => a.amount - b.amount);
      break;
    case "change_desc":
      projects.sort((a, b) => b.changePct - a.changePct);
      break;
    case "name_asc":
      projects.sort((a, b) => a.name.localeCompare(b.name, "th"));
      break;
    case "amount_desc":
    default:
      projects.sort((a, b) => b.amount - a.amount);
  }

  return projects;
}

export function findProject(
  data: CivicBudgetYear,
  projectId: string
): {
  project: BudgetProject;
  ministry: BudgetMinistry;
  department: BudgetDepartment;
} | null {
  for (const ministry of data.ministries) {
    for (const dept of ministry.departments) {
      const project = dept.projects.find((p) => p.id === projectId);
      if (project) return { project, ministry, department: dept };
    }
  }
  return null;
}

export function invalidateYear(year: string): void {
  cache.delete(year);
  provinceCache.delete(year);
  // provinceDetailCache is keyed by `${year}:${province}` — drop the year's entries.
  for (const key of provinceDetailCache.keys()) {
    if (key.startsWith(`${year}:`)) provinceDetailCache.delete(key);
  }
}

/**
 * Find projects related to the given one, scored by how closely they match
 * across four signals:
 *   +3  same แผนงาน (plan_name) — strongest indicator of programmatic overlap
 *   +2  same budget_type — same expenditure category
 *   +1  same province (when non-empty) — geographic co-location
 *   +1  both have red flags — surfaced together for civic scrutiny
 *
 * Only named projects (not "nan" aggregates) within the same ministry
 * qualify. Results are sorted by score desc and capped at `limit`.
 */
// ─── Province data ───────────────────────────────────────────────────────────

export interface ProvinceData {
  province: string;
  budget: number;
  projectCount: number;
  redFlagCount: number;
}

// getProvinceData scans every item-detail string across a whole fiscal year,
// which is a lot of regex work — memoize the result per fiscal_year so the
// /explore map view (and any other caller) only pays for it once per year.
const provinceCache = new Map<string, ProvinceData[]>();

/**
 * Aggregate budget by province by extracting province names from item-detail
 * text (project.province is empty in the source data — see thai-provinces.ts).
 *
 * Budget is attributed at the ITEM level: each item's amount goes to the first
 * province named in its detail text (primaryProvince). This is more accurate
 * than a project-level guess because one project's items can span provinces,
 * and first-only attribution avoids inflating totals when an item lists several
 * places. Item amounts with no province — plus every amount in projects that
 * have no item breakdown (project.items absent) — fall into "ไม่ระบุ" so the
 * bucketed totals stay reconcilable. projectCount/redFlagCount count each
 * project once per province it touches.
 */
export function getProvinceData(data: CivicBudgetYear): ProvinceData[] {
  const cached = provinceCache.get(data.fiscal_year);
  if (cached) return cached;

  const byProvince = new Map<string, ProvinceData>();
  // Track which projects have already been counted for a given province so
  // projectCount / redFlagCount don't double-count a multi-item project.
  const countedProjects = new Map<string, Set<string>>();

  const bump = (province: string, amount: number, project: BudgetProject) => {
    let entry = byProvince.get(province);
    if (!entry) {
      entry = { province, budget: 0, projectCount: 0, redFlagCount: 0 };
      byProvince.set(province, entry);
    }
    entry.budget += amount;

    let seen = countedProjects.get(province);
    if (!seen) {
      seen = new Set<string>();
      countedProjects.set(province, seen);
    }
    if (!seen.has(project.id)) {
      seen.add(project.id);
      entry.projectCount += 1;
      if (project.flags.length > 0) entry.redFlagCount += 1;
    }
  };

  for (const ministry of data.ministries) {
    for (const dept of ministry.departments) {
      for (const project of dept.projects) {
        if (project.items && project.items.length > 0) {
          for (const item of project.items) {
            const province = primaryProvince(item.name) ?? "ไม่ระบุ";
            bump(province, item.amount, project);
          }
        } else {
          // No item breakdown → we can't localise this budget.
          bump("ไม่ระบุ", project.amount, project);
        }
      }
    }
  }

  const result = Array.from(byProvince.values()).sort((a, b) => b.budget - a.budget);
  provinceCache.set(data.fiscal_year, result);
  return result;
}

// ─── Single-province detail (drill-down for /province/[name]) ─────────────────

export interface ProvinceMinistryShare {
  ministryId: string;
  ministryName: string;
  budget: number;
  projectCount: number;
}

export interface ProvinceProjectRow {
  id: string;
  name: string;
  ministryName: string;
  departmentName: string;
  budget: number; // amount attributed to THIS province (sum of its matched items)
  hasFlag: boolean;
}

export interface ProvinceDetail {
  province: string;
  budget: number;
  projectCount: number;
  redFlagCount: number;
  byMinistry: ProvinceMinistryShare[];
  byBudgetType: { type: BudgetType; budget: number }[];
  topProjects: ProvinceProjectRow[];
}

const provinceDetailCache = new Map<string, ProvinceDetail | null>();

/**
 * Full drill-down for one province: total attributed budget, ministry mix,
 * budget-type mix, and the projects that place spending there. Attribution is
 * item-level (only items whose primaryProvince === provinceName contribute),
 * consistent with getProvinceData. Returns null when the province has no
 * attributed budget in this year. Memoized per year:province.
 */
export function getProvinceDetail(
  data: CivicBudgetYear,
  provinceName: string
): ProvinceDetail | null {
  const key = `${data.fiscal_year}:${provinceName}`;
  if (provinceDetailCache.has(key)) return provinceDetailCache.get(key)!;

  let budget = 0;
  const ministryMap = new Map<string, ProvinceMinistryShare>();
  const ministryProjects = new Map<string, Set<string>>();
  const budgetTypeMap = new Map<BudgetType, number>();
  const projectMap = new Map<string, ProvinceProjectRow>();

  for (const ministry of data.ministries) {
    for (const dept of ministry.departments) {
      for (const project of dept.projects) {
        if (!project.items || project.items.length === 0) continue;
        let projShare = 0;
        for (const item of project.items) {
          if (primaryProvince(item.name) !== provinceName) continue;
          projShare += item.amount;
        }
        if (projShare <= 0) continue;

        budget += projShare;

        // by ministry
        let ms = ministryMap.get(ministry.id);
        if (!ms) {
          ms = { ministryId: ministry.id, ministryName: ministry.name, budget: 0, projectCount: 0 };
          ministryMap.set(ministry.id, ms);
          ministryProjects.set(ministry.id, new Set());
        }
        ms.budget += projShare;
        const mp = ministryProjects.get(ministry.id)!;
        if (!mp.has(project.id)) {
          mp.add(project.id);
          ms.projectCount += 1;
        }

        // by budget type
        budgetTypeMap.set(project.budget_type, (budgetTypeMap.get(project.budget_type) ?? 0) + projShare);

        // per project
        projectMap.set(project.id, {
          id: project.id,
          name: project.name,
          ministryName: ministry.name,
          departmentName: dept.name,
          budget: projShare,
          hasFlag: project.flags.length > 0,
        });
      }
    }
  }

  if (budget <= 0) {
    provinceDetailCache.set(key, null);
    return null;
  }

  const topProjects = Array.from(projectMap.values()).sort((a, b) => b.budget - a.budget);
  const detail: ProvinceDetail = {
    province: provinceName,
    budget,
    projectCount: projectMap.size,
    redFlagCount: topProjects.filter((p) => p.hasFlag).length,
    byMinistry: Array.from(ministryMap.values()).sort((a, b) => b.budget - a.budget),
    byBudgetType: Array.from(budgetTypeMap.entries())
      .map(([type, b]) => ({ type, budget: b }))
      .sort((a, b) => b.budget - a.budget),
    topProjects,
  };
  provinceDetailCache.set(key, detail);
  return detail;
}

export function getRelatedProjects(
  data: CivicBudgetYear,
  project: BudgetProject,
  ministryId: string,
  limit = 4
) {
  const NAN_NAMES = new Set(["nan", "none", "null", "(ไม่ระบุชื่อโครงการ)"]);
  const isNamed = (name: string) =>
    !!name && !NAN_NAMES.has(name.trim().toLowerCase()) && name.trim().length >= 3;

  const scored: Array<{ item: ProjectListItem; score: number }> = [];

  for (const ministry of data.ministries) {
    if (ministry.id !== ministryId) continue;
    for (const dept of ministry.departments) {
      for (const p of dept.projects) {
        if (p.id === project.id) continue;
        if (!isNamed(p.name)) continue;

        let score = 0;
        if (p.plan_name && p.plan_name === project.plan_name) score += 3;
        if (p.budget_type === project.budget_type) score += 2;
        if (p.province && p.province === project.province) score += 1;
        if (p.flags.length > 0 && project.flags.length > 0) score += 1;

        if (score === 0) continue; // no signal — don't include

        scored.push({
          score,
          item: {
            id: p.id,
            name: p.name,
            ministryId: ministry.id,
            ministryName: ministry.name,
            departmentId: dept.id,
            departmentName: dept.name,
            amount: p.amount,
            previousAmount: p.previous_amount,
            changePct: p.change_pct,
            budgetType: p.budget_type,
            province: p.province,
            flags: p.flags.map((f) => ({ severity: f.severity, label: f.label })),
          },
        });
      }
    }
  }

  return scored
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((s) => s.item);
}

/**
 * Reconstruct a project's amount across every fiscal year we actually have
 * data for (via getAvailableYears()) — not just the single prior-year entry
 * baked into `project.history` by the ETL (see civic-etl.ts). Matches on
 * ministry+department+project NAME, the same key scheme used for YoY
 * matching, so it's stable across years even though ids are re-slugified per
 * ETL run. Returns only years where a match was found (sorted ascending) —
 * callers should render however many points come back, not assume a fixed
 * window, since the dataset currently only spans 3 fiscal years (2567-2569).
 */
export function getProjectHistoryAcrossYears(
  ministryName: string,
  departmentName: string,
  projectName: string
): BudgetHistory[] {
  const results: BudgetHistory[] = [];
  for (const year of getAvailableYears()) {
    const data = getBudgetYear(year);
    if (!data) continue;
    const ministry = data.ministries.find((m) => m.name === ministryName);
    const dept = ministry?.departments.find((d) => d.name === departmentName);
    const project = dept?.projects.find((p) => p.name === projectName);
    if (project) results.push({ year, amount: project.amount });
  }
  return results.sort((a, b) => a.year.localeCompare(b.year));
}
