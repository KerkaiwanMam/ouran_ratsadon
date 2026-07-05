// Shared Thai-language number formatters. The codebase already uses
// "฿X พันล้าน / ล้านล้าน" in StatStrip/Treemap/Sunburst; this centralises the
// same convention so views stop drifting into English "B"/"M" suffixes.

/**
 * Format a THB amount with Thai magnitude words:
 *   >= 1e12 → "฿12.98 ล้านล้าน"
 *   >= 1e9  → "฿423.8 พันล้าน"
 *   >= 1e6  → "฿45.0 ล้าน"
 *   >= 1e3  → "฿12,000"
 *   else    → "฿920"
 */
export function formatBahtThai(value: number): string {
  const neg = value < 0;
  const abs = Math.abs(value);
  let body: string;
  if (abs >= 1e12) body = `${(abs / 1e12).toFixed(2)} ล้านล้าน`;
  else if (abs >= 1e9) body = `${(abs / 1e9).toFixed(1)} พันล้าน`;
  else if (abs >= 1e6) body = `${(abs / 1e6).toFixed(1)} ล้าน`;
  else body = abs.toLocaleString("th-TH");
  return `${neg ? "-" : ""}฿${body}`;
}

/** Compact percentage, e.g. 7.9 → "7.9%". Clamps tiny values to "<0.1%" so a
 *  non-zero share never rounds away to "0.0%". */
export function formatPct(value: number, digits = 1): string {
  if (value > 0 && value < 0.1) return "<0.1%";
  return `${value.toFixed(digits)}%`;
}
