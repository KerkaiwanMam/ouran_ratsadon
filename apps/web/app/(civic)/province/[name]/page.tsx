import { notFound } from "next/navigation";
import Link from "next/link";
import { ChevronRight, Flag, Building2 } from "lucide-react";
import {
  getBudgetYear,
  getAvailableYears,
  getProvinceData,
  getProvinceDetail,
} from "@/lib/civic-cache";
import { THAI_REGIONS } from "@/lib/thai-provinces";
import { formatBahtThai, formatPct } from "@/lib/format";
import type { BudgetType } from "@/types/civic";

interface PageProps {
  params: Promise<{ name: string }>;
  searchParams: Promise<{ year?: string }>;
}

const BUDGET_TYPE_META: Record<BudgetType, { label: string; color: string }> = {
  personnel: { label: "งบบุคลากร", color: "#7F77DD" },
  operating: { label: "งบดำเนินงาน", color: "#059669" },
  investment: { label: "งบลงทุน", color: "#D97706" },
  other: { label: "งบอื่นๆ", color: "#64748B" },
};

export async function generateMetadata({ params }: PageProps) {
  const { name: rawName } = await params;
  const name = decodeURIComponent(rawName);
  return { title: `งบประมาณจังหวัด${name} — ouran_ratsadon` };
}

export default async function ProvincePage({ params, searchParams }: PageProps) {
  const { name: rawName } = await params;
  const name = decodeURIComponent(rawName);
  const { year } = await searchParams;
  const latestYear = getAvailableYears().at(-1) ?? "2568";
  const resolvedYear = year ?? latestYear;

  const data = getBudgetYear(resolvedYear);
  if (!data) notFound();

  const detail = getProvinceDetail(data, name);
  if (!detail) notFound();

  const region = THAI_REGIONS.find((r) => r.provinces.includes(name));

  // Share of the national geo-located pool.
  const totalMapped = getProvinceData(data)
    .filter((p) => p.province !== "ไม่ระบุ" && p.province !== "ทั่วประเทศ")
    .reduce((s, p) => s + p.budget, 0);
  const sharePct = totalMapped > 0 ? (detail.budget / totalMapped) * 100 : 0;

  const topMinistryBudget = detail.byMinistry[0]?.budget ?? 0;
  const topProjectBudget = detail.topProjects[0]?.budget ?? 0;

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
      <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-2xl p-6 mb-6">
        <h1 className="text-2xl font-bold text-gray-900 dark:text-white">จังหวัด{name}</h1>
        <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
          ปีงบประมาณ {resolvedYear}
          {region ? ` · ${region.name}` : ""} · งบที่ระบุพื้นที่จากรายละเอียดรายการ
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

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-6">
        {/* Budget-type breakdown */}
        <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-2xl p-5">
          <h2 className="text-sm font-semibold text-gray-700 dark:text-gray-200 mb-4">
            สัดส่วนตามประเภทงบประมาณ
          </h2>
          {/* Segmented bar */}
          <div className="flex w-full h-3 rounded-full overflow-hidden mb-4">
            {detail.byBudgetType.map((bt) => {
              const pct = detail.budget > 0 ? (bt.budget / detail.budget) * 100 : 0;
              return (
                <div
                  key={bt.type}
                  style={{ width: `${pct}%`, backgroundColor: BUDGET_TYPE_META[bt.type].color }}
                  title={`${BUDGET_TYPE_META[bt.type].label} ${formatPct(pct)}`}
                />
              );
            })}
          </div>
          <ul className="space-y-2.5">
            {detail.byBudgetType.map((bt) => {
              const pct = detail.budget > 0 ? (bt.budget / detail.budget) * 100 : 0;
              const meta = BUDGET_TYPE_META[bt.type];
              return (
                <li key={bt.type} className="flex items-center justify-between text-sm">
                  <span className="flex items-center gap-2">
                    <span
                      className="inline-block w-2.5 h-2.5 rounded-full"
                      style={{ backgroundColor: meta.color }}
                    />
                    <span className="text-gray-700 dark:text-gray-300">{meta.label}</span>
                  </span>
                  <span className="flex items-center gap-3">
                    <span className="text-xs text-gray-400 tabular-nums">{formatPct(pct)}</span>
                    <span className="font-semibold text-gray-700 dark:text-gray-200 tabular-nums">
                      {formatBahtThai(bt.budget)}
                    </span>
                  </span>
                </li>
              );
            })}
          </ul>
        </div>

        {/* Ministry breakdown */}
        <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-2xl p-5">
          <h2 className="text-sm font-semibold text-gray-700 dark:text-gray-200 mb-4">
            สัดส่วนตามกระทรวง (Top 6)
          </h2>
          <ul className="space-y-3">
            {detail.byMinistry.slice(0, 6).map((m) => {
              const pct = detail.budget > 0 ? (m.budget / detail.budget) * 100 : 0;
              const barPct = topMinistryBudget > 0 ? (m.budget / topMinistryBudget) * 100 : 0;
              return (
                <li key={m.ministryId}>
                  <Link
                    href={`/ministry/${m.ministryId}?year=${resolvedYear}`}
                    className="group block cursor-pointer"
                  >
                    <div className="flex items-center justify-between mb-1 gap-2">
                      <span className="flex items-center gap-1.5 min-w-0">
                        <Building2 size={13} className="text-gray-400 shrink-0" />
                        <span className="text-sm text-gray-700 dark:text-gray-300 truncate group-hover:text-[#7F77DD] transition-colors">
                          {m.ministryName}
                        </span>
                      </span>
                      <span className="flex items-center gap-2 shrink-0">
                        <span className="text-xs text-gray-400 tabular-nums">{formatPct(pct)}</span>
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
      </div>

      {/* Top projects */}
      <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-2xl overflow-hidden">
        <div className="px-5 py-3 border-b border-gray-100 dark:border-gray-800">
          <h2 className="text-sm font-semibold text-gray-700 dark:text-gray-200">
            โครงการในจังหวัด{name} ({detail.projectCount.toLocaleString()})
          </h2>
          <p className="text-xs text-gray-400 mt-0.5">เรียงตามงบที่ระบุจังหวัดนี้ · แสดงสูงสุด 30 อันดับ</p>
        </div>
        <div className="divide-y divide-gray-100 dark:divide-gray-800">
          {detail.topProjects.slice(0, 30).map((p, i) => {
            const barPct = topProjectBudget > 0 ? (p.budget / topProjectBudget) * 100 : 0;
            return (
              <Link
                key={p.id}
                href={`/project/${encodeURIComponent(p.id)}?year=${resolvedYear}`}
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
                      <p className="text-xs text-gray-400 truncate mt-0.5">
                        {p.ministryName} · {p.departmentName}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {p.hasFlag && (
                        <Flag size={13} className="text-red-500" />
                      )}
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
