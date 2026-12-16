/** The five official agency expenditure categories (งบรายจ่าย 5 ประเภท)
 *  plus "central" = งบกลาง, which the budget act lists as its own group.
 *  Labels/colours live in lib/budget-types.ts. */
export type BudgetType = "personnel" | "operating" | "investment" | "subsidy" | "other" | "central";

/** Which document stage a year's figures come from — shown to users so a
 *  draft-bill number is never mistaken for the enacted act. */
export type SourceStage = "draft_bill" | "budget_document" | "enacted";

/** How a project row got its name: a real project/output from the budget
 *  document, or a fallback to the plan (แผนงาน) name when the row had neither.
 *  Plan-level rows are aggregates, not projects — red-flag rules skip them. */
export type NameLevel = "project" | "output" | "plan";
export type FlagRule = "unusual_increase" | "statistical_outlier" | "duplicate" | "ratio_anomaly";
export type FlagSeverity = "critical" | "warning";
export type ColorCategory = "purple" | "amber" | "teal" | "coral" | "gray";

export interface StatisticalContext {
  previous_avg_5yr: number;
  std_deviations?: number;
  threshold_pct?: number;
  match_score?: number;
  matched_project_id?: string;
  matched_project_name?: string;
  category_avg_multiple?: number;
}

export interface RedFlag {
  rule: FlagRule;
  severity: FlagSeverity;
  label: string;
  description: string;
  statistical_context?: StatisticalContext;
}

export interface BudgetHistory {
  year: string;
  amount: number;
}

export interface BudgetProject {
  id: string;
  name: string;
  amount: number;
  previous_amount: number;
  change_pct: number;
  /** Dominant category by amount (kept for filtering/sorting). */
  budget_type: BudgetType;
  /** Amount per category for THIS project's current-year rows — a project can
   *  mix categories, so aggregate charts must sum these, not budget_type. */
  type_amounts?: Partial<Record<BudgetType, number>>;
  name_level?: NameLevel;
  /** Multi-year obligation rows (งบผูกพันข้ามปี) listed with this project in
   *  the budget document for years OTHER than this fiscal year. Kept apart
   *  from `amount` — summing them in overstated totals by ~25% (fixed
   *  2026-12-14, see docs/budget-tracking-plan.md A1). Years in พ.ศ. */
  commitments?: BudgetHistory[];
  /** Raw Thai category text from categoryLv1 (e.g. "งบบุคลากร", "งบดำเนินงาน").
   *  More descriptive than the normalised budget_type enum. Optional because
   *  older JSON files may not have this field. */
  category_name?: string;
  /** Line items (ITEM_DESCRIPTION / "ชื่อรายการ") rolled up from the source
   *  rows — the numbered "(1) ... (2) ..." sub-items shown in the source PDF,
   *  each with its summed budget. Optional/absent for rows without an item
   *  description and for older JSON files built before this field existed. */
  items?: { name: string; amount: number }[];
  province: string;
  plan_name: string;
  flags: RedFlag[];
  history: BudgetHistory[];
}

export interface BudgetDepartment {
  id: string;
  name: string;
  budget: number;
  projects: BudgetProject[];
}

export interface BudgetMinistry {
  id: string;
  name: string;
  budget: number;
  color_category: ColorCategory;
  departments: BudgetDepartment[];
}

export interface CivicBudgetYear {
  fiscal_year: string;
  total_budget: number;
  ministries: BudgetMinistry[];
  metadata: {
    source: string;
    parsed_at: string;
    rules_version: string;
    /** Set to true by enrichWithRedFlags. Absent on files written before the
     *  enrichment-at-ETL change → getBudgetYear() auto-migrates on first load. */
    enriched?: boolean;
    /** Matches CURRENT_ENRICHMENT_VERSION from civic-red-flags.ts.
     *  If absent or mismatched, getBudgetYear() re-enriches the file so rule
     *  changes (thresholds, labels, nan-filtering) propagate without re-upload. */
    enriched_version?: string;
    /** Document stage of the source rows (draft bill / budget doc / act). */
    source_stage?: SourceStage;
    /** Reconciliation against the official control total for the year. */
    reconciliation?: {
      control_total: number;
      control_source: string;
      /** total_budget / control_total × 100 */
      coverage_pct: number;
      status: "matched" | "incomplete";
    };
    /** Build provenance — written by scripts/build-civic-data.ts. */
    build?: {
      script: string;
      source_sha256: string;
      source_rows: number;
      current_year_rows: number;
      other_year_rows: number;
    };
    /** Sum per category across all current-year rows. */
    type_totals?: Record<BudgetType, number>;
    /** Obligation rows for other years, summed by year (พ.ศ.). */
    commitments_by_year?: BudgetHistory[];
  };
}

// Derived/computed types used in API responses

export interface MinistryListItem {
  id: string;
  name: string;
  budget: number;
  percentage: number;
  departmentCount: number;
  projectCount: number;
  redFlagCount: number;
  colorCategory: ColorCategory;
}

export interface DepartmentListItem {
  id: string;
  name: string;
  budget: number;
  projectCount: number;
  redFlagCount: number;
}

export interface ProjectListItem {
  id: string;
  name: string;
  ministryId: string;
  ministryName: string;
  departmentId: string;
  departmentName: string;
  amount: number;
  previousAmount: number;
  changePct: number;
  budgetType: BudgetType;
  province: string;
  flags: { severity: FlagSeverity; label: string }[];
}

export interface ProjectDetail extends BudgetProject {
  ministry: { id: string; name: string };
  department: { id: string; name: string };
  relatedProjects: {
    id: string;
    name: string;
    amount: number;
    changePct: number;
    flagSeverity?: FlagSeverity;
  }[];
  source: {
    name: string;
    section: string;
  };
}

export interface MinistryWithDepts extends MinistryListItem {
  /** Department-level summaries — used by MinistryTreemap for drill-down view */
  departments: DepartmentListItem[];
}

// ─── Drill-down types for Treemap level 3 and Sunburst level 2 ───────────────

/** Minimal project summary returned by /api/civic/dept-projects (lazy-loaded) */
export interface ProjectSummary {
  id: string;
  name: string;
  amount: number;
  budgetType: BudgetType;
  hasFlag: boolean;
  /** First (most severe) flag details — present when hasFlag=true */
  firstFlag?: { severity: FlagSeverity; label: string };
}

/** Budget split by expenditure type — 6 groups, sums to dept.budget */
export interface BudgetTypeBreakdown {
  personnel: number;  // งบบุคลากร
  operating: number;  // งบดำเนินงาน
  investment: number; // งบลงทุน
  subsidy: number;    // งบเงินอุดหนุน
  other: number;      // งบรายจ่ายอื่น
  central: number;    // งบกลาง
}

/** Department with expenditure-type breakdown for Sunburst level-2 drill-down */
export interface DepartmentWithProjects extends DepartmentListItem {
  budgetTypes: BudgetTypeBreakdown;
}

/** Ministry with full dept breakdown — used by Treemap and Sunburst */
export interface MinistryWithFullData extends MinistryListItem {
  departments: DepartmentWithProjects[];
}

export interface BudgetYearSummary {
  fiscalYear: string;
  totalBudget: number;
  ministryCount: number;
  projectCount: number;
  redFlagCount: number;
  ministries: MinistryListItem[];
  /** Full ministry + dept breakdown (with budget type amounts) for drill-down */
  ministriesWithDepts: MinistryWithFullData[];
}

export interface SearchResult {
  total: number;
  page: number;
  limit: number;
  stats: {
    totalAmount: number;
    redFlagCount: number;
    avgIncreasePct: number;
    newProjectCount: number;
    // Composition of the *current* search/filter results by budget type —
    // powers the category breakdown bar so users can see at a glance what
    // kind of spending their search/filter is surfacing.
    categoryBreakdown: { budgetType: BudgetType; amount: number; percentage: number }[];
    // Frequent keywords found in project names within the *current*
    // search/filter results — powers the "KeywordBudget" view.
    keywords: { keyword: string; count: number }[];
  };
  results: ProjectListItem[];
}

export interface SearchFilters {
  q?: string;
  ministries?: string[];
  budgetTypes?: BudgetType[];
  minAmount?: number;
  maxAmount?: number;
  status?: string[];
  year?: string;
  sort?: "amount_desc" | "amount_asc" | "change_desc" | "name_asc";
  page?: number;
  limit?: number;
}
