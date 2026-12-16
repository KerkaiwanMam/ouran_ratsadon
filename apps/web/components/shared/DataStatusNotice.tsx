import { CheckCircle2, AlertTriangle, Info } from "lucide-react";
import type { DataStatus } from "@/lib/data-status";
import { formatBahtThai } from "@/lib/format";

interface Props {
  status: DataStatus;
  /** "dark" for the landing hero, "default" for regular civic pages. */
  tone?: "default" | "dark";
  className?: string;
}

/** Tells the reader how far to trust the totals on the page: which document
 *  the figures come from, and whether they add up to the enacted act. */
export default function DataStatusNotice({ status, tone = "default", className = "" }: Props) {
  const incomplete = status.status === "incomplete";
  const matched = status.status === "matched";

  const palette =
    tone === "dark"
      ? incomplete
        ? "border-amber-400/30 bg-amber-400/10 text-amber-200"
        : "border-white/10 bg-white/5 text-gray-300"
      : incomplete
      ? "border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-700/40 dark:bg-amber-900/10 dark:text-amber-200"
      : "border-gray-200 bg-gray-50 text-gray-700 dark:border-gray-700 dark:bg-gray-800/40 dark:text-gray-300";

  const Icon = incomplete ? AlertTriangle : matched ? CheckCircle2 : Info;
  const iconColor = incomplete ? "text-amber-500" : matched ? "text-emerald-500" : "text-gray-400";

  return (
    <div
      role="note"
      aria-label={`สถานะข้อมูลปีงบประมาณ ${status.fiscalYear}`}
      className={`flex items-start gap-2 rounded-xl border px-3 py-2 text-xs leading-relaxed ${palette} ${className}`}
    >
      <Icon size={14} className={`mt-0.5 shrink-0 ${iconColor}`} aria-hidden="true" />
      <p>
        <span className="font-semibold">ที่มา: {status.stageLabel}</span>
        {matched && status.coveragePct !== null && (
          <>
            {" · "}ตรวจยอดกับ พ.ร.บ. แล้ว ✓ ({status.coveragePct.toFixed(2)}% ของ{" "}
            {formatBahtThai(status.controlTotal ?? 0)})
          </>
        )}
        {incomplete && status.missingAmount !== null && (
          <>
            {" · "}
            <span className="font-semibold">ข้อมูลรายโครงการยังไม่ครบ</span> — ครอบคลุม{" "}
            {status.coveragePct?.toFixed(1)}% ของวงเงินทั้งหมด {formatBahtThai(status.controlTotal ?? 0)} (ขาดราว{" "}
            {formatBahtThai(status.missingAmount)}) ยอดรวมและอันดับในหน้านี้จึงต่ำกว่าจริง
          </>
        )}
        {status.status === null && " · ยังไม่ได้ตรวจยอดกับ พ.ร.บ."}
        {" · "}นับเฉพาะงบของปีนี้ (ไม่รวมงบผูกพันข้ามปี)
      </p>
    </div>
  );
}
