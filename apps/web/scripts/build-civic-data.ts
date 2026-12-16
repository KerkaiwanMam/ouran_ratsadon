/**
 * Reproducible civic data build: raw source CSV → apps/web/data/budget-XXXX.json
 *
 *   npm run build:civic-data              # all years listed in SOURCES
 *   npm run build:civic-data -- 2569      # one year (prior year JSON must exist)
 *
 * Why this exists (docs/budget-tracking-plan.md, Phase A): the previous JSON
 * files could not be regenerated and summed multi-year obligation rows into
 * the annual total (~25% overstated). This script is the single, documented
 * way to produce the shipped files:
 *   1. parse the kaogeek/WeVis "Thailand's Budget" CSV (pipeline/raw/)
 *   2. build the tree with lib/civic-build.ts (current-year rows only;
 *      obligations kept in `commitments`; 5 official budget types)
 *   3. reconcile the total against data/control-totals.json
 *   4. enrich with red flags (lib/civic-red-flags.ts) using the prior year
 *   5. write compact JSON with build provenance (sha256, row counts)
 *
 * Runs on plain Node (`--experimental-strip-types`) — no bundler — so the two
 * lib modules it imports must keep type-only imports.
 */

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { buildCivicYear, isBlank, type EtlRow } from "../lib/civic-build.ts";
import { enrichWithRedFlags } from "../lib/civic-red-flags.ts";
import type { CivicBudgetYear, SourceStage } from "../types/civic.ts";

const WEB_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DATA_DIR = path.join(WEB_DIR, "data");
const RAW_DIR = path.resolve(WEB_DIR, "..", "..", "pipeline", "raw");

interface SourceSpec {
  file: string;
  stage: SourceStage;
  label: string;
}

/** Source of record per fiscal year. Download locations: pipeline/README.md. */
const SOURCES: Record<string, SourceSpec> = {
  "2567": {
    file: "budget-2567.csv",
    stage: "budget_document",
    label: "เอกสารงบประมาณ ปีงบประมาณ พ.ศ. 2567 (ชุดข้อมูล Thailand's Budget — kaogeek/WeVis)",
  },
  "2568": {
    file: "budget-2568.csv",
    stage: "draft_bill",
    label: "ร่าง พ.ร.บ. งบประมาณรายจ่ายประจำปีงบประมาณ พ.ศ. 2568 (ชุดข้อมูล Thailand's Budget — kaogeek/WeVis)",
  },
  "2569": {
    file: "budget-2569.csv",
    stage: "draft_bill",
    label: "ร่าง พ.ร.บ. งบประมาณรายจ่ายประจำปีงบประมาณ พ.ศ. 2569 (ชุดข้อมูล Thailand's Budget — kaogeek/WeVis, snapshot 2025-05-25)",
  },
};

// ── Minimal RFC 4180 CSV parser (quoted fields, "" escapes, CRLF, BOM) ──────
function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let i = text.charCodeAt(0) === 0xfeff ? 1 : 0;
  let inQuotes = false;
  for (; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else inQuotes = false;
      } else field += ch;
    } else if (ch === '"') inQuotes = true;
    else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += ch;
  }
  if (field !== "" || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

function toNumber(v: string | undefined): number | null {
  if (v === undefined) return null;
  const s = v.replace(/,/g, "").trim();
  if (!s || s === "-") return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

function readRows(csvPath: string): { rows: EtlRow[]; total: number; skipped: number } {
  const table = parseCsv(fs.readFileSync(csvPath, "utf-8"));
  const header = table[0].map((h) => h.trim());
  const col = (name: string) => header.indexOf(name);
  const idx = {
    refDoc: col("REF_DOC"),
    page: col("REF_PAGE_NO"),
    ministry: col("MINISTRY"),
    unit: col("BUDGETARY_UNIT"),
    plan: col("BUDGET_PLAN"),
    output: col("OUTPUT"),
    project: col("PROJECT"),
    lv1: col("CATEGORY_LV1"),
    lv2: col("CATEGORY_LV2"),
    lv3: col("CATEGORY_LV3"),
    item: col("ITEM_DESCRIPTION"),
    amount: col("AMOUNT"),
    fy: col("FISCAL_YEAR"),
    cross: col("CROSS_FUNC?"),
    obliged: col("OBLIGED?"),
  };
  for (const [k, v] of Object.entries(idx)) {
    if (v < 0 && !["page", "cross", "obliged"].includes(k)) {
      throw new Error(`${path.basename(csvPath)}: missing column for "${k}"`);
    }
  }

  const rows: EtlRow[] = [];
  let skipped = 0;
  for (let r = 1; r < table.length; r++) {
    const t = table[r];
    if (t.length === 1 && t[0] === "") continue; // trailing blank line
    const amount = toNumber(t[idx.amount]);
    const fy = toNumber(t[idx.fy]);
    const ministry = t[idx.ministry]?.trim();
    const unit = t[idx.unit]?.trim();
    if (amount === null || fy === null || !ministry || !unit) {
      skipped++;
      continue;
    }
    const opt = (i: number) => (i >= 0 && !isBlank(t[i]) ? t[i].trim() : null);
    rows.push({
      refDoc: t[idx.refDoc] ?? "",
      refPageNo: idx.page >= 0 ? (toNumber(t[idx.page]) ?? undefined) : undefined,
      ministry,
      budgetaryUnit: unit,
      budgetPlan: t[idx.plan]?.trim() ?? "",
      output: opt(idx.output),
      project: opt(idx.project),
      categoryLv1: opt(idx.lv1),
      categoryLv2: opt(idx.lv2),
      categoryLv3: opt(idx.lv3),
      itemDescription: opt(idx.item),
      fiscalYear: fy,
      amount,
      crossFunc: idx.cross >= 0 ? t[idx.cross] === "TRUE" : undefined,
      obliged: idx.obliged >= 0 ? t[idx.obliged] === "TRUE" : undefined,
    });
  }
  return { rows, total: table.length - 1, skipped };
}

function loadJson<T>(file: string): T | null {
  try {
    return JSON.parse(fs.readFileSync(file, "utf-8")) as T;
  } catch {
    return null;
  }
}

interface ControlTotals {
  years: Record<string, { total: number; stage: string; source: string }>;
}

function fmtB(n: number): string {
  return `${(n / 1e9).toLocaleString("en-US", { maximumFractionDigits: 1 })} พันล้าน`;
}

function buildYear(year: string, control: ControlTotals): CivicBudgetYear {
  const spec = SOURCES[year];
  if (!spec) throw new Error(`no source configured for ${year}`);
  const csvPath = path.join(RAW_DIR, spec.file);
  if (!fs.existsSync(csvPath)) {
    throw new Error(`missing ${csvPath} — it is tracked in git, see pipeline/README.md (Raw sources)`);
  }
  const sha256 = crypto.createHash("sha256").update(fs.readFileSync(csvPath)).digest("hex");
  const { rows, total, skipped } = readRows(csvPath);
  const fy = Number(year);
  const currentRows = rows.filter((r) => (r.fiscalYear < 2400 ? r.fiscalYear + 543 : r.fiscalYear) === fy).length;

  const previousData = loadJson<CivicBudgetYear>(path.join(DATA_DIR, `budget-${fy - 1}.json`));
  const ctl = control.years[year];
  const built = buildCivicYear(rows, {
    fiscalYear: fy,
    source: spec.label,
    sourceStage: spec.stage,
    previousData,
    control: ctl ? { total: ctl.total, source: ctl.source } : null,
  });
  built.metadata.build = {
    script: "apps/web/scripts/build-civic-data.ts",
    source_sha256: sha256,
    source_rows: total,
    current_year_rows: currentRows,
    other_year_rows: rows.length - currentRows,
  };

  const enriched = enrichWithRedFlags(built, previousData ? [built, previousData] : [built]);
  fs.writeFileSync(path.join(DATA_DIR, `budget-${year}.json`), JSON.stringify(enriched), "utf-8");

  const rec = enriched.metadata.reconciliation;
  let projects = 0;
  let flagged = 0;
  for (const m of enriched.ministries)
    for (const d of m.departments)
      for (const p of d.projects) {
        projects++;
        if (p.flags.length) flagged++;
      }
  console.log(
    [
      `▶ ${year}: rows ${total} (skipped ${skipped}) → current-year ${currentRows}, other-year ${rows.length - currentRows}`,
      `  total ${fmtB(enriched.total_budget)}` +
        (rec ? ` vs control ${fmtB(rec.control_total)} → ${rec.coverage_pct}% [${rec.status}]` : " (no control total)"),
      `  ${enriched.ministries.length} ministries · ${projects} projects · ${flagged} flagged (${((flagged / projects) * 100).toFixed(1)}%)`,
      `  types: ${Object.entries(enriched.metadata.type_totals ?? {})
        .map(([k, v]) => `${k} ${((v / enriched.total_budget) * 100).toFixed(1)}%`)
        .join(" · ")}`,
    ].join("\n")
  );
  return enriched;
}

const control = loadJson<ControlTotals>(path.join(DATA_DIR, "control-totals.json"));
if (!control) throw new Error("data/control-totals.json not found");

const requested = process.argv.slice(2).filter((a) => /^\d{4}$/.test(a));
const years = (requested.length ? requested : Object.keys(SOURCES)).sort();
for (const y of years) buildYear(y, control);
