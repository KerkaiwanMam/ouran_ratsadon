"use client";

import { useState } from "react";
import { Flag, ChevronRight, ChevronLeft, Lightbulb } from "lucide-react";
import type { MinistryWithFullData, BudgetTypeBreakdown } from "@/types/civic";
import { bahtWithExact, formatPct } from "@/lib/format";

// ─── Constants ────────────────────────────────────────────────────────────────

const TOP_N = 10;

const COLORS_MAIN = [
  "#7F77DD", "#EF9F27", "#1D9E75", "#E24B4A", "#3B82F6",
  "#F59E0B", "#10B981", "#EC4899", "#8B5CF6", "#06B6D4",
];
const COLOR_OTHER = "#94A3B8";

const BUDGET_TYPE_CONFIG: Record<
  keyof BudgetTypeBreakdown,
  { label: string; color: string }
> = {
  personnel: { label: "งบบุคลากร", color: "#7F77DD" },
  operating: { label: "งบดำเนินงาน", color: "#EF9F27" },
  investment: { label: "งบลงทุน", color: "#1D9E75" },
  other: { label: "รายจ่ายอื่น", color: "#94A3B8" },
};

// ─── Geometry helpers ─────────────────────────────────────────────────────────

function polarToCartesian(cx: number, cy: number, r: number, angle: number) {
  const a = (angle - 90) * (Math.PI / 180);
  return { x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) };
}

function arcPath(
  cx: number,
  cy: number,
  r: number,
  innerR: number,
  startAngle: number,
  endAngle: number
): string {
  const safeEnd = Math.min(endAngle, startAngle + 359.999);
  const o1 = polarToCartesian(cx, cy, r, startAngle);
  const o2 = polarToCartesian(cx, cy, r, safeEnd);
  const i1 = polarToCartesian(cx, cy, innerR, safeEnd);
  const i2 = polarToCartesian(cx, cy, innerR, startAngle);
  const large = safeEnd - startAngle > 180 ? 1 : 0;
  return [
    `M ${o1.x} ${o1.y}`,
    `A ${r} ${r} 0 ${large} 1 ${o2.x} ${o2.y}`,
    `L ${i1.x} ${i1.y}`,
    `A ${innerR} ${innerR} 0 ${large} 0 ${i2.x} ${i2.y}`,
    "Z",
  ].join(" ");
}

// ─── Sector model ─────────────────────────────────────────────────────────────

interface Sector {
  id: string;
  name: string;
  budget: number;
  percentage: number;
  startAngle: number;
  endAngle: number;
  color: string;
  isOther: boolean;
  otherCount?: number;
  redFlagCount: number;
  clickable: boolean;
}

interface SectorSource {
  id: string;
  name: string;
  budget: number;
  redFlagCount?: number;
  clickable?: boolean;
}

function buildSectors(items: SectorSource[], total: number): Sector[] {
  const sorted = [...items].sort((a, b) => b.budget - a.budget);
  const top = sorted.slice(0, TOP_N);
  const rest = sorted.slice(TOP_N);

  const display: Array<SectorSource & { isOther: boolean; otherCount?: number }> = [
    ...top.map((i) => ({ ...i, isOther: false })),
    ...(rest.length > 0
      ? [
          {
            id: "_others",
            name: `หน่วยงานอื่น ${rest.length} แห่ง`,
            budget: rest.reduce((s, r) => s + r.budget, 0),
            redFlagCount: rest.reduce((s, r) => s + (r.redFlagCount ?? 0), 0),
            isOther: true,
            otherCount: rest.length,
            clickable: false,
          },
        ]
      : []),
  ];

  let angle = 0;
  return display.map((item, i) => {
    const span = total > 0 ? (item.budget / total) * 360 : 0;
    const s: Sector = {
      id: item.id,
      name: item.name,
      budget: item.budget,
      percentage: total > 0 ? (item.budget / total) * 100 : 0,
      startAngle: angle,
      endAngle: angle + span,
      color: item.isOther ? COLOR_OTHER : COLORS_MAIN[i % COLORS_MAIN.length],
      isOther: item.isOther,
      otherCount: item.otherCount,
      redFlagCount: item.redFlagCount ?? 0,
      clickable: item.clickable !== false && !item.isOther,
    };
    angle += span;
    return s;
  });
}

// ─── Drill state ──────────────────────────────────────────────────────────────

type DrillPath =
  | { level: 0 }
  | { level: 1; ministryId: string }
  | { level: 2; ministryId: string; deptId: string };

// ─── Component ────────────────────────────────────────────────────────────────

interface Props {
  ministries: MinistryWithFullData[];
  year: string;
}

export default function SunburstChart({ ministries, year }: Props) {
  const [drill, setDrill] = useState<DrillPath>({ level: 0 });
  const [hovered, setHovered] = useState<string | null>(null);

  const cx = 200;
  const cy = 200;
  const outerR = 175;
  const innerR = 92;
  const svgSize = 400;

  // ── Build sectors for the current drill level ──
  let sectors: Sector[] = [];
  let centerTitle = "งบประมาณรวม";
  let centerAmount = ministries.reduce((s, m) => s + m.budget, 0);
  let legendLabel = "จัดอันดับตามกระทรวง";
  let unitWord = "กระทรวง";

  if (drill.level === 0) {
    sectors = buildSectors(
      ministries.map((m) => ({
        id: m.id,
        name: m.name,
        budget: m.budget,
        redFlagCount: m.redFlagCount,
        clickable: true,
      })),
      centerAmount
    );
  } else if (drill.level === 1) {
    const ministry = ministries.find((m) => m.id === drill.ministryId)!;
    centerAmount = ministry.budget;
    centerTitle = ministry.name;
    legendLabel = "จัดอันดับตามหน่วยงาน";
    unitWord = "หน่วยงาน";
    sectors = buildSectors(
      ministry.departments.map((d) => ({
        id: d.id,
        name: d.name,
        budget: d.budget,
        redFlagCount: d.redFlagCount,
        clickable: true,
      })),
      centerAmount
    );
  } else {
    const ministry = ministries.find((m) => m.id === drill.ministryId)!;
    const dept = ministry.departments.find((d) => d.id === drill.deptId)!;
    centerAmount = dept.budget;
    centerTitle = dept.name;
    legendLabel = "แบ่งตามประเภทค่าใช้จ่าย";
    unitWord = "ประเภท";
    const bt = dept.budgetTypes;
    const types = (Object.keys(BUDGET_TYPE_CONFIG) as Array<keyof BudgetTypeBreakdown>)
      .map((k) => ({ id: k, name: BUDGET_TYPE_CONFIG[k].label, budget: bt[k], color: BUDGET_TYPE_CONFIG[k].color }))
      .filter((t) => t.budget > 0)
      .sort((a, b) => b.budget - a.budget);
    let angle = 0;
    sectors = types.map((t) => {
      const span = centerAmount > 0 ? (t.budget / centerAmount) * 360 : 0;
      const s: Sector = {
        id: t.id,
        name: t.name,
        budget: t.budget,
        percentage: centerAmount > 0 ? (t.budget / centerAmount) * 100 : 0,
        startAngle: angle,
        endAngle: angle + span,
        color: t.color,
        isOther: false,
        redFlagCount: 0,
        clickable: false,
      };
      angle += span;
      return s;
    });
  }

  // ── Insight (plain-language takeaway) ──
  const realSectors = sectors.filter((s) => !s.isOther);
  const topSector = realSectors[0];
  const top3Pct = realSectors.slice(0, 3).reduce((s, x) => s + x.percentage, 0);

  // ── Handlers ──
  function handleSectorClick(sector: Sector) {
    if (!sector.clickable) return;
    if (drill.level === 0) setDrill({ level: 1, ministryId: sector.id });
    else if (drill.level === 1)
      setDrill({ level: 2, ministryId: drill.ministryId, deptId: sector.id });
  }
  function goBack() {
    if (drill.level === 2) setDrill({ level: 1, ministryId: drill.ministryId });
    else if (drill.level === 1) setDrill({ level: 0 });
    setHovered(null);
  }

  const activeSector = hovered ? sectors.find((s) => s.id === hovered) : null;
  const centerDisplayAmount = activeSector?.budget ?? centerAmount;
  const centerParts = bahtWithExact(centerDisplayAmount);
  const [centerNum, ...centerUnit] = centerParts.short.split(" ");

  // Breadcrumb
  const ministry1 =
    drill.level >= 1
      ? ministries.find((m) => m.id === (drill as { ministryId: string }).ministryId)
      : null;
  const dept1 =
    drill.level === 2
      ? ministry1?.departments.find((d) => d.id === (drill as { deptId: string }).deptId)
      : null;
  const crumbs = ["ทุกกระทรวง", ministry1?.name, dept1?.name].filter(Boolean) as string[];

  return (
    <div className="flex flex-col gap-4">
      {/* Back + breadcrumb */}
      {drill.level > 0 && (
        <div className="flex items-center gap-2 text-sm flex-wrap">
          <button
            onClick={goBack}
            className="inline-flex items-center gap-1 text-[#7F77DD] hover:underline cursor-pointer font-medium"
          >
            <ChevronLeft size={15} />
            ย้อนกลับ
          </button>
          <span className="text-gray-300 dark:text-gray-600">|</span>
          {crumbs.map((label, i) => (
            <span key={i} className="flex items-center gap-2">
              {i > 0 && <ChevronRight size={13} className="text-gray-300 dark:text-gray-600" />}
              <span
                className={
                  i === crumbs.length - 1
                    ? "font-semibold text-gray-800 dark:text-gray-100"
                    : "text-gray-500 dark:text-gray-400"
                }
              >
                {label}
              </span>
            </span>
          ))}
        </div>
      )}

      {/* Plain-language insight — helps the public read the chart at a glance */}
      {topSector && drill.level < 2 && (
        <div className="flex items-start gap-2.5 bg-[#7F77DD]/5 dark:bg-[#7F77DD]/10 border border-[#7F77DD]/20 rounded-xl px-4 py-3">
          <Lightbulb size={17} className="text-[#7F77DD] shrink-0 mt-0.5" />
          <p className="text-sm text-gray-700 dark:text-gray-200 leading-relaxed">
            {drill.level === 0 ? "กระทรวง" : "หน่วยงาน"}ที่ได้งบมากที่สุดคือ{" "}
            <strong className="text-gray-900 dark:text-white">{topSector.name}</strong>{" "}
            ได้ <strong className="text-[#7F77DD]">{bahtWithExact(topSector.budget).short}</strong>{" "}
            ({formatPct(topSector.percentage)})
            {realSectors.length >= 3 && (
              <>
                {" "}· 3 อันดับแรกรวมกัน{" "}
                <strong className="text-gray-900 dark:text-white">{formatPct(top3Pct)}</strong>{" "}
                ของงบทั้งหมด
              </>
            )}
          </p>
        </div>
      )}

      <div className="flex flex-col lg:flex-row items-start gap-8">
        {/* ── Donut ── */}
        <div className="relative shrink-0 mx-auto lg:mx-0">
          <svg
            width={svgSize}
            height={svgSize}
            viewBox={`0 0 ${svgSize} ${svgSize}`}
            className="max-w-full h-auto"
            style={{ width: "min(400px, 80vw)" }}
            aria-label={`สัดส่วนงบประมาณ ปีงบประมาณ ${year}`}
          >
            {sectors.map((s) => {
              const path = arcPath(cx, cy, outerR, innerR, s.startAngle, s.endAngle);
              const isHov = hovered === s.id;
              const span = s.endAngle - s.startAngle;
              const midAngle = (s.startAngle + s.endAngle) / 2;
              const lp = polarToCartesian(cx, cy, (outerR + innerR) / 2, midAngle);
              return (
                <g
                  key={s.id}
                  style={{
                    transform: isHov && s.clickable ? "scale(1.03)" : "none",
                    transformOrigin: `${cx}px ${cy}px`,
                    transition: "transform 0.12s ease-out",
                  }}
                >
                  <title>{`${s.name}: ${bahtWithExact(s.budget).short} (${formatPct(s.percentage)})`}</title>
                  <path
                    d={path}
                    fill={s.color}
                    opacity={hovered && !isHov ? 0.5 : 1}
                    stroke="white"
                    strokeWidth={2}
                    className={s.clickable ? "cursor-pointer" : "cursor-default"}
                    onMouseEnter={() => setHovered(s.id)}
                    onMouseLeave={() => setHovered(null)}
                    onClick={() => handleSectorClick(s)}
                    style={{ transition: "opacity 0.12s" }}
                  />
                  {/* Direct % label only on large slices (≥ ~5%) to reduce clutter */}
                  {span > 18 && (
                    <text
                      x={lp.x}
                      y={lp.y}
                      textAnchor="middle"
                      dominantBaseline="middle"
                      fontSize={span > 40 ? "13" : "11"}
                      fill="white"
                      fontWeight="700"
                      className="pointer-events-none select-none"
                    >
                      {s.percentage.toFixed(0)}%
                    </text>
                  )}
                </g>
              );
            })}

            {/* Center: total (or hovered slice) */}
            <text x={cx} y={cy - 24} textAnchor="middle" fontSize="11" fill="#9CA3AF" className="select-none">
              {activeSector
                ? activeSector.name.length > 16
                  ? activeSector.name.slice(0, 15) + "…"
                  : activeSector.name
                : centerTitle.length > 16
                ? centerTitle.slice(0, 15) + "…"
                : centerTitle}
            </text>
            <text
              x={cx}
              y={cy + 4}
              textAnchor="middle"
              fontSize="30"
              fontWeight="800"
              fill="#111827"
              className="select-none dark:fill-white"
            >
              {centerNum}
            </text>
            <text x={cx} y={cy + 26} textAnchor="middle" fontSize="13" fill="#6B7280" className="select-none">
              {centerUnit.join(" ")}
            </text>
            <text x={cx} y={cy + 46} textAnchor="middle" fontSize="11" fill="#7F77DD" fontWeight="600" className="select-none">
              {activeSector
                ? `${formatPct(activeSector.percentage)} ของทั้งหมด`
                : `${realSectors.length}${sectors.length > realSectors.length ? "+" : ""} ${unitWord}`}
            </text>
          </svg>
        </div>

        {/* ── Ranked legend (no bars, full names, real amounts) ── */}
        <div className="flex-1 min-w-0 w-full">
          <div className="flex items-baseline justify-between gap-2 mb-2">
            <p className="text-sm font-bold text-gray-900 dark:text-white">{legendLabel}</p>
            <p className="text-xs text-gray-400">งบ · สัดส่วน</p>
          </div>

          <div className="divide-y divide-gray-100 dark:divide-gray-800 max-h-[420px] overflow-y-auto -mr-1 pr-1">
            {sectors.map((s, i) => {
              const isHov = hovered === s.id;
              const amount = bahtWithExact(s.budget);
              return (
                <button
                  key={s.id}
                  onClick={() => handleSectorClick(s)}
                  onMouseEnter={() => setHovered(s.id)}
                  onMouseLeave={() => setHovered(null)}
                  disabled={!s.clickable}
                  title={`${s.name} — ${amount.full} (${formatPct(s.percentage)})`}
                  className={`w-full flex items-center gap-3 px-2 py-2.5 rounded-lg text-left transition-colors ${
                    isHov ? "bg-gray-100 dark:bg-gray-800" : "hover:bg-gray-50 dark:hover:bg-gray-800/50"
                  } ${s.clickable ? "cursor-pointer" : "cursor-default"}`}
                >
                  {/* Rank */}
                  <span className="text-sm font-semibold text-gray-400 dark:text-gray-500 tabular-nums w-5 text-right shrink-0">
                    {s.isOther ? "" : i + 1}
                  </span>
                  {/* Colour dot */}
                  <span className="w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: s.color }} />
                  {/* Full name (no abbreviation, wraps) */}
                  <span className="flex-1 min-w-0">
                    <span className="block text-sm text-gray-800 dark:text-gray-100 leading-snug">
                      {s.name}
                    </span>
                    {s.redFlagCount > 0 && (
                      <span className="inline-flex items-center gap-1 text-xs text-red-500 mt-0.5">
                        <Flag size={11} />
                        {s.redFlagCount.toLocaleString()} โครงการติดธงแดง
                      </span>
                    )}
                  </span>
                  {/* Amount + percentage */}
                  <span className="text-right shrink-0">
                    <span className="block text-sm font-bold text-gray-900 dark:text-white tabular-nums">
                      {amount.short}
                    </span>
                    <span className="block text-xs text-gray-400 tabular-nums">
                      {formatPct(s.percentage)}
                    </span>
                  </span>
                  {/* Drill chevron */}
                  {s.clickable ? (
                    <ChevronRight size={16} className="text-gray-300 dark:text-gray-600 shrink-0" />
                  ) : (
                    <span className="w-4 shrink-0" />
                  )}
                </button>
              );
            })}
          </div>

          <p className="text-xs text-gray-400 dark:text-gray-500 mt-3">
            {drill.level < 2
              ? "คลิกที่วงแหวนหรือรายชื่อเพื่อเจาะดูหน่วยงานในสังกัด"
              : "นี่คือระดับล่างสุด — แบ่งตามประเภทค่าใช้จ่าย"}
          </p>
        </div>
      </div>
    </div>
  );
}
