import { notFound } from "next/navigation";
import Link from "next/link";
import { ChevronRight, Flag, Building2, X, PieChart, ListFilter, Info } from "lucide-react";
import {
  getBudgetYear,
  getAvailableYears,
  getProvinceData,
  getProvinceDetail,
} from "@/lib/civic-cache";
import { THAI_REGIONS } from "@/lib/thai-provinces";
import { formatBahtThai, formatPct } from "@/lib/format";
import type { BudgetType } from "@/types/civic";
import BudgetTypeDonut, { BUDGET_TYPE_META } from "./BudgetTypeDonut";

interface PageProps {
  params: Promise<{ name: string }>;
  searchParams: Promise<{ year?: string; type?: string; ministry?: string }>;
}

export async function generateMetadata({ params }: PageProps) {
  const { name: rawName } = await params;
  const name = decodeURIComponent(rawName);
  return { title: `งบประมาณจังหวัด${name} — ouran_ratsadon` };
}

/** Prominent section heading (req: "เน้นหัวข้อให้เด่น อ่านง่าย") — accent bar +
 *  icon + larger type, consistent across the province page. */
function SectionHeading({
  icon: Icon,
  title,
  subtitle,
}: {
  icon: React.ComponentType<{ size?: number; className?: string }>;
  title: string;
  subtitle?: string;
}) {
  return (
    <div className="flex items-start gap-3 mb-4">
      <span className="flex items-center justify-center w-9 h-9 rounded-lg bg-[#7F77DD]/10 text-[#7F77DD] shrink-0">
        <Icon size={18} />
      </span>
      <div>
        <h2 className="text-lg font-bold text-gray-900 dark:text-white leading-tight">{title}</h2>
        {subtitle && (
          <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">{subtitle}</p>
        )}
      </div>
    </div>
  );
}

export default async function ProvincePage({ params, searchParams }: PageProps) {
  const { name: rawName } = await params;
  const name = decodeURIComponent(rawName);
  const { year, type, ministry: ministryParam } = await searchParams;
  const latestYear = getAvailableYears().at(-1) ?? "2568";
  const resolvedYear = year ?? latestYear;

  const data = getBudgetYear(resolvedYear);
  if (!data) notFound();

  const detail = getProvinceDetail(data, name);
  if (!detail) notFound();

  const region = THAI_REGIONS.find((r) => r.provinces.includes(name));

  // Validate filters against real values (bad params → ignored, not 500).
  const typeFilter: BudgetType | null =
    type && type in BUDGET_TYPE_META ? (type as BudgetType) : null;
  const ministryFilter =
    ministryParam && detail.byMinistry.some((m) => m.ministryId === ministryParam)
      ? ministryParam
      : null;
  const ministryFilterName = ministryFilter
    ? detail.byMinistry.find((m) => m.ministryId === ministryFilter)!.ministryName
    : null;

  const filteredProjects = detail.topProjects.filter(
    (p) =>
      (!typeFilter || p.budgetType === typeFilter) &&
      (!ministryFilter || p.ministryId === ministryFilter)
  );
  const filterActive = !!(typeFilter || ministryFilter);

  // URL helpers that preserve the other filter when toggling one.
  const buildHref = (opts: { type?: BudgetType | null; ministry?: string | null }) => {
    const p = new URLSearchParams({ year: resolvedYear });
    const t = opts.type === undefined ? typeFilter : opts.type;
    const m = opts.ministry === undefined ? ministryFilter : opts.ministry;
    if (t) p.set("type", t);
    if (m) p.set("ministry", m);
    return `/province/${encodeURIComponent(name)}?${p.toString()}`;
  };

  // Share of the national geo-located pool.
  const totalMapped = getProvinceData(data)
    .filter((p) => p.province !== "ไม่ระบุ" && p.province !== "ทั่วประเทศ")
    .reduce((s, p) => s + p.budget, 0);
  const sharePct = totalMapped > 0 ? (detail.budget / totalMapped) * 100 : 0;

  const topMinistryBudget = detail.byMinistry[0]?.budget ?? 0;
  const topProjectBudget = filteredProjects[0]?.budget ?? 0;

  return (
    <div className="max-w-6xl mx-auto px-4 py-6">
      {/* Breadcrumb */}
      <nav className="flex items-center gap-1 text-sm text-gray-500 mb-4 flex-wrap">
        <Link href="/explore" className="hover:text-[#7F77DD] transition-colors">
          ภาพรวม
        </Link>
        <ChevronRight size={14} />
        <Link href={`/explore?year=${resolvedYear}`} className="hover:text-[#7F77DD] transition-colors">
          งบประมาณรายจังหวัด
        </Link>
        {region && (
          <>
            <ChevronRight size={14} />
            <Link
              href={`/region/${encodeURIComponent(region.name)}?year=${resolvedYear}`}
              className="hover:text-[#7F77DD] transition-colors"
            >
              {region.name}
            </Link>
          </>
        )}
        <ChevronRight size={14} />
        <span className="text-gray-700 dark:text-gray-300">{name}</span>
      </nav>

      {/* Header stats */}
      <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-2xl p-6 mb-4">
        <h1 className="text-2xl sm:text-3xl font-bold text-gray-900 dark:text-white">
          จังหวัด{name}
        </h1>
        <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
          ปีงบประมาณ {resolvedYear}
          {region ? ` · ${region.name}` : ""}
        </p>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mt-5">
          <Stat label="งบที่ระบุจังหวัดนี้" value={formatBahtThai(detail.budget)} accent />
          <Stat label="สัดส่วนของงบที่ระบุพื้นที่" value={formatPct(sharePct)} />
          <Stat label="จำนวนโครงการ" value={detail.projectCount.toLocaleString()} />
          <Stat
            label="โครงการติดธงแดง"
            value={detail.redFlagCount.toLocaleString()}
            danger={detail.redFlagCount > 0}
          />
        </div>
      </div>

      {/* Beginner-friendly explainer (req 3) */}
      <div className="flex items-start gap-2.5 bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900/50 rounded-xl px-4 py-3 mb-6 text-sm">
        <Info size={16} className="text-blue-500 shrink-0 mt-0.5" />
        <p className="text-blue-900 dark:text-blue-200 leading-relaxed">
          ตัวเลขในหน้านี้คือ <strong>งบประมาณที่ระบุชื่อจังหวัด{name}ไว้ในรายละเอียดโครงการ</strong>{" "}
          — งบส่วนกลางหรืองบเงินเดือนที่ไม่ผูกกับพื้นที่จะไม่นับรวม ลองกดที่ประเภทงบหรือกระทรวงด้านล่าง
          เพื่อกรองดูเฉพาะส่วนที่สนใจได้เลย
        </p>
      </div>

      {/* Budget-type mix — full-width row, clickable donut filter (req 6) */}
      <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-2xl p-5 mb-6">
        <SectionHeading
          icon={PieChart}
          title="งบถูกใช้กับอะไรบ้าง"
          subtitle="แบ่งตามประเภทงบประมาณ — กดที่ชิ้นกราฟหรือรายการเพื่อกรองโครงการด้านล่าง"
        />
        <BudgetTypeDonut
          data={detail.byBudgetType}
          activeType={typeFilter}
          year={resolvedYear}
          province={name}
          ministryParam={ministryFilter}
        />
      </div>

      {/* Ministry mix — full-width row, rows filter in place (req 5) */}
      <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-2xl p-5 mb-6">
        <SectionHeading
          icon={Building2}
          title="กระทรวงไหนใช้งบในจังหวัดนี้"
          subtitle="กดที่กระทรวงเพื่อกรองเฉพาะโครงการของกระทรวงนั้นในจังหวัดนี้"
        />
        <ul className="space-y-1.5">
          {detail.byMinistry.slice(0, 8).map((m) => {
            const pct = detail.budget > 0 ? (m.budget / detail.budget) * 100 : 0;
            const barPct = topMinistryBudget > 0 ? (m.budget / topMinistryBudget) * 100 : 0;
            const isActive = ministryFilter === m.ministryId;
            return (
              <li key={m.ministryId}>
                <Link
                  href={buildHref({ ministry: isActive ? null : m.ministryId })}
                  scroll={false}
                  aria-pressed={isActive}
                  className={`block rounded-xl px-3 py-2.5 border transition-colors cursor-pointer ${
                    isActive
                      ? "border-[#7F77DD] bg-purple-50 dark:bg-purple-900/20"
                      : "border-transparent hover:bg-gray-50 dark:hover:bg-gray-800"
                  }`}
                >
                  <div className="flex items-center justify-between mb-1.5 gap-2">
                    <span className="flex items-center gap-1.5 min-w-0">
                      <span className="text-sm font-medium text-gray-800 dark:text-gray-200 truncate">
                        {m.ministryName}
                      </span>
                      <span className="text-xs text-gray-400 shrink-0">
                        {m.projectCount.toLocaleString()} โครงการ
                      </span>
                      {isActive && (
                        <span className="text-xs text-[#7F77DD] font-medium shrink-0">
                          ● กำลังกรอง
                        </span>
                      )}
                    </span>
                    <span className="flex items-center gap-2.5 shrink-0">
                      <span className="text-xs text-gray-400 tabular-nums w-12 text-right">
                        {formatPct(pct)}
                      </span>
                      <span className="text-sm font-semibold text-gray-700 dark:text-gray-200 tabular-nums">
                        {formatBahtThai(m.budget)}
                      </span>
                    </span>
                  </div>
                  <div className="w-full bg-gray-100 dark:bg-gray-800 rounded-full h-1.5 overflow-hidden">
                    <div
                      className="h-full bg-[#7F77DD] rounded-full"
                      style={{ width: `${Math.max(barPct, 2)}%` }}
                    />
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      </div>

      {/* Projects — filtered by the controls above */}
      <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-2xl overflow-hidden">
        <div className="px-5 pt-5 pb-3 border-b border-gray-100 dark:border-gray-800">
          <SectionHeading
            icon={ListFilter}
            title={`โครงการในจังหวัด${name}`}
            subtitle={
              filterActive
                ? `กรองแล้วพบ ${filteredProjects.length.toLocaleString()} จาก ${detail.projectCount.toLocaleString()} โครงการ`
                : `${detail.projectCount.toLocaleString()} โครงการ เรียงตามงบที่ระบุจังหวัดนี้ · แสดงสูงสุด 30 อันดับ`
            }
          />
          {/* Active filter chips */}
          {filterActive && (
            <div className="flex items-center gap-2 flex-wrap pb-1">
              {typeFilter && (
                <Link
                  href={buildHref({ type: null })}
                  scroll={false}
                  className="inline-flex items-center gap-1.5 text-xs font-medium rounded-full pl-3 pr-2 py-1.5 border transition-colors cursor-pointer text-white hover:opacity-85"
                  style={{ backgroundColor: BUDGET_TYPE_META[typeFilter].color, borderColor: "transparent" }}
                >
                  {BUDGET_TYPE_META[typeFilter].label}
                  <X size={13} />
                </Link>
              )}
              {ministryFilter && ministryFilterName && (
                <Link
                  href={buildHref({ ministry: null })}
                  scroll={false}
                  className="inline-flex items-center gap-1.5 text-xs font-medium rounded-full pl-3 pr-2 py-1.5 bg-[#7F77DD] text-white hover:opacity-85 transition-opacity cursor-pointer"
                >
                  {ministryFilterName}
                  <X size={13} />
                </Link>
              )}
              <Link
                href={buildHref({ type: null, ministry: null })}
                scroll={false}
                className="text-xs text-gray-400 hover:text-[#7F77DD] transition-colors cursor-pointer"
              >
                ล้างตัวกรองทั้งหมด
              </Link>
            </div>
          )}
        </div>
        <div className="divide-y divide-gray-100 dark:divide-gray-800">
          {filteredProjects.length === 0 && (
            <p className="px-5 py-8 text-sm text-gray-400 text-center">
              ไม่พบโครงการตามตัวกรองนี้ —{" "}
              <Link
                href={buildHref({ type: null, ministry: null })}
                scroll={false}
                className="text-[#7F77DD] hover:underline"
              >
                ล้างตัวกรอง
              </Link>
            </p>
          )}
          {filteredProjects.slice(0, 30).map((p, i) => {
            const barPct = topProjectBudget > 0 ? (p.budget / topProjectBudget) * 100 : 0;
            // Fallback keeps the page alive if a future data upload carries a
            // budget_type outside the known enum.
            const typeMeta = BUDGET_TYPE_META[p.budgetType] ?? {
              label: "ไม่ระบุประเภท",
              color: "#94A3B8",
            };
            return (
              <Link
                key={p.id}
                href={`/project/${encodeURIComponent(p.id)}?year=${resolvedYear}&province=${encodeURIComponent(name)}`}
                className="px-5 py-3 flex items-start gap-3 hover:bg-gray-50 dark:hover:bg-gray-800/50 transition-colors cursor-pointer group"
              >
                <span className="text-xs font-semibold text-gray-400 w-5 text-right tabular-nums pt-0.5">
                  {i + 1}
                </span>
                <div className="flex-1 min-w-0">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-gray-800 dark:text-gray-200 truncate group-hover:text-[#7F77DD] transition-colors">
                        {p.name}
                      </p>
                      <p className="text-xs text-gray-400 truncate mt-0.5 flex items-center gap-1.5">
                        <span
                          className="inline-block w-1.5 h-1.5 rounded-full shrink-0"
                          style={{ backgroundColor: typeMeta.color }}
                          title={typeMeta.label}
                        />
                        {p.ministryName} · {p.departmentName}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {p.hasFlag && <Flag size={13} className="text-red-500" />}
                      <span className="text-sm font-semibold text-[#7F77DD] tabular-nums">
                        {formatBahtThai(p.budget)}
                      </span>
                      <ChevronRight
                        size={15}
                        className="text-gray-300 group-hover:text-[#7F77DD] transition-colors mt-0.5"
                      />
                    </div>
                  </div>
                  <div className="w-full bg-gray-100 dark:bg-gray-800 rounded-full h-1 overflow-hidden mt-1.5">
                    <div
                      className="h-full bg-[#7F77DD]/60 rounded-full"
                      style={{ width: `${Math.max(barPct, 1)}%` }}
                    />
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      </div>

      {/* Source */}
      <p className="text-xs text-gray-400 dark:text-gray-500 mt-6">
        แหล่งข้อมูล: {data.metadata.source} · งบที่แสดงคือส่วนที่ระบุ &quot;{name}&quot; ในรายละเอียดรายการของโครงการ
        — งบส่วนกลาง/บุคลากรที่ระบุพื้นที่ไม่ได้จะไม่ปรากฏที่นี่
      </p>
    </div>
  );
}

function Stat({
  label,
  value,
  accent,
  danger,
}: {
  label: string;
  value: string;
  accent?: boolean;
  danger?: boolean;
}) {
  return (
    <div>
      <p className="text-xs text-gray-500 dark:text-gray-400">{label}</p>
      <p
        className={`text-xl font-bold tabular-nums mt-0.5 ${
          danger ? "text-red-500" : accent ? "text-[#7F77DD]" : "text-gray-800 dark:text-gray-100"
        }`}
      >
        {value}
      </p>
    </div>
  );
}
