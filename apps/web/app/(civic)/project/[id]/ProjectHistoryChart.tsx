"use client";

import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
} from "recharts";
import type { BudgetHistory } from "@/types/civic";

interface Props {
  history: BudgetHistory[];
  currentYear: string;
  hasFlag: boolean;
}

/** Full-precision label used above each point + in the tooltip. */
function formatFull(value: number): string {
  const abs = Math.abs(value);
  if (abs >= 1e12) return `฿${(value / 1e12).toFixed(2)} ล้านล้าน`;
  if (abs >= 1e9) return `฿${(value / 1e9).toFixed(2)} พันล้าน`;
  if (abs >= 1e6) return `฿${(value / 1e6).toFixed(2)} ล้าน`;
  if (abs >= 1e3) return `฿${(value / 1e3).toFixed(0)}k`;
  return `฿${value.toLocaleString("th-TH")}`;
}

/** Pick a single unit for the whole chart (based on the largest value) so the
 *  vertical axis shows meaningful, differentiated ticks — e.g. 73.10 / 78.86
 *  "ล้านบาท" instead of both rounding to "฿0.1B". Solves the core readability
 *  problem: values in the same magnitude were previously indistinguishable. */
function pickUnit(maxVal: number): { divisor: number; label: string } {
  const abs = Math.abs(maxVal);
  if (abs >= 1e12) return { divisor: 1e12, label: "ล้านล้านบาท" };
  if (abs >= 1e9) return { divisor: 1e9, label: "พันล้านบาท" };
  if (abs >= 1e6) return { divisor: 1e6, label: "ล้านบาท" };
  if (abs >= 1e3) return { divisor: 1e3, label: "พันบาท" };
  return { divisor: 1, label: "บาท" };
}

export default function ProjectHistoryChart({ history, currentYear, hasFlag }: Props) {
  // Ensure ascending year order regardless of caller.
  const rows = [...history].sort((a, b) => a.year.localeCompare(b.year));

  const values = rows.map((r) => r.amount);
  const maxVal = values.length ? Math.max(...values) : 0;
  const minVal = values.length ? Math.min(...values) : 0;
  const { divisor, label: unitLabel } = pickUnit(maxVal);

  // Zoom the Y axis to the data band (not 0) so small year-over-year changes
  // become visible slopes rather than three near-identical bars. Honest on a
  // LINE chart (unlike bars, which must start at 0). ~30% headroom each side.
  const spread = maxVal - minVal;
  const pad = spread > 0 ? spread * 0.3 : maxVal * 0.1 || 1;
  const yDomain: [number, number] = [Math.max(0, minVal - pad), maxVal + pad];

  const data = rows.map((r, i) => {
    const prev = i > 0 ? rows[i - 1].amount : null;
    const changePct = prev && prev > 0 ? ((r.amount - prev) / prev) * 100 : null;
    return {
      year: r.year,
      amount: r.amount,
      isCurrent: r.year === currentYear,
      changePct,
    };
  });

  const currentColor = hasFlag ? "#E24B4A" : "#7F77DD";

  // Render the marker + its value label + YoY % change badge together inside
  // the Line's `dot` renderer (which reliably receives cx/cy/index across
  // Recharts versions, unlike a LabelList `content` render prop). This makes
  // the "proportion of change" explicit — the reader sees the exact figure and
  // the % move, not just a slope.
  function renderDot(props: {
    cx?: number;
    cy?: number;
    index?: number;
    key?: string;
  }) {
    const { cx, cy, index, key } = props;
    if (cx == null || cy == null || index == null) {
      return <g key={key} />;
    }
    const d = data[index];
    const pct = d.changePct;
    return (
      <g key={key}>
        {pct !== null && (
          <text
            x={cx}
            y={cy - 24}
            textAnchor="middle"
            fontSize={10}
            fontWeight={700}
            fill={pct >= 0 ? "#16a34a" : "#dc2626"}
          >
            {pct >= 0 ? "▲" : "▼"} {Math.abs(pct).toFixed(1)}%
          </text>
        )}
        <text
          x={cx}
          y={cy - 10}
          textAnchor="middle"
          fontSize={11}
          fontWeight={600}
          fill="currentColor"
        >
          {formatFull(d.amount)}
        </text>
        <circle
          cx={cx}
          cy={cy}
          r={d.isCurrent ? 6 : 4}
          fill={d.isCurrent ? currentColor : "#C7C4F0"}
          stroke={d.isCurrent ? "#fff" : "none"}
          strokeWidth={d.isCurrent ? 2 : 0}
        />
      </g>
    );
  }

  return (
    <div>
      <ResponsiveContainer width="100%" height={260}>
        <LineChart data={data} margin={{ top: 34, right: 48, left: 24, bottom: 4 }}>
          <CartesianGrid
            strokeDasharray="3 3"
            stroke="currentColor"
            strokeOpacity={0.12}
            vertical={false}
          />
          <XAxis
            dataKey="year"
            tick={{ fontSize: 12, fill: "currentColor" }}
            tickFormatter={(y: string) => `ปี ${y}`}
            tickLine={false}
            axisLine={false}
            // Push the first/last data points inward from the plot edges —
            // without this, the first/last point's value+% labels (which are
            // wider than the point itself) get cramped against or clipped by
            // the container edge, since a category axis otherwise places the
            // endpoints flush with the axis boundaries.
            padding={{ left: 40, right: 40 }}
          />
          <YAxis
            domain={yDomain}
            tickFormatter={(v: number) => (v / divisor).toFixed(2)}
            tick={{ fontSize: 11, fill: "currentColor" }}
            tickLine={false}
            axisLine={false}
            width={54}
            label={{
              value: unitLabel,
              angle: -90,
              position: "insideLeft",
              style: { fontSize: 11, fill: "currentColor", opacity: 0.6 },
            }}
          />
          <Tooltip
            formatter={(value: number) => [formatFull(value), "วงเงิน"]}
            labelFormatter={(l) => `ปีงบประมาณ ${l}`}
            contentStyle={{
              borderRadius: "8px",
              border: "1px solid #e5e7eb",
              fontSize: 12,
            }}
          />
          <Line
            type="monotone"
            dataKey="amount"
            stroke={currentColor}
            strokeWidth={2.5}
            dot={renderDot}
            activeDot={{ r: 6 }}
            isAnimationActive={false}
          />
        </LineChart>
      </ResponsiveContainer>
      <p className="text-[11px] text-gray-400 dark:text-gray-500 text-center mt-1">
        แกนตั้งซูมเข้าช่วงข้อมูล (ไม่เริ่มที่ 0) เพื่อเน้นการเปลี่ยนแปลง · หน่วย: {unitLabel}
      </p>
    </div>
  );
}
