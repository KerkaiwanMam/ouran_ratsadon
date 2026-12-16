"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  TrendingUp,
  TrendingDown,
  ArrowUpRight,
  ArrowDownRight,
  Minus,
  Info,
  ChevronRight,
} from "lucide-react";
import { bahtWithExact, formatPct } from "@/lib/format";
// Type-only import — erased at build time so this client component never pulls
// the server-only budget-analysis / civic-cache (fs) chain into the bundle.
import type { BudgetTypeAnalysis, BudgetTypeKey, Mover } from "@/lib/budget-analysis";
import { BUDGET_TYPE_LABELS, BUDGET_TYPE_COLORS, BUDGET_TYPE_DESCRIPTIONS } from "@/lib/budget-types";

// Display order: biggest "what the money builds/funds" groups first.
// (lib/budget-types is client-safe — type-only imports, no fs chain.)
const BUDGET_TYPE_ORDER: BudgetTypeKey[] = ["investment", "subsidy", "operating", "personnel", "other", "central"];

// Plain-language meta so a first-time visitor understands each budget type.
const TYPE_META = Object.fromEntries(
  BUDGET_TYPE_ORDER.map((t) => [
    t,
    { label: BUDGET_TYPE_LABELS[t], color: BUDGET_TYPE_COLORS[t], plain: BUDGET_TYPE_DESCRIPTIONS[t] },
  ])
) as Record<BudgetTypeKey, { label: string; color: string; plain: string }>;

function ChangeBadge({ pct, isNew }: { pct: number | null; isNew?: boolean }) {
  if (isNew || pct === null) {
    return (
      <span className="inline-flex items-center gap-0.5 text-xs font-semibold text-sky-600 dark:text-sky-400">
        ใหม่
      </span>
    );
  }
  const up = pct >= 0;
  const Icon = pct > 0.05 ? ArrowUpRight : pct < -0.05 ? ArrowDownRight : Minus;
  return (
    <span
      className={`inline-flex items-center gap-0.5 text-xs font-semibold ${
        pct > 0.05
          ? "text-emerald-600 dark:text-emerald-400"
          : pct < -0.05
          ? "text-rose-600 dark:text-rose-400"
          : "text-gray-400"
      }`}
    >
      <Icon size={13} />
      {up ? "+" : ""}
      {pct.toFixed(1)}%
    </span>
  );
}

export default function BudgetInsights({
  analysis,
  coveragePct = null,
}: {
  analysis: BudgetTypeAnalysis;
  /** Set when the current year's line items don't reach the enacted total —
   *  YoY drops are then partly missing data, not real cuts. */
  coveragePct?: number | null;
}) {
  const { currentYear, prevYear, grandTotalCurrent, typeTotals, ministries, movers } = analysis;

  const [dimension, setDimension] = useState<"ministry" | "department">("ministry");
  const [typeFilter, setTypeFilter] = useState<BudgetTypeKey | "all">("all");

  const grandChangePct =
    analysis.grandTotalPrev > 0
      ? ((grandTotalCurrent - analysis.grandTotalPrev) / analysis.grandTotalPrev) * 100
      : null;

  const moverSet = movers[dimension];

  // Table rows depend on the selected budget-type filter.
  const tableRows = useMemo(() => {
    if (typeFilter === "all") {
      return ministries.map((m) => ({
        id: m.id,
        name: m.name,
        amount: m.total,
        changePct: m.totalChangePct,
        prev: m.prevTotal,
        share: grandTotalCurrent > 0 ? (m.total / grandTotalCurrent) * 100 : 0,
        redFlagCount: m.redFlagCount,
      }));
    }
    const typeTotal = typeTotals[typeFilter].current;
    return ministries
      .map((m) => {
        const t = m.byType[typeFilter];
        return {
          id: m.id,
          name: m.name,
          amount: t.current,
          changePct: t.changePct,
          prev: t.prev,
          share: typeTotal > 0 ? (t.current / typeTotal) * 100 : 0,
          redFlagCount: m.redFlagCount,
        };
      })
      .filter((r) => r.amount > 0)
      .sort((a, b) => b.amount - a.amount);
  }, [typeFilter, ministries, typeTotals, grandTotalCurrent]);

  const topShare = tableRows[0]?.amount ?? 0;

  return (
    <div className="space-y-10">
      {/* ── Intro ── */}
      <div className="text-center max-w-2xl mx-auto">
        <h2 className="text-2xl md:text-3xl font-bold text-gray-900 dark:text-white">
          งบประมาณปีนี้เปลี่ยนไปอย่างไร
        </h2>
        <p className="mt-2 text-sm text-gray-500 dark:text-gray-400 leading-relaxed">
          เทียบปีงบประมาณ {currentYear} กับ {prevYear ?? "—"} — ดูว่าเงินภาษีถูกจัดสรรไปกับอะไร
          กระทรวงไหนได้เพิ่ม กระทรวงไหนถูกลด แบบอ่านเข้าใจง่ายในที่เดียว
        </p>
      </div>

      {/* ── 1. Per-type YoY overview ── */}
      <div>
        <div className="flex items-center gap-2.5 mb-4">
          <span className="w-1 h-5 rounded-full bg-[#7F77DD]" aria-hidden="true" />
          <h3 className="text-base font-bold text-gray-900 dark:text-white">
            งบแบ่งเป็น {BUDGET_TYPE_ORDER.length} กลุ่ม — เทียบกับปีก่อน
          </h3>
        </div>
        {coveragePct !== null && (
          <p
            role="note"
            className="mb-4 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-700/40 dark:bg-amber-900/10 dark:text-amber-200"
          >
            <Info size={14} className="mt-0.5 shrink-0 text-amber-500" aria-hidden="true" />
            ข้อมูลรายโครงการปี {currentYear} ครอบคลุม {coveragePct.toFixed(1)}% ของวงเงินตาม พ.ร.บ. — ตัวเลขที่ &quot;ลดลง&quot;
            บางส่วนมาจากรายการที่ยังไม่อยู่ในชุดข้อมูล (เช่น เงินทุนหมุนเวียน) ไม่ใช่การตัดงบจริงทั้งหมด
          </p>
        )}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {BUDGET_TYPE_ORDER.map((t) => {
            const stat = typeTotals[t];
            const meta = TYPE_META[t];
            const share = grandTotalCurrent > 0 ? (stat.current / grandTotalCurrent) * 100 : 0;
            const amount = bahtWithExact(stat.current);
            return (
              <div
                key={t}
                className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-2xl p-5"
              >
                <div className="flex items-center justify-between mb-1">
                  <span className="flex items-center gap-2">
                    <span
                      className="w-3 h-3 rounded-full"
                      style={{ backgroundColor: meta.color }}
                    />
                    <span className="text-sm font-semibold text-gray-700 dark:text-gray-200">
                      {meta.label}
                    </span>
                  </span>
                  <ChangeBadge pct={stat.changePct} />
                </div>
                <p className="text-2xl font-bold text-gray-900 dark:text-white tabular-nums">
                  {amount.short}
                </p>
                <p className="text-xs text-gray-400 tabular-nums">{amount.full}</p>
                <div className="mt-3">
                  <div className="w-full h-1.5 rounded-full bg-gray-100 dark:bg-gray-800 overflow-hidden">
                    <div
                      className="h-full rounded-full"
                      style={{ width: `${Math.max(share, 1)}%`, backgroundColor: meta.color }}
                    />
                  </div>
                  <p className="mt-1.5 text-xs text-gray-500 dark:text-gray-400">
                    {formatPct(share)} ของงบทั้งหมด
                  </p>
                </div>
                <p className="mt-3 text-xs text-gray-400 dark:text-gray-500 leading-relaxed border-t border-gray-100 dark:border-gray-800 pt-2.5">
                  {meta.plain}
                </p>
              </div>
            );
          })}
        </div>
        <p className="mt-3 text-xs text-gray-400 dark:text-gray-500 flex items-center gap-1.5">
          <Info size={13} />
          งบรวมทั้งประเทศ {bahtWithExact(grandTotalCurrent).short}
          {grandChangePct !== null && (
            <>
              {" "}
              — {grandChangePct >= 0 ? "เพิ่มขึ้น" : "ลดลง"} {Math.abs(grandChangePct).toFixed(1)}%
              จากปี {prevYear}
            </>
          )}
        </p>
      </div>

      {/* ── 2. Movers (increase / decrease), toggle ministry ↔ department ── */}
      <div>
        <div className="flex items-center justify-between gap-3 flex-wrap mb-4">
          <div className="flex items-center gap-2.5">
            <span className="w-1 h-5 rounded-full bg-[#7F77DD]" aria-hidden="true" />
            <h3 className="text-base font-bold text-gray-900 dark:text-white">
              ใครได้งบเพิ่ม ใครถูกลด
            </h3>
          </div>
          {/* Dimension toggle */}
          <div className="inline-flex rounded-lg bg-gray-100 dark:bg-gray-800 p-0.5 text-sm">
            {([
              ["ministry", "รายกระทรวง"],
              ["department", "รายหน่วยงาน"],
            ] as const).map(([val, label]) => (
              <button
                key={val}
                onClick={() => setDimension(val)}
                className={`px-3.5 py-1.5 rounded-md font-medium transition-colors cursor-pointer ${
                  dimension === val
                    ? "bg-white dark:bg-gray-700 text-gray-900 dark:text-white shadow-sm"
                    : "text-gray-500 hover:text-gray-700 dark:hover:text-gray-300"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <MoverList
            title="งบเพิ่มขึ้นมากที่สุด"
            tone="up"
            rows={moverSet.up}
            year={currentYear}
          />
          <MoverList
            title="งบลดลงมากที่สุด"
            tone="down"
            rows={moverSet.down}
            year={currentYear}
          />
        </div>
        {(moverSet.appearedCount > 0 || moverSet.disappearedCount > 0) && (
          <p className="mt-3 text-xs text-gray-400 dark:text-gray-500 flex items-start gap-1.5">
            <Info size={13} className="shrink-0 mt-0.5" />
            <span>
              เทียบเฉพาะ{dimension === "ministry" ? "กระทรวง" : "หน่วยงาน"}ที่มีทั้งสองปี ·
              ปรากฏใหม่ปีนี้ {moverSet.appearedCount.toLocaleString()} · ไม่พบในปีนี้{" "}
              {moverSet.disappearedCount.toLocaleString()} — บางส่วนอาจเกิดจากการเปลี่ยนชื่อหน่วยงาน
              จึงไม่นับเป็นงบเพิ่ม/ลด
            </span>
          </p>
        )}
      </div>

      {/* ── 3. Filterable per-type table ── */}
      <div>
        <div className="flex items-center gap-2.5 mb-1">
          <span className="w-1 h-5 rounded-full bg-[#7F77DD]" aria-hidden="true" />
          <h3 className="text-base font-bold text-gray-900 dark:text-white">
            เจาะดูงบแต่ละประเภทว่าไปที่กระทรวงไหน
          </h3>
        </div>
        <p className="text-xs text-gray-500 dark:text-gray-400 mb-3 ml-3.5">
          เลือกประเภทงบ แล้วดูว่าแต่ละกระทรวงได้เท่าไร คิดเป็นสัดส่วนเท่าไรของงบประเภทนั้น
          และเปลี่ยนจากปีก่อนกี่%
        </p>

        {/* Type filter chips */}
        <div className="flex flex-wrap gap-2 mb-3">
          <FilterChip
            label="ทั้งหมด"
            active={typeFilter === "all"}
            onClick={() => setTypeFilter("all")}
          />
          {BUDGET_TYPE_ORDER.map((t) => (
            <FilterChip
              key={t}
              label={TYPE_META[t].label}
              color={TYPE_META[t].color}
              active={typeFilter === t}
              onClick={() => setTypeFilter(t)}
            />
          ))}
        </div>

        <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-2xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-xs text-gray-500 dark:text-gray-400 bg-gray-50 dark:bg-gray-800">
                  <th className="px-4 py-3 text-left font-semibold">อันดับ · กระทรวง</th>
                  <th className="px-4 py-3 text-right font-semibold whitespace-nowrap">
                    {typeFilter === "all" ? "งบรวม" : TYPE_META[typeFilter].label}
                  </th>
                  <th className="px-4 py-3 text-right font-semibold whitespace-nowrap">
                    สัดส่วน
                  </th>
                  <th className="px-4 py-3 text-right font-semibold whitespace-nowrap">
                    เทียบปีก่อน
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                {tableRows.slice(0, 12).map((r, i) => {
                  const amount = bahtWithExact(r.amount);
                  const barPct = topShare > 0 ? (r.amount / topShare) * 100 : 0;
                  return (
                    <tr
                      key={r.id}
                      className="hover:bg-gray-50 dark:hover:bg-gray-800/50 transition-colors"
                    >
                      <td className="px-4 py-3">
                        <Link
                          href={`/ministry/${encodeURIComponent(r.id)}?year=${currentYear}`}
                          className="flex items-center gap-2.5 group cursor-pointer"
                        >
                          <span className="text-xs font-semibold text-gray-400 tabular-nums w-5 text-right shrink-0">
                            {i + 1}
                          </span>
                          <span className="min-w-0">
                            <span className="block text-sm text-gray-800 dark:text-gray-100 group-hover:text-[#7F77DD] transition-colors leading-snug">
                              {r.name}
                            </span>
                            <span className="block mt-1 w-28 h-1 rounded-full bg-gray-100 dark:bg-gray-800 overflow-hidden">
                              <span
                                className="block h-full rounded-full bg-[#7F77DD]/70"
                                style={{ width: `${Math.max(barPct, 2)}%` }}
                              />
                            </span>
                          </span>
                        </Link>
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <span className="block font-semibold text-gray-900 dark:text-white tabular-nums">
                          {amount.short}
                        </span>
                        <span className="block text-xs text-gray-400 tabular-nums">
                          {amount.full}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-gray-600 dark:text-gray-300 whitespace-nowrap">
                        {formatPct(r.share)}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <ChangeBadge pct={r.changePct} isNew={r.prev === 0} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="px-4 py-3 border-t border-gray-100 dark:border-gray-800 text-center">
            <Link
              href="/search"
              className="inline-flex items-center gap-1 text-sm font-medium text-[#7F77DD] hover:underline cursor-pointer"
            >
              ค้นหาและกรองงบทั้งหมดใน Explorer
              <ChevronRight size={15} />
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}

function MoverList({
  title,
  tone,
  rows,
  year,
}: {
  title: string;
  tone: "up" | "down";
  rows: Mover[];
  year: string;
}) {
  const Icon = tone === "up" ? TrendingUp : TrendingDown;
  const toneColor = tone === "up" ? "text-emerald-500" : "text-rose-500";
  return (
    <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-2xl overflow-hidden">
      <div className="px-4 py-3 border-b border-gray-100 dark:border-gray-800 flex items-center gap-2">
        <Icon size={16} className={toneColor} />
        <h4 className="text-sm font-bold text-gray-800 dark:text-gray-100">{title}</h4>
      </div>
      {rows.length === 0 ? (
        <p className="px-4 py-6 text-sm text-gray-400 text-center">ไม่มีข้อมูล</p>
      ) : (
        <ul className="divide-y divide-gray-100 dark:divide-gray-800">
          {rows.map((r) => {
            const amount = bahtWithExact(r.current);
            const change = bahtWithExact(Math.abs(r.changeAmount));
            // Department movers have no page of their own → link to the parent
            // ministry; ministry movers link to themselves.
            const href = `/ministry/${encodeURIComponent(r.ministryId ?? r.id)}?year=${year}`;
            return (
              <li key={r.id}>
                <Link
                  href={href}
                  className="flex items-center gap-3 px-4 py-2.5 hover:bg-gray-50 dark:hover:bg-gray-800/50 transition-colors cursor-pointer group"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm text-gray-800 dark:text-gray-100 group-hover:text-[#7F77DD] transition-colors leading-snug">
                      {r.name}
                    </span>
                    {r.ministryName && (
                      <span className="block text-xs text-gray-400 truncate">{r.ministryName}</span>
                    )}
                    <span className="block text-xs text-gray-400 mt-0.5">
                      {tone === "up" ? "+" : "−"}
                      {change.short} · สัดส่วน {formatPct(r.share)}
                    </span>
                  </span>
                  <span className="text-right shrink-0">
                    <span className="block text-sm font-bold text-gray-900 dark:text-white tabular-nums">
                      {amount.short}
                    </span>
                    <ChangeBadge pct={r.changePct} isNew={r.prev === 0} />
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function FilterChip({
  label,
  color,
  active,
  onClick,
}: {
  label: string;
  color?: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-sm font-medium border transition-colors cursor-pointer ${
        active
          ? "bg-[#7F77DD] text-white border-transparent"
          : "bg-white dark:bg-gray-900 text-gray-600 dark:text-gray-300 border-gray-200 dark:border-gray-700 hover:border-[#7F77DD]/50"
      }`}
    >
      {color && (
        <span
          className="w-2.5 h-2.5 rounded-full"
          style={{ backgroundColor: active ? "#fff" : color }}
        />
      )}
      {label}
    </button>
  );
}
