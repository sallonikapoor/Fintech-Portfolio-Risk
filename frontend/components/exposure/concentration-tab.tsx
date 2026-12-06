"use client";

import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { useConcentration, useLimits } from "@/lib/api/hooks";
import { count, pct, ratio } from "@/lib/format";
import { usePalette } from "@/lib/use-palette";
import { ChartCard } from "@/components/common/chart-card";
import { Empty, QueryState, Warnings } from "@/components/common/states";
import { StatusBadge, type Status } from "@/components/common/status-badge";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { TooltipBox, axisTick } from "@/components/charts/chart-tooltip";

function Stat({ label, value, sub }: { label: string; value: string; sub?: React.ReactNode }) {
  return (
    <Card className="gap-1 px-4 py-3">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="text-xl font-semibold tracking-tight">{value}</div>
      {sub && <div className="text-xs text-muted-foreground">{sub}</div>}
    </Card>
  );
}

export function ConcentrationTab() {
  const q = useConcentration(10);
  const limits = useLimits("all");
  const c = usePalette();
  const top10Check = limits.data?.checks.find((x) => x.limit_id === "top10_max_gross_share");

  return (
    <QueryState q={q} loadingClass="h-[480px]">
      {(d) => {
        const chartRows = d.top.map((t) => ({ ...t, abs: Math.abs(t.weight) }));
        return (
          <div className="flex flex-col gap-4">
            <Warnings warnings={d.warnings} />
            <div className="grid grid-cols-4 gap-3" data-testid="concentration-stats">
              <Stat label="Top 5 share of gross" value={pct(d.top5_share)} />
              <Stat
                label="Top 10 share of gross"
                value={pct(d.top10_share)}
                sub={
                  top10Check && (
                    <span className="inline-flex items-center gap-2">
                      limit {pct(top10Check.limit, 0)} · <StatusBadge status={top10Check.status as Status} />
                    </span>
                  )
                }
              />
              <Stat label="HHI (gross-normalized)" value={ratio(d.hhi, 4)} sub="Σ hᵢ², hᵢ = |wᵢ| ÷ Σ|w|" />
              <Stat
                label="Effective number of positions"
                value={ratio(d.effective_n, 1)}
                sub={`1 ÷ HHI · ${d.positions} positions held`}
              />
            </div>
            <div className="grid grid-cols-5 gap-4">
              <ChartCard
                className="col-span-3"
                title={`Top ${d.top_n} positions by |weight|`}
                description="% of NAV."
                action={
                  <div className="flex gap-3 text-xs text-muted-foreground" aria-label="Legend">
                    <span className="inline-flex items-center gap-1">
                      <span className="size-2.5 rounded-sm" style={{ background: c.positive }} aria-hidden /> Long
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span className="size-2.5 rounded-sm" style={{ background: c.negative }} aria-hidden /> Short
                    </span>
                  </div>
                }
              >
                {chartRows.length ? (
                  <div style={{ height: chartRows.length * 28 + 70 }} data-testid="top-chart">
                    <ResponsiveContainer>
                      <BarChart
                        data={chartRows}
                        layout="vertical"
                        barCategoryGap={4}
                        margin={{ top: 0, right: 16, bottom: 16, left: 0 }}
                      >
                        <CartesianGrid stroke={c.grid} horizontal={false} />
                        <XAxis
                          type="number"
                          tickFormatter={(v: number) => pct(v, 0)}
                          tick={axisTick(c.axis)}
                          stroke={c.grid}
                          label={{
                            value: "|Weight| (% of NAV)",
                            position: "insideBottom",
                            offset: -10,
                            fill: c.axis,
                            fontSize: 11,
                          }}
                        />
                        <YAxis
                          type="category"
                          dataKey="ticker"
                          width={60}
                          tick={axisTick(c.axis)}
                          stroke={c.grid}
                          interval={0}
                        />
                        <Tooltip
                          cursor={{ fill: "var(--muted)", opacity: 0.5 }}
                          content={({ active, payload }) => {
                            const r = payload?.[0]?.payload as (typeof chartRows)[number] | undefined;
                            if (!active || !r) return null;
                            return (
                              <TooltipBox
                                title={`${r.ticker} · ${r.name}`}
                                rows={[
                                  {
                                    label: "Weight",
                                    value: pct(r.weight),
                                    color: r.side === "long" ? c.positive : c.negative,
                                  },
                                  { label: "Share of gross", value: pct(r.share_of_gross) },
                                  { label: "Sector", value: r.sector },
                                ]}
                              />
                            );
                          }}
                        />
                        <Bar dataKey="abs" radius={4} isAnimationActive={false}>
                          {chartRows.map((r) => (
                            <Cell key={r.ticker} fill={r.side === "long" ? c.positive : c.negative} />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                ) : (
                  <Empty>No positions.</Empty>
                )}
              </ChartCard>
              <ChartCard className="col-span-2" title={`Top ${d.top_n} table`}>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="text-xs">Ticker</TableHead>
                      <TableHead className="text-xs">Side</TableHead>
                      <TableHead className="text-right text-xs">Weight</TableHead>
                      <TableHead className="text-right text-xs">Share of gross</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {d.top.map((t) => (
                      <TableRow key={t.ticker}>
                        <TableCell className="py-1.5 text-xs font-medium" title={t.name}>
                          {t.ticker}
                        </TableCell>
                        <TableCell className="py-1.5 text-xs">{t.side}</TableCell>
                        <TableCell className="py-1.5 text-right text-xs tabular-nums">{pct(t.weight)}</TableCell>
                        <TableCell className="py-1.5 text-right text-xs tabular-nums">
                          {pct(t.share_of_gross)}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </ChartCard>
            </div>
            <ChartCard
              title="Liquidity"
              description={`Days to liquidate = |shares| ÷ (${pct(d.participation, 0)} × 20-day average volume). Limit ${d.days_to_liquidate_max} days. Sorted slowest first.`}
            >
              <Table data-testid="liquidity-table">
                <TableHeader>
                  <TableRow>
                    <TableHead className="text-xs">Ticker</TableHead>
                    <TableHead className="text-right text-xs">Shares</TableHead>
                    <TableHead className="text-right text-xs">ADV (20d, shares)</TableHead>
                    <TableHead className="text-right text-xs">Days to liquidate</TableHead>
                    <TableHead className="text-right text-xs">Utilization</TableHead>
                    <TableHead className="text-xs">Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {d.liquidity.map((r) => (
                    <TableRow key={r.ticker}>
                      <TableCell className="py-1.5 text-xs font-medium">{r.ticker}</TableCell>
                      <TableCell className="py-1.5 text-right text-xs tabular-nums">{count(r.shares)}</TableCell>
                      <TableCell className="py-1.5 text-right text-xs tabular-nums">
                        {r.adv20 == null ? "no volume data" : count(r.adv20)}
                      </TableCell>
                      <TableCell className="py-1.5 text-right text-xs tabular-nums">
                        {r.days_to_liquidate == null ? "not checked" : r.days_to_liquidate.toFixed(2)}
                      </TableCell>
                      <TableCell className="py-1.5 text-right text-xs tabular-nums">{pct(r.utilization, 1)}</TableCell>
                      <TableCell className="py-1.5 text-xs">
                        {r.status ? <StatusBadge status={r.status} /> : "—"}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </ChartCard>
          </div>
        );
      }}
    </QueryState>
  );
}
