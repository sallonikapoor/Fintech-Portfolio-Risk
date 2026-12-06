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
import { useContributions, type ContribGroup, type Method } from "@/lib/api/hooks";
import { topNWithOther } from "@/lib/api/adapters";
import { pct, ratio } from "@/lib/format";
import { usePalette } from "@/lib/use-palette";
import { ChartCard } from "@/components/common/chart-card";
import { Empty, QueryState, Warnings } from "@/components/common/states";
import { Segmented } from "@/components/common/segmented";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { TooltipBox, axisTick } from "@/components/charts/chart-tooltip";

const METHODS = [
  { value: "factor", label: "Factor model" },
  { value: "historical", label: "Historical (Ledoit-Wolf)" },
] as const;
const GROUPS = [
  { value: "position", label: "Position" },
  { value: "sector", label: "Sector" },
  { value: "asset_class", label: "Asset class" },
] as const;

export function ContributionsTab() {
  const [method, setMethod] = useState<Method>("factor");
  const [groupBy, setGroupBy] = useState<ContribGroup>("position");
  const q = useContributions(method, groupBy);
  const c = usePalette();

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-4">
        <Segmented label="Covariance method" value={method} options={METHODS} onChange={setMethod} />
        <Segmented label="Group by" value={groupBy} options={GROUPS} onChange={setGroupBy} />
        {q.isFetching && !q.isPending && <span className="text-xs text-muted-foreground">Updating…</span>}
      </div>
      <QueryState q={q} loadingClass="h-[480px]">
        {(d) => {
          if (!d.rows.length) return <Empty>No contributions.</Empty>;
          const plot = topNWithOther(d.rows, 15);
          const sumPctr = d.rows.reduce((s, r) => s + r.pctr, 0);
          const sumCtr = d.rows.reduce((s, r) => s + r.ctr, 0);
          return (
            <>
              <Warnings warnings={d.warnings} />
              <div className="grid grid-cols-2 gap-4">
                <ChartCard
                  title="Risk contribution (PCTR, % of total risk)"
                  description={
                    <>
                      Top 15 by |PCTR| plus Other. Ex-ante vol {pct(d.sigma_annual)} (
                      {d.method === "factor" ? "factor model: ETF proxies" : "Ledoit-Wolf"}). Gray bars are hedges
                      (negative PCTR).
                    </>
                  }
                >
                  <div style={{ height: plot.length * 26 + 50 }} data-testid="pctr-chart">
                    <ResponsiveContainer>
                      <BarChart
                        data={plot}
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
                            value: "Share of portfolio risk (%)",
                            position: "insideBottom",
                            offset: -10,
                            fill: c.axis,
                            fontSize: 11,
                          }}
                        />
                        <YAxis
                          type="category"
                          dataKey="key"
                          width={groupBy === "position" ? 80 : 170}
                          tick={axisTick(c.axis)}
                          stroke={c.grid}
                          interval={0}
                        />
                        <ReferenceLine x={0} stroke={c.axis} />
                        <Tooltip
                          cursor={{ fill: "var(--muted)", opacity: 0.5 }}
                          content={({ active, payload }) => {
                            const r = payload?.[0]?.payload as (typeof plot)[number] | undefined;
                            if (!active || !r) return null;
                            return (
                              <TooltipBox
                                title={r.key}
                                rows={[
                                  {
                                    label: "PCTR",
                                    value: pct(r.pctr, 2),
                                    color: r.pctr >= 0 ? c.portfolio : c.neutral,
                                  },
                                  { label: "CTR (ann.)", value: pct(r.ctr, 2) },
                                  { label: "Weight", value: pct(r.weight) },
                                  ...(r.mctr != null ? [{ label: "MCTR (ann.)", value: ratio(r.mctr, 4) }] : []),
                                ]}
                              />
                            );
                          }}
                        />
                        <Bar dataKey="pctr" radius={4} isAnimationActive={false}>
                          {plot.map((r) => (
                            <Cell key={r.key} fill={r.pctr >= 0 ? c.portfolio : c.neutral} />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                  <p className="mt-1 text-xs tabular-nums text-muted-foreground" data-testid="pctr-sum">
                    Σ PCTR = {pct(sumPctr, 1)}
                  </p>
                </ChartCard>
                <ChartCard
                  title="P&L contribution (% of starting NAV)"
                  description="Shown side by side with risk once the P&L endpoint exists."
                >
                  <div
                    className="flex h-full min-h-64 flex-col items-center justify-center gap-2 rounded-md border border-dashed p-6 text-center text-sm text-muted-foreground"
                    data-testid="pnl-unavailable"
                  >
                    <span className="font-medium text-foreground">Not available from API</span>
                    <span>
                      <code className="text-xs">/api/pnl/contributions</code> is a Tier 2 endpoint and hasn&apos;t been
                      built yet. See docs/BACKEND_GAPS.md.
                    </span>
                  </div>
                </ChartCard>
              </div>
              <ChartCard
                title="Contribution table"
                description="MCTR and CTR are annualized. Σ CTR = portfolio vol; Σ PCTR = 100%."
              >
                <Table data-testid="contrib-table">
                  <TableHeader>
                    <TableRow>
                      <TableHead className="text-xs">{GROUPS.find((g) => g.value === groupBy)!.label}</TableHead>
                      {groupBy === "position" && <TableHead className="text-xs">Sector</TableHead>}
                      {["Weight", "MCTR", "CTR", "PCTR"].map((t) => (
                        <TableHead key={t} className="text-right text-xs">
                          {t}
                        </TableHead>
                      ))}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {d.rows.map((r) => (
                      <TableRow key={r.key}>
                        <TableCell className="py-1.5 text-xs font-medium">{r.key}</TableCell>
                        {groupBy === "position" && <TableCell className="py-1.5 text-xs">{r.sector}</TableCell>}
                        <TableCell className="py-1.5 text-right text-xs tabular-nums">{pct(r.weight)}</TableCell>
                        <TableCell className="py-1.5 text-right text-xs tabular-nums">
                          {r.mctr == null ? "—" : ratio(r.mctr, 4)}
                        </TableCell>
                        <TableCell className="py-1.5 text-right text-xs tabular-nums">{pct(r.ctr, 2)}</TableCell>
                        <TableCell className="py-1.5 text-right text-xs font-medium tabular-nums">
                          {pct(r.pctr, 1)}
                          {r.pctr < 0 && <span className="ml-1 text-muted-foreground">(hedge)</span>}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                  <TableFooter>
                    <TableRow>
                      <TableCell className="text-xs font-medium" colSpan={groupBy === "position" ? 4 : 3}>
                        Total (portfolio σ = {pct(d.sigma_annual, 2)})
                      </TableCell>
                      <TableCell className="text-right text-xs tabular-nums">{pct(sumCtr, 2)}</TableCell>
                      <TableCell className="text-right text-xs font-medium tabular-nums">{pct(sumPctr, 1)}</TableCell>
                    </TableRow>
                  </TableFooter>
                </Table>
              </ChartCard>
            </>
          );
        }}
      </QueryState>
    </div>
  );
}
