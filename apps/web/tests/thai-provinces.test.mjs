// Unit tests for the province extractor that powers the entire
// budget-by-province feature (/explore map, /region, /province pages).
// Imports the REAL module (via node's type stripping) — no logic duplication.
//
// Run: npm test

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  THAI_PROVINCES,
  THAI_REGIONS,
  extractProvincesFromText,
  primaryProvince,
} from "../lib/thai-provinces.ts";

test("region grouping covers exactly the 77 provinces, no duplicates", () => {
  assert.equal(THAI_PROVINCES.length, 77);
  assert.equal(new Set(THAI_PROVINCES).size, 77, "duplicate province in THAI_REGIONS");
  assert.equal(
    THAI_REGIONS.reduce((s, r) => s + r.provinces.length, 0),
    77
  );
});

test("extracts the จังหวัด<name> pattern from real item-detail shapes", () => {
  assert.deepEqual(
    extractProvincesFromText(
      "เครื่องนับเหรียญกษาปณ์ความเร็วสูง ตำบลเมืองเก่า อำเภอเมืองขอนแก่น จังหวัดขอนแก่น 2 เครื่อง"
    ),
    ["ขอนแก่น"]
  );
});

test("Bangkok is matched from its bare name (no จังหวัด prefix)", () => {
  assert.deepEqual(
    extractProvincesFromText("แขวงพญาไท เขตพญาไท กรุงเทพมหานคร 1 โครงการ"),
    ["กรุงเทพมหานคร"]
  );
});

test("longest-match wins on shared prefixes (นคร*, สมุทร*)", () => {
  // นครราชสีมา vs นครพนม vs นครศรีธรรมราช vs นครสวรรค์ vs นครนายก vs นครปฐม
  assert.deepEqual(extractProvincesFromText("จังหวัดนครราชสีมา 2 แห่ง"), ["นครราชสีมา"]);
  assert.deepEqual(extractProvincesFromText("จังหวัดนครพนม"), ["นครพนม"]);
  assert.deepEqual(extractProvincesFromText("จังหวัดนครศรีธรรมราช 1 แห่ง"), ["นครศรีธรรมราช"]);
  // สมุทรสงคราม vs สมุทรสาคร vs สมุทรปราการ
  assert.deepEqual(extractProvincesFromText("จังหวัดสมุทรสงคราม"), ["สมุทรสงคราม"]);
  assert.deepEqual(extractProvincesFromText("จังหวัดสมุทรปราการ"), ["สมุทรปราการ"]);
});

test("multiple provinces in one string are all found, deduplicated, in order", () => {
  assert.deepEqual(
    extractProvincesFromText("จังหวัดเลย และจังหวัดขอนแก่น และจังหวัดเลย"),
    ["เลย", "ขอนแก่น"]
  );
});

test("no false positives without the จังหวัด anchor", () => {
  // "ตาก" and "เลย" are common Thai words; bare mentions must NOT match.
  assert.deepEqual(extractProvincesFromText("ตากแดดให้แห้งเลยทันที"), []);
  assert.deepEqual(extractProvincesFromText("โครงการก่อสร้างทั่วประเทศ"), []);
  assert.deepEqual(extractProvincesFromText(""), []);
});

test("primaryProvince returns the first match, or null", () => {
  assert.equal(primaryProvince("จังหวัดเชียงราย และจังหวัดเชียงใหม่"), "เชียงราย");
  assert.equal(primaryProvince("ไม่มีจังหวัดที่รู้จักในนี้"), null);
});
