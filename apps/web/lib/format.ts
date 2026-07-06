// Shared Thai-language number formatters. The codebase already uses
// "฿X พันล้าน / ล้านล้าน" in StatStrip/Treemap/Sunburst; this centralises the
// same convention so views stop drifting into English "B"/"M" suffixes.

/**
 * Format a THB amount with Thai magnitude words:
 *   >= 1e12 → "฿12.98 ล้านล้าน"
 *   >= 1e9  → "฿423.8 พันล้าน"
 *   >= 1e6  → "฿45 ล้าน"      (integer — decimals add noise below พันล้าน)
 *   else    → "฿920,000"
 */
export function formatBahtThai(value: number): string {
  const neg = value < 0;
  const abs = Math.abs(value);
  let body: string;
  if (abs >= 1e12) body = `${(abs / 1e12).toFixed(2)} ล้านล้าน`;
  else if (abs >= 1e9) body = `${(abs / 1e9).toFixed(1)} พันล้าน`;
  else if (abs >= 1e6) body = `${Math.round(abs / 1e6).toLocaleString("th-TH")} ล้าน`;
  else body = abs.toLocaleString("th-TH");
  return `${neg ? "-" : ""}฿${body}`;
}

/**
 * Compact Thai variant for tight spaces (treemap cells, filter chips):
 * "฿633 พันล." / "฿45 ล." / "฿1.2 ล้านล." — still Thai, never "B"/"M"/"T".
 */
export function formatBahtThaiCompact(value: number): string {
  const neg = value < 0;
  const abs = Math.abs(value);
  let body: string;
  if (abs >= 1e12) body = `${(abs / 1e12).toFixed(1)} ล้านล.`;
  else if (abs >= 1e9) body = `${Math.round(abs / 1e9).toLocaleString("th-TH")} พันล.`;
  else if (abs >= 1e6) body = `${Math.round(abs / 1e6).toLocaleString("th-TH")} ล.`;
  else body = abs.toLocaleString("th-TH");
  return `${neg ? "-" : ""}฿${body}`;
}

/** Compact percentage, e.g. 7.9 → "7.9%". Clamps tiny values to "<0.1%" so a
 *  non-zero share never rounds away to "0.0%". */
export function formatPct(value: number, digits = 1): string {
  if (value > 0 && value < 0.1) return "<0.1%";
  return `${value.toFixed(digits)}%`;
}

function trimmedUnit(n: number, decimals: number): string {
  // Round to `decimals` places, then drop trailing zeros: 2.0 → "2", 2.15 → "2.2".
  return Number(n.toFixed(decimals)).toLocaleString("th-TH", {
    maximumFractionDigits: decimals,
  });
}

/**
 * Split a THB amount into a friendly abbreviation + the exact figure, e.g.
 *   2_000_000_000 → { short: "฿2 พันล้าน",  full: "2,000,000,000 บาท" }
 *   155_000_000   → { short: "฿155 ล้าน",   full: "155,000,000 บาท" }
 * Render as "฿2 พันล้าน (2,000,000,000 บาท)" — the abbreviation is scannable,
 * the exact number keeps it verifiable (civic-transparency requirement).
 */
export function bahtWithExact(value: number): { short: string; full: string } {
  const neg = value < 0;
  const abs = Math.abs(value);
  let short: string;
  if (abs >= 1e12) short = `฿${trimmedUnit(abs / 1e12, 2)} ล้านล้าน`;
  else if (abs >= 1e9) short = `฿${trimmedUnit(abs / 1e9, 1)} พันล้าน`;
  else if (abs >= 1e6) short = `฿${trimmedUnit(abs / 1e6, 0)} ล้าน`;
  else short = `฿${abs.toLocaleString("th-TH")}`;
  if (neg) short = "-" + short;
  return { short, full: `${Math.round(abs).toLocaleString("th-TH")} บาท` };
}

/** One-string form: "฿2 พันล้าน (2,000,000,000 บาท)". */
export function formatBahtThaiWithExact(value: number): string {
  const { short, full } = bahtWithExact(value);
  return `${short} (${full})`;
}
