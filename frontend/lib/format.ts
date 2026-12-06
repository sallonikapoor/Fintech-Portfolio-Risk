// Number formatting. The API returns decimals (0.12 = 12%) and USD floats; formatting is display-only.

const DASH = "—";
const isNum = (v: number | null | undefined): v is number => typeof v === "number" && Number.isFinite(v);

/** $1.23B / $45.6M / $12.3K / $950 */
export function money(v: number | null | undefined): string {
  if (!isNum(v)) return DASH;
  const a = Math.abs(v);
  const sign = v < 0 ? "-" : "";
  if (a >= 1e9) return `${sign}$${(a / 1e9).toFixed(2)}B`;
  if (a >= 1e6) return `${sign}$${(a / 1e6).toFixed(1)}M`;
  if (a >= 1e3) return `${sign}$${(a / 1e3).toFixed(1)}K`;
  return `${sign}$${a.toFixed(0)}`;
}

/** Decimal to percent: 0.123 -> "12.3%" (digits configurable). */
export function pct(v: number | null | undefined, digits = 1): string {
  if (!isNum(v)) return DASH;
  return new Intl.NumberFormat("en-US", {
    style: "percent",
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(v);
}

/** Percent with an explicit + sign for positive values: "+1.2%". */
export function signedPct(v: number | null | undefined, digits = 1): string {
  if (!isNum(v)) return DASH;
  return (v > 0 ? "+" : "") + pct(v, digits);
}

/** Ratios and betas: 2 dp. */
export function ratio(v: number | null | undefined, digits = 2): string {
  if (!isNum(v)) return DASH;
  return v.toFixed(digits);
}

/** Integer-ish counts and share quantities with thousands separators. */
export function count(v: number | null | undefined): string {
  if (!isNum(v)) return DASH;
  return new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(v);
}

/** Prices: $123.45 */
export function price(v: number | null | undefined): string {
  if (!isNum(v)) return DASH;
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(v);
}

/** ISO date "2026-12-04" -> "Dec 4, 2026" (parsed as a calendar date, no timezone shift). */
export function date(iso: string | null | undefined): string {
  if (!iso) return DASH;
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }).format(
    new Date(Date.UTC(y, m - 1, d)),
  );
}
