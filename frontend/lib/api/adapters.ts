// Thin, display-only adapters: labels and grouping. No risk math lives here.
import type { Schemas } from "./client";

export type LimitRow = Schemas["LimitRow"];
export type ContributionRow = Schemas["ContributionRow"];

const LIMIT_LABELS: Record<string, string> = {
  single_name_max_abs_weight: "Single-name weight",
  sector_max_gross: "Sector gross",
  sector_max_net: "Sector net",
  gross_exposure_max: "Gross exposure",
  net_exposure_max: "Net exposure",
  top10_max_gross_share: "Top-10 share of gross",
  var_99_1d_max_pct_nav: "1-day 99% VaR",
  portfolio_vol_annual_max: "Ex-ante volatility",
  single_name_max_pctr: "Single-name risk share",
  beta_to_spy_max_abs: "|Beta| to SPY",
  days_to_liquidate_max: "Days to liquidate",
};

/** Limits whose value is a count of days rather than a decimal share. */
export const DAY_LIMITS = new Set(["days_to_liquidate_max"]);
/** Limits whose value is a plain ratio (beta). */
export const RATIO_LIMITS = new Set(["beta_to_spy_max_abs"]);

export function limitLabel(id: string): string {
  return LIMIT_LABELS[id] ?? id;
}

/** "position:AAPL" -> "AAPL", "sector:Information Technology" -> "Information Technology", "portfolio" -> "Portfolio" */
export function scopeLabel(scope: string): string {
  const [kind, name] = scope.split(":", 2);
  return name ?? kind.charAt(0).toUpperCase() + kind.slice(1);
}

export function limitTitle(c: LimitRow): string {
  return c.scope === "portfolio" ? limitLabel(c.limit_id) : `${limitLabel(c.limit_id)} · ${scopeLabel(c.scope)}`;
}

/** Top-N rows by |pctr| plus an "Other" row whose values are plain sums of the rest (display aggregation only). */
export function topNWithOther(rows: ContributionRow[], n = 15): ContributionRow[] {
  const sorted = [...rows].sort((a, b) => Math.abs(b.pctr) - Math.abs(a.pctr));
  if (sorted.length <= n) return sorted;
  const rest = sorted.slice(n);
  const other: ContributionRow = {
    key: `Other (${rest.length})`,
    sector: null,
    weight: rest.reduce((s, r) => s + r.weight, 0),
    mctr: null,
    ctr: rest.reduce((s, r) => s + r.ctr, 0),
    pctr: rest.reduce((s, r) => s + r.pctr, 0),
  };
  return [...sorted.slice(0, n), other];
}
