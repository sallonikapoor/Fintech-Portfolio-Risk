"use client";

import { useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { useFactors, type Method } from "@/lib/api/hooks";
import { pct, ratio } from "@/lib/format";
import { usePalette } from "@/lib/use-palette";
import { ChartCard } from "@/components/common/chart-card";
import { Empty, QueryState, Warnings } from "@/components/common/states";
import { Segmented } from "@/components/common/segmented";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { TooltipBox, axisTick } from "@/components/charts/chart-tooltip";

const METHODS = [
  { value: "factor", label: "Factor model" },
  { value: "historical", label: "Ledoit-Wolf" },
] as const;

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <Card className="gap-1 px-4 py-3">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="text-xl font-semibold tracking-tight">{value}</div>
      {sub && <div className="text-xs text-muted-foreground">{sub}</div>}
    </Card>
  );
}

export function FactorsTab() {
  const [method, setMethod] = useState<Method>("factor");
  const q = useFactors(method);
  const c = usePalette();
  return (
    <QueryState q={q} loadingClass="h-[480px]">
      {(d) => {
        if (!d.available) {
          return (
            <>
              <Warnings warnings={d.warnings} />
              <Empty>Factor model not available: factor ETF prices are missing from the cache.</Empty>
            </>
          );
        }
        const fShare = d.factor_share ?? 0;
        const sShare = d.specific_share ?? 0;
        return (
          <div className="flex flex-col gap-4">
            <Warnings warnings={d.warnings} />
            <div className="grid grid-cols-4 gap-3">
              <Stat label="Factor share of variance" value={pct(d.factor_share, 0)} sub="xᵀFx ÷ σ²" />
              <Stat label="Specific (stock-picking) share" value={pct(d.specific_share, 0)} sub="wᵀDw ÷ σ²" />
              <Stat label="Total vol (factor model, ann.)" value={pct(d.total_vol_annual)} />
              <Card className="gap-1 px-4 py-3">
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  Tracking error vs SPY (ann.)
                </div>
                <div className="text-xl font-semibold tracking-tight" data-testid="tracking-error">
                  {pct(d.tracking_error)}
                </div>
                <Segmented label="Tracking error covariance" value={method} options={METHODS} onChange={setMethod} />
              </Card>
            </div>
            <ChartCard
              title="Factor vs specific variance"
              description="Share of ex-ante portfolio variance (factor model). Shares sum to 100%."
            >
              <div
                className="flex h-8 w-full overflow-hidden rounded-md"
                role="img"
                aria-label={`Factor ${pct(fShare, 0)}, specific ${pct(sShare, 0)}`}
              >
                <div
                  className="flex items-center px-2 text-xs font-medium text-white"
                  style={{ width: `${Math.max(fShare, 0) * 100}%`, background: c.portfolio }}
                >
                  Factor {pct(fShare, 0)}
                </div>
                <div
                  className="ml-0.5 flex items-center px-2 text-xs font-medium text-white"
                  style={{ width: `${Math.max(sShare, 0) * 100}%`, background: c.benchmark }}
                >
                  Specific {pct(sShare, 0)}
                </div>
              </div>
            </ChartCard>
            <div className="grid grid-cols-5 gap-4">
              <ChartCard
                className="col-span-3"
                title="Portfolio beta to each factor"
                description="x = Bᵀw from 252d OLS on ETF-proxy factor returns (factor model: ETF proxies)."
              >
                <div className="h-80" data-testid="factor-chart">
                  <ResponsiveContainer>
                    <BarChart data={d.factors} margin={{ top: 8, right: 8, bottom: 8, left: 0 }}>
                      <CartesianGrid stroke={c.grid} vertical={false} />
                      <XAxis dataKey="factor" tick={axisTick(c.axis)} stroke={c.grid} interval={0} />
                      <YAxis
                        tickFormatter={(v: number) => v.toFixed(2)}
                        tick={axisTick(c.axis)}
                        stroke={c.grid}
                        width={52}
                        label={{
                          value: "Beta (unitless)",
                          angle: -90,
                          position: "insideLeft",
                          fill: c.axis,
                          fontSize: 11,
                          dy: 40,
                        }}
                      />
                      <ReferenceLine y={0} stroke={c.axis} />
                      <Tooltip
                        cursor={{ fill: "var(--muted)", opacity: 0.5 }}
                        content={({ active, payload }) => {
                          const r = payload?.[0]?.payload as (typeof d.factors)[number] | undefined;
                          if (!active || !r) return null;
                          return (
                            <TooltipBox
                              title={r.factor}
                              rows={[
                                { label: "Exposure (beta)", value: ratio(r.exposure, 3), color: c.portfolio },
                                { label: "Share of variance", value: pct(r.variance_share, 1) },
                              ]}
                            />
                          );
                        }}
                      />
                      <Bar dataKey="exposure" radius={4} isAnimationActive={false}>
                        {d.factors.map((f) => (
                          <Cell key={f.factor} fill={c.portfolio} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </ChartCard>
              <ChartCard
                className="col-span-2"
                title="Per-factor contribution"
                description="Negative shares mean the factor hedges the book."
              >
                <Table data-testid="factor-table">
                  <TableHeader>
                    <TableRow>
                      <TableHead className="text-xs">Factor</TableHead>
                      <TableHead className="text-right text-xs">Beta</TableHead>
                      <TableHead className="text-right text-xs">Share of variance</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {d.factors.map((f) => (
                      <TableRow key={f.factor}>
                        <TableCell className="py-1.5 text-xs font-medium">{f.factor}</TableCell>
                        <TableCell className="py-1.5 text-right text-xs tabular-nums">{ratio(f.exposure, 3)}</TableCell>
                        <TableCell className="py-1.5 text-right text-xs tabular-nums">
                          {pct(f.variance_share, 1)}
                        </TableCell>
                      </TableRow>
                    ))}
                    <TableRow>
                      <TableCell className="py-1.5 text-xs font-medium">Specific</TableCell>
                      <TableCell className="py-1.5 text-right text-xs">—</TableCell>
                      <TableCell className="py-1.5 text-right text-xs tabular-nums">
                        {pct(d.specific_share, 1)}
                      </TableCell>
                    </TableRow>
                  </TableBody>
                </Table>
              </ChartCard>
            </div>
          </div>
        );
      }}
    </QueryState>
  );
}
