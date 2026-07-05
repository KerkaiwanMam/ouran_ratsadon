// Canonical Thai province reference + province-name extraction from free text.
//
// The civic budget JSON has NO structured province field (project.province is
// empty for every row). Location is only ever embedded in the item-detail text
// ("รายละเอียดรายการ"), e.g. "...ตำบลในเมือง อำเภอเมืองขอนแก่น จังหวัดขอนแก่น 1 เครื่อง".
// This module is the single source of truth for the 77 provinces (grouped by
// region for the map view) and the deterministic extractor used to build the
// per-province budget aggregation in civic-cache.getProvinceData().

export interface ThaiRegion {
  name: string;
  provinces: string[];
}

// 77 provinces grouped into 5 regions. Region grouping is used by the map view;
// the flat list (THAI_PROVINCES) is derived from it so there is exactly one
// place to edit.
export const THAI_REGIONS: ThaiRegion[] = [
  {
    name: "กรุงเทพฯ และปริมณฑล",
    provinces: ["กรุงเทพมหานคร", "นนทบุรี", "ปทุมธานี", "สมุทรปราการ", "สมุทรสาคร"],
  },
  {
    name: "ภาคกลาง",
    provinces: [
      "พระนครศรีอยุธยา", "อ่างทอง", "สระบุรี", "ลพบุรี", "สิงห์บุรี",
      "ชัยนาท", "นครนายก", "ปราจีนบุรี", "สระแก้ว", "ฉะเชิงเทรา",
      "ชลบุรี", "ระยอง", "จันทบุรี", "ตราด", "กาญจนบุรี", "ราชบุรี",
      "สุพรรณบุรี", "นครปฐม", "สมุทรสงคราม", "เพชรบุรี", "ประจวบคีรีขันธ์",
    ],
  },
  {
    name: "ภาคเหนือ",
    provinces: [
      "เชียงใหม่", "เชียงราย", "แม่ฮ่องสอน", "ลำปาง", "ลำพูน",
      "พะเยา", "แพร่", "น่าน", "อุตรดิตถ์", "ตาก", "สุโขทัย",
      "กำแพงเพชร", "พิษณุโลก", "พิจิตร", "เพชรบูรณ์", "นครสวรรค์", "อุทัยธานี",
    ],
  },
  {
    name: "ภาคตะวันออกเฉียงเหนือ",
    provinces: [
      "นครราชสีมา", "บุรีรัมย์", "สุรินทร์", "ศรีสะเกษ", "อุบลราชธานี",
      "ยโสธร", "อำนาจเจริญ", "มุกดาหาร", "ร้อยเอ็ด", "กาฬสินธุ์",
      "มหาสารคาม", "ขอนแก่น", "เลย", "หนองบัวลำภู", "อุดรธานี",
      "หนองคาย", "บึงกาฬ", "สกลนคร", "นครพนม", "ชัยภูมิ",
    ],
  },
  {
    name: "ภาคใต้",
    provinces: [
      "ชุมพร", "ระนอง", "สุราษฎร์ธานี", "นครศรีธรรมราช", "พัทลุง",
      "สงขลา", "ตรัง", "พังงา", "กระบี่", "ภูเก็ต",
      "สตูล", "ปัตตานี", "ยะลา", "นราธิวาส",
    ],
  },
];

/** Flat list of all 77 province names, derived from THAI_REGIONS. */
export const THAI_PROVINCES: string[] = THAI_REGIONS.flatMap((r) => r.provinces);

// Provinces sorted longest-name-first so that when a captured token could match
// several provinces sharing a prefix (e.g. "นครราชสีมา" vs "นครพนม" — both start
// with "นคร"), the most specific (longest) name wins.
const PROVINCES_BY_LENGTH = [...THAI_PROVINCES].sort((a, b) => b.length - a.length);

/**
 * Extract every province referenced in a free-text string, in first-seen order,
 * de-duplicated. Recognises two forms actually present in the data:
 *   1. "จังหวัด<name>"  — the dominant, reliable pattern in item details
 *   2. bare "กรุงเทพมหานคร" — Bangkok is written without the "จังหวัด" prefix
 *
 * Matching is intentionally conservative (anchored to the "จังหวัด" keyword or
 * the literal Bangkok name) to avoid false positives from province names that
 * happen to appear as substrings of other words.
 */
export function extractProvincesFromText(text: string): string[] {
  if (!text) return [];
  const found: string[] = [];
  const seen = new Set<string>();

  // Bangkok — written as the bare name, not "จังหวัดกรุงเทพมหานคร".
  if (text.includes("กรุงเทพมหานคร")) {
    found.push("กรุงเทพมหานคร");
    seen.add("กรุงเทพมหานคร");
  }

  // Every "จังหวัด<token>" occurrence → longest known province the token starts with.
  const re = /จังหวัด(\S+)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    const token = m[1];
    const match = PROVINCES_BY_LENGTH.find((p) => token.startsWith(p));
    if (match && !seen.has(match)) {
      found.push(match);
      seen.add(match);
    }
  }

  return found;
}

/** Convenience: the single province a budget item's amount should be attributed
 *  to (the first referenced), or null when none is found. Attributing to only
 *  the first avoids inflating totals when an item names several places. */
export function primaryProvince(text: string): string | null {
  return extractProvincesFromText(text)[0] ?? null;
}
