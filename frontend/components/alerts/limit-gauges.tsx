"use client";

import { useLimits } from "@/lib/api/hooks";
import { DAY_LIMITS, RATIO_LIMITS, limitLabel, limitTitle, type LimitRow } from "@/lib/api/adapters";
import { pct, ratio } from "@/lib/format";
import { ChartCard } from "@/components/common/chart-card";
import { Empty, QueryState } from "@/components/common/states";
import { STATUS_COLOR, StatusBadge } from "@/components/common/status-badge";

const MAX_UTIL = 1.5; // the bar spans 0–150%

function fmtValue(c: LimitRow, v: number) {
  if (DAY_LIMITS.has(c.limit_id)) return `${v.toFixed(2)}d`;
  if (RATIO_LIMITS.has(c.limit_id)) return ratio(v);
  return pct(v, 1);
}

function Gauge({ c, label }: { c: LimitRow; label: string }) {
  const width = Math.min(c.utilization, MAX_UTIL) / MAX_UTIL;
  return (
    <div className="grid grid-cols-[minmax(0,12rem)_1fr_6rem_7.5rem] items-center gap-3 py-1.5 text-sm">
      <div className="truncate" title={label}>
        {label}
      </div>
      <div
        className="relative h-2 rounded-full bg-muted"
        role="meter"
        aria-valuemin={0}
        aria-valuemax={MAX_UTIL * 100}
        aria-valuenow={Math.round(c.utilization * 100)}
        aria-label={`${label} utilization`}
        title={`${fmtValue(c, c.value)} of ${fmtValue(c, c.limit)} limit (${pct(c.utilization, 0)} used)`}
      >
        <div className="h-2 rounded-full" style={{ width: `${width * 100}%`, background: STATUS_COLOR[c.status] }} />
        <div className="absolute -top-1 h-4 w-px bg-foreground/50" style={{ left: `${100 / MAX_UTIL}%` }} aria-hidden />
      </div>
      <div className="text-right text-xs tabular-nums text-muted-foreground">
        {fmtValue(c, c.value)} / {fmtValue(c, c.limit)}
      </div>
      <div className="flex items-center justify-end gap-2 tabular-nums">
        <span className="text-xs font-medium">{pct(c.utilization, 0)}</span>
        <StatusBadge status={c.status} className="w-16" />
      </div>
    </div>
  );
}

export function LimitGauges() {
  const q = useLimits("all");
  return (
    <ChartCard
      id="limits"
      title="Limit utilization"
      description="Value ÷ limit. Tick marks 100%. Amber at ≥ 80% (warning), red above 100% (breach)."
    >
      <QueryState q={q} loadingClass="h-72">
        {(d) => {
          const portfolio = d.checks.filter((c) => c.scope === "portfolio");
          const scoped = d.checks.filter((c) => c.scope !== "portfolio" && c.status !== "ok");
          return (
            <div className="grid grid-cols-2 gap-8">
              <div>
                <div className="mb-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Portfolio limits
                </div>
                {portfolio.map((c) => (
                  <Gauge key={c.limit_id + c.scope} c={c} label={limitLabel(c.limit_id)} />
                ))}
              </div>
              <div>
                <div className="mb-1 flex items-center justify-between text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  <span>Position &amp; sector alerts</span>
                  <span className="normal-case">
                    <StatusBadge status="breach" /> {d.breaches} · <StatusBadge status="warning" /> {d.warnings_count}
                  </span>
                </div>
                {scoped.length ? (
                  scoped.map((c) => <Gauge key={c.limit_id + c.scope} c={c} label={limitTitle(c)} />)
                ) : (
                  <Empty>No position or sector limits at warning or breach.</Empty>
                )}
              </div>
            </div>
          );
        }}
      </QueryState>
    </ChartCard>
  );
}
