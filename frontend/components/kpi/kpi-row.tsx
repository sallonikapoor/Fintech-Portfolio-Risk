"use client";

import { Info } from "lucide-react";
import { useSummary } from "@/lib/api/hooks";
import { money, pct, signedPct } from "@/lib/format";
import { Card } from "@/components/ui/card";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { ErrorState, Loading, Warnings } from "@/components/common/states";

// Definitions mirror docs/METHODOLOGY.md.
function StatCard({ label, value, sub, help }: { label: string; value: string; sub?: string; help: string }) {
  return (
    <Card className="gap-1 px-4 py-3">
      <div className="flex items-center gap-1 text-xs text-muted-foreground">
        {label}
        <Tooltip>
          <TooltipTrigger aria-label={`About ${label}`} className="text-muted-foreground/70 hover:text-foreground">
            <Info className="size-3" />
          </TooltipTrigger>
          <TooltipContent className="max-w-64 text-xs">{help}</TooltipContent>
        </Tooltip>
      </div>
      <div className="text-xl font-semibold tracking-tight">{value}</div>
      {sub && <div className="text-xs text-muted-foreground tabular-nums">{sub}</div>}
    </Card>
  );
}

export function KpiRow() {
  const q = useSummary();
  if (q.isPending) return <Loading className="h-48" />;
  if (q.error || !q.data) return <ErrorState error={q.error} />;
  const s = q.data;
  return (
    <>
      <Warnings warnings={s.warnings} />
      <div className="grid grid-cols-4 gap-3" data-testid="kpi-row">
        <StatCard
          label="NAV"
          value={money(s.nav)}
          sub={`Cash ${money(s.cash)}`}
          help="Net asset value. Cash = NAV − Σ position market value; cash earns 0."
        />
        <StatCard
          label="Gross / Net exposure"
          value={`${pct(s.gross_exposure, 0)} / ${pct(s.net_exposure, 0)}`}
          sub={`Long ${pct(s.long_exposure, 0)} · Short ${pct(s.short_exposure, 0)}`}
          help="Gross = Σ|w|, Net = Σw, where w = market value / NAV."
        />
        <StatCard
          label="Holdings / Sectors"
          value={`${s.holdings_count} / ${s.sectors_count}`}
          sub="GICS sectors with exposure"
          help="Positions held, and GICS sectors with non-zero gross exposure (Fixed Income and Multi-Sector excluded)."
        />
        <StatCard
          label="YTD return"
          value={signedPct(s.returns.YTD)}
          sub={`1D ${signedPct(s.returns["1D"], 2)} · 1Y ${signedPct(s.returns["1Y"])}`}
          help="Pro forma NAV return since the last close of the prior year, current holdings held constant."
        />
        <StatCard
          label="Volatility (63d realized)"
          value={pct(s.realized_vol["63d"])}
          sub={`Ex-ante ${pct(s.ex_ante_vol)} (${s.default_method === "factor" ? "factor model" : "Ledoit-Wolf"})`}
          help="Annualized std of the last 63 daily pro forma NAV returns. Ex-ante = √(wᵀΣw)·√252."
        />
        <StatCard
          label="Max drawdown"
          value={pct(s.max_drawdown)}
          sub={`Current ${pct(s.current_drawdown)}`}
          help="Worst peak-to-trough fall of the pro forma NAV series over the cached history."
        />
        <StatCard
          label="1-day 99% VaR (hist)"
          value={pct(s.var.hist_99, 2)}
          sub={`${money(s.var.hist_99_usd)} · Param ${pct(s.var.param_99, 2)} · ES ${pct(s.var.es_975, 2)}`}
          help="Loss not exceeded on 99% of the last 500 days (constant weights). Parametric = z·σ. ES 97.5% = mean loss beyond the 2.5% tail."
        />
        <StatCard
          label="Beta to SPY / Tracking error"
          value={`${s.beta_to_spy.toFixed(2)} / ${pct(s.tracking_error)}`}
          sub="252d OLS beta · ex-ante TE vs SPY"
          help="Beta = cov(r_p, r_SPY)/var(r_SPY) over 252 days. TE = √((w − w_SPY)ᵀΣ(w − w_SPY))·√252."
        />
      </div>
    </>
  );
}
