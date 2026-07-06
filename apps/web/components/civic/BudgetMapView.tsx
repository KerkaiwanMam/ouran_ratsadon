"use client";

import { useState, useMemo } from "react";
import Link from "next/link";
import { Flag, ChevronRight, Search, MapPin, Info, Trophy, Map as MapIcon } from "lucide-react";
import type { ProvinceData } from "@/lib/civic-cache";
// Single source of truth for the 77-province → region grouping (also used by
// the province extractor that builds the ProvinceData passed in here).
import { THAI_REGIONS as REGIONS } from "@/lib/thai-provinces";
import { formatBahtThai, formatPct } from "@/lib/format";

const REGION_COLORS = [
  { bg: "#7F77DD", light: "#EEE8FF" },
  { bg: "#059669", light: "#D1FAE5" },
  { bg: "#D97706", light: "#FEF3C7" },
  { bg: "#DC2626", light: "#FEE2E2" },
  { bg: "#0284C7", light: "#E0F2FE" },
];

interface Props {
  provinces: ProvinceData[];
  year: string;
}

export default function BudgetMapView({ provinces, year }: Props) {
  const [search, setSearch] = useState("");

  const provinceMap = useMemo(() => {
    const m = new Map<string, ProvinceData>();
    for (const p of provinces) m.set(p.province, p);
    return m;
  }, [provinces]);

  const unspecified = provinces.find((p) => p.province === "ไม่ระบุ");

  // Region aggregates from the per-province data.
  const regionStats = useMemo(
    () =>
      REGIONS.map((region, i) => {
        let budget = 0;
        let projectCount = 0;
        let redFlagCount = 0;
        let found = 0;
        for (const pName of region.provinces) {
          const pd = provinceMap.get(pName);
          if (pd) {
            budget += pd.budget;
            projectCount += pd.projectCount;
            redFlagCount += pd.redFlagCount;
            found += 1;
          }
        }
        return { ...region, budget, projectCount, redFlagCount, found, color: REGION_COLORS[i] };
      }),
    [provinceMap]
  );

  // "Mapped" = budget we could attribute to a province (excludes ไม่ระบุ). All
  // region shares are computed against this pool so the five regions sum to
  // ~100% — a meaningful proportion, unlike sharing against the national total
  // where the un-localised bucket dominates.
  const totalMapped = regionStats.reduce((s, r) => s + r.budget, 0);

  const rankedProvinces = useMemo(
    () =>
      provinces
        .filter((p) => p.province !== "ทั่วประเทศ" && p.province !== "ไม่ระบุ")
        .sort((a, b) => b.budget - a.budget),
    [provinces]
  );
  const topProvinceBudget = rankedProvinces[0]?.budget ?? 0;

  const searchResults = useMemo(() => {
    if (!search.trim()) return [];
    return rankedProvinces.filter((p) => p.province.includes(search.trim())).slice(0, 10);
  }, [rankedProvinces, search]);

  return (
    <div className="space-y-6">
      {/* Header — prominent title (req: "เน้นหัวข้อให้เด่น อ่านง่าย") */}
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div className="flex items-start gap-3">
          <span className="flex items-center justify-center w-10 h-10 rounded-xl bg-[#7F77DD]/10 text-[#7F77DD] shrink-0">
            <MapIcon size={20} />
          </span>
          <div>
            <h3 className="text-xl font-bold text-gray-900 dark:text-white leading-tight">
              งบประมาณรายจังหวัด
            </h3>
            <p className="text-sm text-gray-500 dark:text-gray-400 mt-0.5">
              ปีงบประมาณ {year} · งบที่ระบุพื้นที่ได้ {formatBahtThai(totalMapped)}
            </p>
          </div>
        </div>

        {/* Province search */}
        <div className="relative">
          <Search
            size={15}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none"
          />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="ค้นหาจังหวัด…"
            aria-label="ค้นหาจังหวัด"
            className="border border-gray-200 dark:border-gray-700 rounded-lg pl-9 pr-3 py-2 text-sm bg-white dark:bg-gray-900 text-gray-700 dark:text-gray-200 focus:outline-none focus:ring-2 focus:ring-[#7F77DD] w-52"
          />
        </div>
      </div>

      {/* Search results */}
      {searchResults.length > 0 && (
        <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl overflow-hidden">
          <div className="px-4 py-2 border-b border-gray-100 dark:border-gray-800 text-xs font-semibold text-gray-500 dark:text-gray-400">
            ผลการค้นหา ({searchResults.length} จังหวัด)
          </div>
          {searchResults.map((pd) => (
            <Link
              key={pd.province}
              href={`/province/${encodeURIComponent(pd.province)}?year=${year}`}
              className="flex items-center justify-between px-4 py-2.5 hover:bg-gray-50 dark:hover:bg-gray-800 border-b border-gray-100 dark:border-gray-800 last:border-0 transition-colors cursor-pointer group"
            >
              <span className="flex items-center gap-2 min-w-0">
                <MapPin size={14} className="text-[#7F77DD] shrink-0" />
                <span className="text-sm font-medium text-gray-800 dark:text-gray-200 truncate">
                  {pd.province}
                </span>
                <span className="text-xs text-gray-400 shrink-0">
                  {pd.projectCount.toLocaleString()} โครงการ
                </span>
                {pd.redFlagCount > 0 && (
                  <span className="inline-flex items-center gap-0.5 text-xs text-red-500 shrink-0">
                    <Flag size={11} /> {pd.redFlagCount}
                  </span>
                )}
              </span>
              <span className="flex items-center gap-1 shrink-0 ml-2">
                <span className="text-sm font-semibold text-[#7F77DD]">
                  {formatBahtThai(pd.budget)}
                </span>
                <ChevronRight
                  size={15}
                  className="text-gray-300 group-hover:text-[#7F77DD] transition-colors"
                />
              </span>
            </Link>
          ))}
        </div>
      )}

      {/* Beginner explainer — plain-Thai orientation for first-time visitors */}
      <div className="flex items-start gap-2.5 bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900/50 rounded-xl px-4 py-3 text-sm">
        <Info size={16} className="text-blue-500 shrink-0 mt-0.5" />
        <p className="text-blue-900 dark:text-blue-200 leading-relaxed">
          หน้านี้ตอบคำถาม <strong>&quot;เงินภาษีไปลงที่จังหวัดไหนบ้าง&quot;</strong> —
          ระบบอ่านชื่อจังหวัดจากรายละเอียดของแต่ละโครงการ กดที่ภูมิภาคหรือชื่อจังหวัด
          เพื่อไล่ดูลึกลงไปได้ถึงระดับโครงการ
        </p>
      </div>

      {/* Unspecified transparency banner */}
      {unspecified && (
        <div className="flex items-center justify-between bg-amber-50 dark:bg-amber-950/30 rounded-xl px-4 py-3 border border-amber-200 dark:border-amber-900/50">
          <p className="text-xs text-amber-800 dark:text-amber-300 leading-relaxed">
            <span className="font-semibold">งบที่ระบุพื้นที่ไม่ได้</span> (งบส่วนกลาง/บุคลากร/ทั่วประเทศ)
            <span className="ml-1 text-amber-600 dark:text-amber-400">
              {unspecified.projectCount.toLocaleString()} โครงการ
            </span>
          </p>
          <p className="text-sm font-bold text-amber-700 dark:text-amber-300 shrink-0 ml-3">
            {formatBahtThai(unspecified.budget)}
          </p>
        </div>
      )}

      {/* Region cards — each navigates to its region page */}
      <div>
        <div className="flex items-center gap-2.5 mb-3">
          <span className="w-1 h-5 rounded-full bg-[#7F77DD]" aria-hidden="true" />
          <h4 className="text-base font-bold text-gray-900 dark:text-white">
            ดูตามภูมิภาค
          </h4>
          <span className="text-xs text-gray-400">กดการ์ดเพื่อดูทุกจังหวัดในภูมิภาค</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {regionStats.map((region) => {
            const pct = totalMapped > 0 ? (region.budget / totalMapped) * 100 : 0;
            return (
              <Link
                key={region.name}
                href={`/region/${encodeURIComponent(region.name)}?year=${year}`}
                className="group rounded-2xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 overflow-hidden cursor-pointer transition-all duration-200 hover:shadow-lg hover:-translate-y-0.5 focus:outline-none focus:ring-2 focus:ring-[#7F77DD]/50"
              >
                {/* Coloured header band — white text keeps 4.5:1+ contrast */}
                <div className="px-4 py-3 text-white" style={{ backgroundColor: region.color.bg }}>
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-semibold text-sm">{region.name}</p>
                    {region.redFlagCount > 0 && (
                      <span className="inline-flex items-center gap-1 text-xs bg-black/20 rounded-full px-2 py-0.5 font-medium">
                        <Flag size={11} />
                        {region.redFlagCount.toLocaleString()}
                      </span>
                    )}
                  </div>
                  <p className="text-2xl font-bold mt-1 tabular-nums">
                    {formatBahtThai(region.budget)}
                  </p>
                </div>

                {/* Body — theme-aware, high contrast in both modes */}
                <div className="px-4 py-3">
                  <div className="flex items-center justify-between text-xs text-gray-500 dark:text-gray-400 mb-2">
                    <span>
                      {region.found}/{region.provinces.length} จังหวัด
                    </span>
                    <span>{region.projectCount.toLocaleString()} โครงการ</span>
                  </div>

                  {/* Proportion bar */}
                  <div
                    className="w-full bg-gray-100 dark:bg-gray-800 rounded-full h-2 overflow-hidden"
                    role="img"
                    aria-label={`สัดส่วน ${formatPct(pct)} ของงบที่ระบุพื้นที่`}
                  >
                    <div
                      className="h-full rounded-full transition-all duration-500"
                      style={{ width: `${Math.min(pct, 100)}%`, backgroundColor: region.color.bg }}
                    />
                  </div>
                  <div className="flex items-center justify-between mt-2">
                    <span className="text-xs font-semibold" style={{ color: region.color.bg }}>
                      {formatPct(pct)} ของงบที่ระบุพื้นที่
                    </span>
                    <span className="inline-flex items-center gap-0.5 text-xs font-medium text-gray-400 group-hover:text-[#7F77DD] transition-colors">
                      ดูทั้งหมด
                      <ChevronRight size={13} />
                    </span>
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      </div>

      {/* Top 10 provinces */}
      <div className="bg-white dark:bg-gray-900 rounded-2xl border border-gray-200 dark:border-gray-700 overflow-hidden">
        <div className="px-4 py-3.5 border-b border-gray-100 dark:border-gray-800 flex items-center gap-2.5">
          <span className="flex items-center justify-center w-8 h-8 rounded-lg bg-amber-100 dark:bg-amber-900/30 text-amber-600 dark:text-amber-400 shrink-0">
            <Trophy size={16} />
          </span>
          <div>
            <h4 className="text-base font-bold text-gray-900 dark:text-white leading-tight">
              10 จังหวัดที่ได้รับงบสูงสุด
            </h4>
            <p className="text-xs text-gray-400">% คือสัดส่วนจากงบทั้งหมดที่ระบุพื้นที่ได้ · กดชื่อจังหวัดเพื่อดูรายละเอียด</p>
          </div>
        </div>
        <div className="divide-y divide-gray-100 dark:divide-gray-800">
          {rankedProvinces.slice(0, 10).map((pd, i) => {
            // Share of the geo-located pool (comparable across provinces).
            const pct = totalMapped > 0 ? (pd.budget / totalMapped) * 100 : 0;
            // Bar is scaled to the #1 province so the ranking reads clearly even
            // when Bangkok dwarfs the rest.
            const barPct = topProvinceBudget > 0 ? (pd.budget / topProvinceBudget) * 100 : 0;
            return (
              <Link
                key={pd.province}
                href={`/province/${encodeURIComponent(pd.province)}?year=${year}`}
                className="px-4 py-3 flex items-center gap-3 hover:bg-gray-50 dark:hover:bg-gray-800/50 transition-colors cursor-pointer group"
              >
                <span className="text-xs font-semibold text-gray-400 w-5 text-right tabular-nums">
                  {i + 1}
                </span>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between mb-1.5 gap-2">
                    <span className="text-sm font-medium text-gray-700 dark:text-gray-200 truncate">
                      {pd.province}
                    </span>
                    <div className="flex items-center gap-2.5 shrink-0">
                      {pd.redFlagCount > 0 && (
                        <span className="inline-flex items-center gap-0.5 text-xs text-red-500">
                          <Flag size={11} /> {pd.redFlagCount}
                        </span>
                      )}
                      <span className="text-xs font-semibold text-gray-400 tabular-nums w-12 text-right">
                        {formatPct(pct)}
                      </span>
                      <span className="text-sm font-semibold text-[#7F77DD] tabular-nums">
                        {formatBahtThai(pd.budget)}
                      </span>
                      <ChevronRight
                        size={15}
                        className="text-gray-300 group-hover:text-[#7F77DD] transition-colors"
                      />
                    </div>
                  </div>
                  <div className="w-full bg-gray-100 dark:bg-gray-800 rounded-full h-1.5 overflow-hidden">
                    <div
                      className="h-full bg-[#7F77DD] rounded-full"
                      style={{ width: `${Math.max(barPct, 2)}%` }}
                    />
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      </div>
    </div>
  );
}
