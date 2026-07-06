import { notFound } from "next/navigation";
import Link from "next/link";
import { ChevronRight, Flag, MapPin } from "lucide-react";
import { getBudgetYear, getAvailableYears, getProvinceData } from "@/lib/civic-cache";
import { THAI_REGIONS } from "@/lib/thai-provinces";
import { formatBahtThai, formatPct } from "@/lib/format";

interface PageProps {
  params: Promise<{ name: string }>;
  searchParams: Promise<{ year?: string }>;
}

export async function generateMetadata({ params }: PageProps) {
  const { name: rawName } = await params;
  const name = decodeURIComponent(rawName);
  return { title: `งบประมาณ${name} — ouran_ratsadon` };
}

export default async function RegionPage({ params, searchParams }: PageProps) {
  const { name: rawName } = await params;
  const name = decodeURIComponent(rawName);
  const { year } = await searchParams;
  const latestYear = getAvailableYears().at(-1) ?? "2568";
  const resolvedYear = year ?? latestYear;

  const region = THAI_REGIONS.find((r) => r.name === name);
  if (!region) notFound();

  const data = getBudgetYear(resolvedYear);
  if (!data) notFound();

  const allProvinces = getProvinceData(data);
  const byName = new Map(allProvinces.map((p) => [p.province, p]));

  // All provinces in this region, with data (0 when none), sorted by budget desc.
  const rows = region.provinces
    .map((pName) => byName.get(pName) ?? { province: pName, budget: 0, projectCount: 0, redFlagCount: 0 })
    .sort((a, b) => b.budget - a.budget);

  const totalMapped = allProvinces
    .filter((p) => p.province !== "ไม่ระบุ" && p.province !== "ทั่วประเทศ")
    .reduce((s, p) => s + p.budget, 0);
  const regionBudget = rows.reduce((s, r) => s + r.budget, 0);
  const regionProjects = rows.reduce((s, r) => s + r.projectCount, 0);
  const regionFlags = rows.reduce((s, r) => s + r.redFlagCount, 0);
  const withData = rows.filter((r) => r.budget > 0).length;
  const topBudget = rows[0]?.budget ?? 0;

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
        <ChevronRight size={14} />
        <span className="text-gray-700 dark:text-gray-300">{region.name}</span>
      </nav>

      {/* Region header */}
      <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-2xl p-6 mb-6">
        <h1 className="text-2xl font-bold text-gray-900 dark:text-white">{region.name}</h1>
        <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
          ปีงบประมาณ {resolvedYear} · พบข้อมูล {withData}/{region.provinces.length} จังหวัด
        </p>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mt-5">
          <Stat label="งบรวมในภูมิภาค" value={formatBahtThai(regionBudget)} accent />
          <Stat
            label="สัดส่วนของงบที่ระบุพื้นที่"
            value={formatPct(totalMapped > 0 ? (regionBudget / totalMapped) * 100 : 0)}
          />
          <Stat label="จำนวนโครงการ" value={regionProjects.toLocaleString()} />
          <Stat label="โครงการติดธงแดง" value={regionFlags.toLocaleString()} danger={regionFlags > 0} />
        </div>
      </div>

      {/* Province grid */}
      <div className="flex items-center gap-2.5 mb-3">
        <span className="w-1 h-5 rounded-full bg-[#7F77DD]" aria-hidden="true" />
        <h2 className="text-base font-bold text-gray-900 dark:text-white">
          จังหวัดในภูมิภาค ({region.provinces.length})
        </h2>
        <span className="text-xs text-gray-400">กดจังหวัดเพื่อดูโครงการและสัดส่วนงบ</span>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {rows.map((pd, i) => {
          const share = regionBudget > 0 ? (pd.budget / regionBudget) * 100 : 0;
          const barPct = topBudget > 0 ? (pd.budget / topBudget) * 100 : 0;
          const hasData = pd.budget > 0;
          const card = (
            <>
              <div className="flex items-center justify-between gap-2 mb-2">
                <span className="flex items-center gap-1.5 min-w-0">
                  <span className="text-xs font-semibold text-gray-400 tabular-nums">{i + 1}</span>
                  <MapPin size={14} className={hasData ? "text-[#7F77DD]" : "text-gray-300"} />
                  <span className="text-sm font-semibold text-gray-800 dark:text-gray-100 truncate">
                    {pd.province}
                  </span>
                </span>
                {pd.redFlagCount > 0 && (
                  <span className="inline-flex items-center gap-0.5 text-xs text-red-500 shrink-0">
                    <Flag size={11} /> {pd.redFlagCount}
                  </span>
                )}
              </div>
              {hasData ? (
                <>
                  <div className="flex items-baseline justify-between mb-2">
                    <span className="text-lg font-bold text-[#7F77DD] tabular-nums">
                      {formatBahtThai(pd.budget)}
                    </span>
                    <span className="text-xs text-gray-400">
                      {pd.projectCount.toLocaleString()} โครงการ
                    </span>
                  </div>
                  <div className="w-full bg-gray-100 dark:bg-gray-800 rounded-full h-1.5 overflow-hidden">
                    <div
                      className="h-full bg-[#7F77DD] rounded-full"
                      style={{ width: `${Math.max(barPct, 2)}%` }}
                    />
                  </div>
                  <p className="text-xs text-gray-400 mt-1.5">{formatPct(share)} ของภูมิภาค</p>
                </>
              ) : (
                <p className="text-xs text-gray-400 dark:text-gray-500 py-2">
                  ไม่พบงบที่ระบุจังหวัดนี้
                </p>
              )}
            </>
          );

          return hasData ? (
            <Link
              key={pd.province}
              href={`/province/${encodeURIComponent(pd.province)}?year=${resolvedYear}`}
              className="group bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl p-4 transition-all duration-200 hover:shadow-md hover:border-[#7F77DD]/40 cursor-pointer"
            >
              {card}
            </Link>
          ) : (
            <div
              key={pd.province}
              className="bg-gray-50 dark:bg-gray-900/50 border border-dashed border-gray-200 dark:border-gray-800 rounded-xl p-4"
            >
              {card}
            </div>
          );
        })}
      </div>

      {/* Source */}
      <p className="text-xs text-gray-400 dark:text-gray-500 mt-6">
        แหล่งข้อมูล: {data.metadata.source} · งบระบุจังหวัดจากการวิเคราะห์รายละเอียดรายการ (บางส่วนของงบเป็นงบส่วนกลางที่ระบุพื้นที่ไม่ได้)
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
          danger
            ? "text-red-500"
            : accent
            ? "text-[#7F77DD]"
            : "text-gray-800 dark:text-gray-100"
        }`}
      >
        {value}
      </p>
    </div>
  );
}
