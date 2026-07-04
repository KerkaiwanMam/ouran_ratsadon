"use client";

import { useEffect, useRef, useState } from "react";
import {
  createChart,
  ColorType,
  CrosshairMode,
  LineStyle,
  LineSeries,
  HistogramSeries,
  type IChartApi,
  type ISeriesApi,
  type BusinessDay,
  type Time,
  type MouseEventParams,
} from "lightweight-charts";

export interface FiscalTrendRow {
  fiscalYear: string;
  totalRevenue: number;
  totalExpenditure: number;
  balance: number;
  publicDebt: number;
}

export type OverlayKey = "revenue" | "expenditure" | "debt";

interface Props {
  rows: FiscalTrendRow[];
  overlays: Set<OverlayKey>;
  colors: { revenue: string; expenditure: string; balance: string; debt: string };
  formatValue: (n: number) => string;
}

/** Thai fiscal year (พ.ศ.) → business-day time keyed on the Gregorian year,
 *  since lightweight-charts has no native Buddhist-calendar support. */
function toBusinessDay(fiscalYearBE: string): BusinessDay {
  return { year: Number(fiscalYearBE) - 543, month: 1, day: 1 };
}

function formatBEYear(time: Time): string {
  if (typeof time === "object" && "year" in time) return String(time.year + 543);
  return String(time);
}

/** Compact axis-label formatter — mirrors the original Recharts fmtAxis. */
function formatAxisPrice(n: number): string {
  if (Math.abs(n) >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}ล้านล.`;
  if (Math.abs(n) >= 1_000) return `${Math.round(n / 1_000).toLocaleString()}พันล.`;
  return `${n.toLocaleString()}ล.`;
}

function useIsDark(): boolean {
  const [isDark, setIsDark] = useState(false);
  useEffect(() => {
    const root = document.documentElement;
    setIsDark(root.classList.contains("dark"));
    const observer = new MutationObserver(() => setIsDark(root.classList.contains("dark")));
    observer.observe(root, { attributes: true, attributeFilter: ["class"] });
    return () => observer.disconnect();
  }, []);
  return isDark;
}

interface TooltipState {
  x: number;
  y: number;
  year: string;
  revenue?: number;
  expenditure?: number;
  balance?: number;
  debt?: number;
}

export default function FiscalTrendChart({ rows, overlays, colors, formatValue }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const seriesRef = useRef<{
    balance?: ISeriesApi<"Histogram">;
    revenue?: ISeriesApi<"Line">;
    expenditure?: ISeriesApi<"Line">;
    debt?: ISeriesApi<"Line">;
  }>({});
  const [tooltip, setTooltip] = useState<TooltipState | null>(null);
  const isDark = useIsDark();

  // Create the chart once.
  useEffect(() => {
    if (!containerRef.current) return;

    const chart = createChart(containerRef.current, {
      autoSize: true,
      height: 360,
      layout: {
        background: { type: ColorType.Solid, color: "transparent" },
        textColor: "#9CA3AF",
        fontFamily: "inherit",
      },
      grid: {
        vertLines: { visible: false },
        horzLines: { color: "#e5e7eb" },
      },
      crosshair: { mode: CrosshairMode.Normal },
      rightPriceScale: {
        borderVisible: false,
        // Ensure the shared axis has room for the small-magnitude balance
        // series alongside the much larger revenue/expenditure/debt series.
        scaleMargins: { top: 0.1, bottom: 0.1 },
      },
      timeScale: {
        borderVisible: false,
        tickMarkFormatter: formatBEYear,
      },
      localization: {
        priceFormatter: formatAxisPrice,
        timeFormatter: formatBEYear,
      },
    });
    chartRef.current = chart;

    const balanceSeries = chart.addSeries(HistogramSeries, {
      color: colors.balance,
      priceLineVisible: false,
      lastValueVisible: false,
    });
    const revenueSeries = chart.addSeries(LineSeries, {
      color: colors.revenue,
      lineWidth: 2,
    });
    const expenditureSeries = chart.addSeries(LineSeries, {
      color: colors.expenditure,
      lineWidth: 2,
    });
    const debtSeries = chart.addSeries(LineSeries, {
      color: colors.debt,
      lineWidth: 2,
      lineStyle: LineStyle.Dashed,
    });

    seriesRef.current = {
      balance: balanceSeries,
      revenue: revenueSeries,
      expenditure: expenditureSeries,
      debt: debtSeries,
    };

    chart.subscribeCrosshairMove((param: MouseEventParams) => {
      if (!param.time || !param.point) {
        setTooltip(null);
        return;
      }
      const revenueData = param.seriesData.get(revenueSeries);
      const expenditureData = param.seriesData.get(expenditureSeries);
      const balanceData = param.seriesData.get(balanceSeries);
      const debtData = param.seriesData.get(debtSeries);
      setTooltip({
        x: param.point.x,
        y: param.point.y,
        year: formatBEYear(param.time),
        revenue: revenueData && "value" in revenueData ? revenueData.value : undefined,
        expenditure: expenditureData && "value" in expenditureData ? expenditureData.value : undefined,
        balance: balanceData && "value" in balanceData ? balanceData.value : undefined,
        debt: debtData && "value" in debtData ? debtData.value : undefined,
      });
    });

    return () => {
      chart.remove();
      chartRef.current = null;
      seriesRef.current = {};
    };
    // Series/colors are fixed for the lifetime of the chart instance;
    // data + visibility are pushed via the effects below instead of re-creating.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Theme.
  useEffect(() => {
    chartRef.current?.applyOptions({
      layout: { textColor: isDark ? "#9CA3AF" : "#6B7280" },
      grid: { horzLines: { color: isDark ? "#1f2937" : "#e5e7eb" } },
    });
  }, [isDark]);

  // Data.
  useEffect(() => {
    const s = seriesRef.current;
    if (!s.balance || !s.revenue || !s.expenditure || !s.debt) return;

    const sorted = [...rows].sort((a, b) => a.fiscalYear.localeCompare(b.fiscalYear));
    s.balance.setData(sorted.map((r) => ({ time: toBusinessDay(r.fiscalYear), value: r.balance })));
    s.revenue.setData(sorted.map((r) => ({ time: toBusinessDay(r.fiscalYear), value: r.totalRevenue })));
    s.expenditure.setData(
      sorted.map((r) => ({ time: toBusinessDay(r.fiscalYear), value: r.totalExpenditure }))
    );
    s.debt.setData(sorted.map((r) => ({ time: toBusinessDay(r.fiscalYear), value: r.publicDebt })));
    chartRef.current?.timeScale().fitContent();
  }, [rows]);

  // Overlay toggles.
  useEffect(() => {
    seriesRef.current.revenue?.applyOptions({ visible: overlays.has("revenue") });
    seriesRef.current.expenditure?.applyOptions({ visible: overlays.has("expenditure") });
    seriesRef.current.debt?.applyOptions({ visible: overlays.has("debt") });
  }, [overlays]);

  return (
    <div className="relative">
      <div ref={containerRef} className="w-full" />
      {tooltip && (
        <div
          className="pointer-events-none absolute z-10 min-w-[200px] rounded-xl border border-gray-200 bg-white p-3 text-sm shadow-xl dark:border-gray-700 dark:bg-gray-900"
          style={{
            left: Math.min(tooltip.x + 12, (containerRef.current?.clientWidth ?? 0) - 220),
            top: 8,
          }}
        >
          <p className="mb-1.5 font-bold text-gray-700 dark:text-gray-200">ปีงบประมาณ {tooltip.year}</p>
          {tooltip.revenue !== undefined && overlays.has("revenue") && (
            <TooltipRow label="รายได้" value={tooltip.revenue} color={colors.revenue} formatValue={formatValue} />
          )}
          {tooltip.expenditure !== undefined && overlays.has("expenditure") && (
            <TooltipRow
              label="รายจ่าย"
              value={tooltip.expenditure}
              color={colors.expenditure}
              formatValue={formatValue}
            />
          )}
          {tooltip.balance !== undefined && (
            <TooltipRow label="ดุลงบประมาณ" value={tooltip.balance} color={colors.balance} formatValue={formatValue} />
          )}
          {tooltip.debt !== undefined && overlays.has("debt") && (
            <TooltipRow label="หนี้สาธารณะ" value={tooltip.debt} color={colors.debt} formatValue={formatValue} />
          )}
        </div>
      )}
    </div>
  );
}

function TooltipRow({
  label,
  value,
  color,
  formatValue,
}: {
  label: string;
  value: number;
  color: string;
  formatValue: (n: number) => string;
}) {
  return (
    <div className="flex items-center justify-between gap-4 py-0.5">
      <span className="flex items-center gap-1.5">
        <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: color }} />
        <span className="text-gray-500 dark:text-gray-400">{label}</span>
      </span>
      <span className="font-semibold tabular-nums" style={{ color }}>
        {formatValue(value)}
      </span>
    </div>
  );
}
