// The five official Thai agency expenditure categories (งบรายจ่าย 5 ประเภท ตาม
// หลักการจำแนกงบประมาณของสำนักงบประมาณ) plus งบกลาง, which the budget act lists
// as its own group — single source of truth for labels, colours
// and display order. Every chart/filter/table imports from here so a category
// can never be labelled differently on two pages again.

import type { BudgetType } from "@/types/civic";

export const BUDGET_TYPE_ORDER: BudgetType[] = [
  "personnel",
  "operating",
  "investment",
  "subsidy",
  "other",
  "central",
];

export const BUDGET_TYPE_LABELS: Record<BudgetType, string> = {
  personnel: "งบบุคลากร",
  operating: "งบดำเนินงาน",
  investment: "งบลงทุน",
  subsidy: "งบเงินอุดหนุน",
  other: "งบรายจ่ายอื่น",
  central: "งบกลาง",
};

/** Short labels for tight spaces (chips, legends, table cells). */
export const BUDGET_TYPE_SHORT: Record<BudgetType, string> = {
  personnel: "บุคลากร",
  operating: "ดำเนินงาน",
  investment: "ลงทุน",
  subsidy: "เงินอุดหนุน",
  other: "รายจ่ายอื่น",
  central: "งบกลาง",
};

/** Plain-language one-liners for tooltips / glossary. */
export const BUDGET_TYPE_DESCRIPTIONS: Record<BudgetType, string> = {
  personnel: "เงินเดือน ค่าจ้างประจำ และค่าตอบแทนของข้าราชการ/ลูกจ้าง",
  operating: "ค่าใช้จ่ายในการทำงานประจำ เช่น ค่าตอบแทน ใช้สอย วัสดุ สาธารณูปโภค",
  investment: "ค่าครุภัณฑ์ ที่ดิน และสิ่งก่อสร้าง — สินทรัพย์ที่ใช้ได้นานหลายปี",
  subsidy: "เงินที่ส่งต่อให้หน่วยงานอื่นไปดำเนินการ เช่น ท้องถิ่น มหาวิทยาลัย กองทุน",
  other:
    "รายจ่ายที่ไม่เข้า 4 ประเภทแรก ก้อนใหญ่คือการชำระหนี้ภาครัฐ (ต้นเงินและดอกเบี้ย) เงินให้ทุนหมุนเวียนและรัฐวิสาหกิจ",
  central:
    "งบที่ตั้งไว้ส่วนกลางเพื่อจัดสรรภายหลัง เช่น เบี้ยหวัด บำเหน็จบำนาญ ค่ารักษาพยาบาลข้าราชการ เงินสำรองจ่ายกรณีฉุกเฉิน",
};

export const BUDGET_TYPE_COLORS: Record<BudgetType, string> = {
  personnel: "#7F77DD",
  operating: "#EF9F27",
  investment: "#1D9E75",
  subsidy: "#D4537E",
  other: "#94A3B8",
  central: "#378ADD",
};

export function isBudgetType(v: string): v is BudgetType {
  return (BUDGET_TYPE_ORDER as string[]).includes(v);
}

export function emptyTypeBreakdown(): Record<BudgetType, number> {
  return { personnel: 0, operating: 0, investment: 0, subsidy: 0, other: 0, central: 0 };
}
