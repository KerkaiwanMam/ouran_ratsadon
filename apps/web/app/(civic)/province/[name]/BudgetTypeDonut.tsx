"use client";

import { useRouter } from "next/navigation";
import Link from "next/link";
import { PieChart, Pie, Cell, Tooltip, ResponsiveContainer } from "recharts";
import { formatBahtThai, formatPct } from "@/lib/format";
import type { BudgetType } from "@/types/civic";
import { BUDGET_TYPE_LABELS, BUDGET_TYPE_COLORS, BUDGET_TYPE_ORDER } from "@/lib/budget-types";

export const BUDGET_TYPE_META: Record<BudgetType, { label: string; color: string }> =
  Object.fromEntries(
    BUDGET_TYPE_ORDER.map((t) => [t, { label: BUDGET_TYPE_LABELS[t], color: BUDGET_TYPE_COLORS[t] }])
  ) as Record<BudgetType, { label: string; color: string }>;

interface Props {
  data: { type: BudgetType; budget: number }[];
  activeType: BudgetType | null;
  /** Current URL params to preserve when toggling the type filter. */
  year: string;
  province: string;
  ministryParam: string | null;
}

/** Build the province URL with the type filter toggled on/off. */
function hrefFor(
  province: string,
  year: string,
  ministryParam: string | null,
  type: BudgetType | null
): string {
  const params = new URLSearchParams({ year });
  if (ministryParam) params.set("ministry", ministryParam);
  if (type) params.set("type", type);
  return `/province/${encodeURIComponent(province)}?${params.toString()}`;
}

/**
 * Clickable donut of the province's budget-type mix. Clicking a slice (or its
 * legend row) filters the project list below to that type; clicking the active
 * one clears the filter. 4 categories max — within pie-chart guidance, and the
 * legend doubles as the accessible alternative.
 */
export default function BudgetTypeDonut({ data, activeType, year, province, ministryParam }: Props) {
  const router = useRouter();
  const total = data.reduce((s, d) => s + d.budget, 0);
  if (total <= 0) return null;

  const toggled = (type: BudgetType) => (activeType === type ? null : type);

  return (
    <div className="flex flex-col sm:flex-row items-center gap-5">
      <div className="w-44 h-44 shrink-0" aria-hidden="true">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={data}
              dataKey="budget"
              nameKey="type"
              innerRadius="55%"
              outerRadius="95%"
              paddingAngle={1.5}
              strokeWidth={0}
              onClick={(_, index) => {
                const type = data[index]?.type;
                if (type) {
                  router.push(hrefFor(province, year, ministryParam, toggled(type)), {
                    scroll: false,
                  });
                }
              }}
              className="cursor-pointer"
            >
              {data.map((d) => (
                <Cell
                  key={d.type}
                  fill={BUDGET_TYPE_META[d.type].color}
                  opacity={activeType && activeType !== d.type ? 0.3 : 1}
                  className="cursor-pointer focus:outline-none"
                />
              ))}
            </Pie>
            <Tooltip
              formatter={(value: number, name: string) => [
                formatBahtThai(value),
                BUDGET_TYPE_META[name as BudgetType]?.label ?? name,
              ]}
              contentStyle={{ borderRadius: 8, border: "1px solid #e5e7eb", fontSize: 12 }}
            />
          </PieChart>
        </ResponsiveContainer>
      </div>

      {/* Legend = accessible, keyboard-navigable filter controls */}
      <ul className="flex-1 w-full space-y-1.5 min-w-0">
        {data.map((d) => {
          const meta = BUDGET_TYPE_META[d.type];
          const pct = (d.budget / total) * 100;
          const isActive = activeType === d.type;
          return (
            <li key={d.type}>
              <Link
                href={hrefFor(province, year, ministryParam, toggled(d.type))}
                scroll={false}
                aria-pressed={isActive}
                className={`flex items-center justify-between gap-3 text-sm rounded-lg px-2.5 py-1.5 border transition-colors cursor-pointer ${
                  isActive
                    ? "border-[#7F77DD] bg-purple-50 dark:bg-purple-900/20"
                    : "border-transparent hover:bg-gray-50 dark:hover:bg-gray-800"
                }`}
              >
                <span className="flex items-center gap-2 min-w-0">
                  <span
                    className="inline-block w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: meta.color }}
                  />
                  <span className="text-gray-700 dark:text-gray-300">{meta.label}</span>
                  {isActive && (
                    <span className="text-xs text-[#7F77DD] font-medium shrink-0">● กำลังกรอง</span>
                  )}
                </span>
                <span className="flex items-center gap-2.5 shrink-0">
                  <span className="text-xs text-gray-400 tabular-nums w-12 text-right">
                    {formatPct(pct)}
                  </span>
                  <span className="font-semibold text-gray-700 dark:text-gray-200 tabular-nums">
                    {formatBahtThai(d.budget)}
                  </span>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
