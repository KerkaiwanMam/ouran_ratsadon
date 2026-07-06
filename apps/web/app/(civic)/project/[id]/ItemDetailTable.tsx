"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ChevronUp, ChevronDown, ChevronsUpDown, Layers } from "lucide-react";
import { bahtWithExact, formatPct } from "@/lib/format";

interface Item {
  name: string;
  amount: number;
}

interface Props {
  items: Item[];
  /** Non-null when viewing one province's slice of the project. */
  provinceLabel: string | null;
  region: string | null;
  /** Sum of ALL project items — used to show "% ของทั้งโครงการ" in scoped mode. */
  wholeProjectTotal: number;
  /** Count of ALL project items — for the "ดูทุกรายการ (N)" link. */
  totalItemCount: number;
  /** Link to the full (all-provinces) project view. */
  fullHref: string;
}

type SortKey = "name" | "amount" | "share";
type SortDir = "asc" | "desc";

function median(nums: number[]): number {
  if (nums.length === 0) return 0;
  const s = [...nums].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

export default function ItemDetailTable({
  items,
  provinceLabel,
  region,
  wholeProjectTotal,
  totalItemCount,
  fullHref,
}: Props) {
  const [sortKey, setSortKey] = useState<SortKey>("amount");
  const [sortDir, setSortDir] = useState<SortDir>("desc");

  const displayTotal = useMemo(() => items.reduce((s, it) => s + it.amount, 0), [items]);

  // ── Analysis stats (replaces the pie chart) ──
  const stats = useMemo(() => {
    const amounts = items.map((it) => it.amount);
    const count = amounts.length;
    const mean = count ? displayTotal / count : 0;
    const med = median(amounts);
    const max = count ? Math.max(...amounts) : 0;
    const maxShare = displayTotal > 0 ? (max / displayTotal) * 100 : 0;
    const top3 = [...amounts].sort((a, b) => b - a).slice(0, 3).reduce((s, a) => s + a, 0);
    const top3Share = displayTotal > 0 ? (top3 / displayTotal) * 100 : 0;
    return { count, mean, med, max, maxShare, top3Share };
  }, [items, displayTotal]);

  const sorted = useMemo(() => {
    const arr = [...items];
    const dir = sortDir === "asc" ? 1 : -1;
    arr.sort((a, b) => {
      if (sortKey === "name") return a.name.localeCompare(b.name, "th") * dir;
      // "share" is monotonic with amount within a fixed total → same ordering.
      return (a.amount - b.amount) * dir;
    });
    return arr;
  }, [items, sortKey, sortDir]);

  function toggleSort(key: SortKey) {
    if (key === sortKey) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      // sensible default direction per column: names A→Z, numbers high→low
      setSortDir(key === "name" ? "asc" : "desc");
    }
  }

  return (
    <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl overflow-hidden">
      {/* Header */}
      <div className="px-4 py-3 bg-gray-50 dark:bg-gray-800 border-b border-gray-200 dark:border-gray-700">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <h2 className="text-sm font-semibold text-gray-700 dark:text-gray-300">
            รายละเอียดรายการ
            {provinceLabel && (
              <span className="ml-1.5 text-[#7F77DD]">— เฉพาะจังหวัด{provinceLabel}</span>
            )}
            <span className="ml-2 font-normal text-gray-400 dark:text-gray-500">
              {items.length} รายการ
            </span>
          </h2>
          {provinceLabel && (
            <Link
              href={fullHref}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#7F77DD] hover:underline cursor-pointer shrink-0"
            >
              <Layers size={13} />
              ดูทุกรายการ ({totalItemCount})
            </Link>
          )}
        </div>
        {provinceLabel && (
          <p className="text-xs text-gray-400 dark:text-gray-500 mt-1">
            แสดง {items.length} จาก {totalItemCount} รายการ ที่ระบุจังหวัด{provinceLabel}
            ในรายละเอียดโครงการ
          </p>
        )}
      </div>

      {/* Budget + analysis panel (replaces the donut) */}
      <div className="px-4 py-4 border-b border-gray-200 dark:border-gray-700">
        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1 mb-4">
          <span className="text-sm text-gray-500 dark:text-gray-400">
            {provinceLabel ? `งบที่ระบุจังหวัด${provinceLabel}` : "งบรวมของรายการ"}
            {region && provinceLabel ? ` (${region})` : ""}
          </span>
          <span className="text-2xl font-bold text-[#7F77DD] tabular-nums">
            {bahtWithExact(displayTotal).short}
          </span>
          <span className="text-xs text-gray-400 tabular-nums">
            ({bahtWithExact(displayTotal).full})
          </span>
          {provinceLabel && wholeProjectTotal > 0 && (
            <span className="text-xs font-medium text-gray-500 dark:text-gray-400">
              · {formatPct((displayTotal / wholeProjectTotal) * 100)} ของทั้งโครงการ
            </span>
          )}
        </div>

        {/* Analysis metrics that help read a set of budget line items:
            size, typical value (mean vs median → skew), and concentration. */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <StatMini label="จำนวนรายการ" value={`${stats.count} รายการ`} />
          <StatMini
            label="เฉลี่ยต่อรายการ"
            value={bahtWithExact(stats.mean).short}
            sub={`มัธยฐาน ${bahtWithExact(stats.med).short}`}
          />
          <StatMini
            label="รายการสูงสุด"
            value={bahtWithExact(stats.max).short}
            sub={`${formatPct(stats.maxShare)} ของงบส่วนนี้`}
          />
          <StatMini
            label="กระจุกใน 3 รายการใหญ่"
            value={formatPct(stats.top3Share)}
            sub={stats.top3Share >= 70 ? "กระจุกตัวสูง" : "กระจายพอควร"}
          />
        </div>
      </div>

      {/* Sortable table */}
      <div className="overflow-x-auto">
        <table className="w-full text-sm border-collapse">
          <thead>
            <tr className="text-xs uppercase tracking-wide text-gray-500 dark:text-gray-400">
              <th
                scope="col"
                className="w-14 px-4 py-2.5 text-center font-semibold bg-gray-50 dark:bg-gray-800 border-b border-r border-gray-200 dark:border-gray-700"
              >
                ลำดับ
              </th>
              <SortableTh
                label="รายการ"
                active={sortKey === "name"}
                dir={sortDir}
                onClick={() => toggleSort("name")}
                align="left"
              />
              <SortableTh
                label="จำนวนเงิน (บาท)"
                active={sortKey === "amount"}
                dir={sortDir}
                onClick={() => toggleSort("amount")}
                align="right"
              />
              <SortableTh
                label="สัดส่วน"
                active={sortKey === "share"}
                dir={sortDir}
                onClick={() => toggleSort("share")}
                align="right"
                widthClass="w-24"
                lastCol
              />
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
            {sorted.map((item, i) => {
              const { short, full } = bahtWithExact(item.amount);
              const pct = displayTotal > 0 ? (item.amount / displayTotal) * 100 : 0;
              return (
                <tr
                  key={`${item.name}-${i}`}
                  className="even:bg-gray-50/60 dark:even:bg-gray-800/30 hover:bg-purple-50/60 dark:hover:bg-purple-900/10 transition-colors"
                >
                  <td className="px-4 py-2.5 text-center font-mono tabular-nums text-gray-400 dark:text-gray-500 border-r border-gray-100 dark:border-gray-800">
                    {i + 1}
                  </td>
                  <td className="px-4 py-2.5 text-gray-700 dark:text-gray-300 border-r border-gray-100 dark:border-gray-800">
                    {item.name}
                  </td>
                  <td className="px-4 py-2.5 text-right border-r border-gray-100 dark:border-gray-800 whitespace-nowrap">
                    <span className="font-medium text-gray-900 dark:text-gray-100 tabular-nums">
                      {short}
                    </span>
                    <span className="block text-xs text-gray-400 dark:text-gray-500 tabular-nums">
                      ({full})
                    </span>
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono tabular-nums text-gray-500 dark:text-gray-400 whitespace-nowrap">
                    {pct.toFixed(2)}%
                  </td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr className="bg-gray-50 dark:bg-gray-800 font-semibold text-gray-900 dark:text-gray-100">
              <td
                colSpan={2}
                className="px-4 py-3 text-right border-t-2 border-r border-gray-200 dark:border-gray-700"
              >
                รวมทั้งหมด
              </td>
              <td className="px-4 py-3 text-right border-t-2 border-r border-gray-200 dark:border-gray-700 whitespace-nowrap">
                <span className="tabular-nums">{bahtWithExact(displayTotal).short}</span>
                <span className="block text-xs font-normal text-gray-400 dark:text-gray-500 tabular-nums">
                  ({bahtWithExact(displayTotal).full})
                </span>
              </td>
              <td className="px-4 py-3 text-right font-mono tabular-nums border-t-2 border-gray-200 dark:border-gray-700 whitespace-nowrap">
                100.00%
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}

function StatMini({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-lg bg-gray-50 dark:bg-gray-800/50 border border-gray-100 dark:border-gray-800 px-3 py-2.5">
      <p className="text-xs text-gray-500 dark:text-gray-400">{label}</p>
      <p className="text-base font-bold text-gray-900 dark:text-gray-100 tabular-nums mt-0.5 leading-tight">
        {value}
      </p>
      {sub && <p className="text-[11px] text-gray-400 dark:text-gray-500 mt-0.5">{sub}</p>}
    </div>
  );
}

function SortableTh({
  label,
  active,
  dir,
  onClick,
  align,
  widthClass,
  lastCol,
}: {
  label: string;
  active: boolean;
  dir: SortDir;
  onClick: () => void;
  align: "left" | "right";
  widthClass?: string;
  lastCol?: boolean;
}) {
  const Arrow = active ? (dir === "asc" ? ChevronUp : ChevronDown) : ChevronsUpDown;
  return (
    <th
      scope="col"
      className={`px-4 py-2.5 font-semibold bg-gray-50 dark:bg-gray-800 border-b border-gray-200 dark:border-gray-700 whitespace-nowrap ${
        lastCol ? "" : "border-r"
      } ${widthClass ?? ""} ${align === "right" ? "text-right" : "text-left"}`}
      aria-sort={active ? (dir === "asc" ? "ascending" : "descending") : "none"}
    >
      <button
        type="button"
        onClick={onClick}
        className={`inline-flex items-center gap-1 cursor-pointer transition-colors hover:text-[#7F77DD] ${
          align === "right" ? "flex-row-reverse" : ""
        } ${active ? "text-[#7F77DD]" : ""}`}
      >
        {label}
        <Arrow size={13} className={active ? "text-[#7F77DD]" : "text-gray-400"} />
      </button>
    </th>
  );
}
