"use client";

import { useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { useVolatility } from "@/lib/api/hooks";
import { date, pct } from "@/lib/format";
import { usePalette } from "@/lib/use-palette";
import { ChartCard } from "@/components/common/chart-card";
import { Empty, QueryState, Warnings } from "@/components/common/states";
import { Segmented } from "@/components/common/segmented";
import { TooltipBox, axisTick } from "@/components/charts/chart-tooltip";

type VolKey = "vol_21d" | "vol_63d" | "vol_252d" | "vol_ewma";
const METRICS = [
  { value: "vol_21d", label: "21d" },
  { value: "vol_63d", label: "63d" },
  { value: "vol_252d", label: "252d" },
  { value: "vol_ewma", label: "EWMA" },
] as const;

const shortDate = (iso: string) => date(iso).replace(/, \d{4}$/, "");

export function VolatilityTab() {
  const q = useVolatility();
  const c = usePalette();
  const s2 = c.series2; // categorical slot 2, validated against portfolio blue
  const [metric, setMetric] = useState<VolKey>("vol_63d");

  return (
    <QueryState q={q} loadingClass="h-[480px]">
      {(d) => {
        const metricLabel = metric === "vol_ewma" ? `EWMA (λ = ${d.ewma_lambda})` : `${metric.slice(4)} realized`;
        const bars = [...d.holdings].sort((a, b) => b[metric] - a[metric]);
        return (
          <div className="flex flex-col gap-4">
            <Warnings warnings={d.warnings} />
            <ChartCard
              title="Portfolio rolling volatility"
              description={`Annualized std of daily pro forma NAV returns (current holdings held constant). Dashed line: today's ex-ante vol (${pct(d.ex_ante_vol)}).`}
            >
              {d.portfolio_rolling.length ? (
                <div className="h-72" data-testid="rolling-vol-chart">
                  <ResponsiveContainer>
                    <LineChart data={d.portfolio_rolling} margin={{ top: 8, right: 16, bottom: 0, left: 0 }}>
                      <CartesianGrid stroke={c.grid} vertical={false} />
                      <XAxis
                        dataKey="date"
                        tickFormatter={shortDate}
                        tick={axisTick(c.axis)}
                        minTickGap={48}
                        stroke={c.grid}
                      />
                      <YAxis
                        tickFormatter={(v: number) => pct(v, 0)}
                        tick={axisTick(c.axis)}
                        width={52}
                        stroke={c.grid}
                        label={{
                          value: "Volatility (ann., %)",
                          angle: -90,
                          position: "insideLeft",
                          fill: c.axis,
                          fontSize: 11,
                          dy: 60,
                        }}
                      />
                      <Tooltip
                        content={({ active, payload }) => {
                          const p = payload?.[0]?.payload as (typeof d.portfolio_rolling)[number] | undefined;
                          if (!active || !p) return null;
                          return (
                            <TooltipBox
                              title={date(p.date)}
                              rows={[
                                { label: "63d", value: pct(p.vol_63d, 2), color: c.portfolio },
                                { label: "21d", value: pct(p.vol_21d, 2), color: s2 },
                                {
                                  label: "Ex-ante (today)",
                                  value: pct(d.ex_ante_vol, 2),
                                  color: c.benchmark,
                                  dashed: true,
                                },
                              ]}
                            />
                          );
                        }}
                      />
                      <Legend
                        verticalAlign="top"
                        align="right"
                        height={24}
                        iconType="plainline"
                        wrapperStyle={{ fontSize: 12 }}
                      />
                      <ReferenceLine
                        y={d.ex_ante_vol}
                        stroke={c.benchmark}
                        strokeDasharray="5 4"
                      />
                      <Line
                        name="63d"
                        dataKey="vol_63d"
                        stroke={c.portfolio}
                        strokeWidth={2}
                        dot={false}
                        isAnimationActive={false}
                        connectNulls={false}
                      />
                      <Line
                        name="21d"
                        dataKey="vol_21d"
                        stroke={s2}
                        strokeWidth={2}
                        dot={false}
                        isAnimationActive={false}
                        connectNulls={false}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <Empty>Not enough history for rolling volatility.</Empty>
              )}
            </ChartCard>
            <ChartCard
              title={`Volatility by holding (${metricLabel}, annualized)`}
              description="Single-name vol of daily returns. EWMA weights recent days more (λ = 0.94, RiskMetrics)."
              action={<Segmented label="Volatility measure" value={metric} options={METRICS} onChange={setMetric} />}
            >
              <div className="h-80" data-testid="holding-vol-chart">
                <ResponsiveContainer>
                  <BarChart data={bars} margin={{ top: 8, right: 8, bottom: 8, left: 0 }}>
                    <CartesianGrid stroke={c.grid} vertical={false} />
                    <XAxis
                      dataKey="ticker"
                      tick={axisTick(c.axis)}
                      stroke={c.grid}
                      interval={0}
                      angle={-45}
                      textAnchor="end"
                      height={44}
                    />
                    <YAxis
                      tickFormatter={(v: number) => pct(v, 0)}
                      tick={axisTick(c.axis)}
                      stroke={c.grid}
                      width={52}
                      label={{
                        value: "Volatility (ann., %)",
                        angle: -90,
                        position: "insideLeft",
                        fill: c.axis,
                        fontSize: 11,
                        dy: 50,
                      }}
                    />
                    <Tooltip
                      cursor={{ fill: "var(--muted)", opacity: 0.5 }}
                      content={({ active, payload }) => {
                        const r = payload?.[0]?.payload as (typeof bars)[number] | undefined;
                        if (!active || !r) return null;
                        return (
                          <TooltipBox
                            title={`${r.ticker} · ${r.sector}`}
                            rows={[
                              { label: "21d", value: pct(r.vol_21d) },
                              { label: "63d", value: pct(r.vol_63d) },
                              { label: "252d", value: pct(r.vol_252d) },
                              { label: "EWMA", value: pct(r.vol_ewma) },
                            ]}
                          />
                        );
                      }}
                    />
                    <Bar dataKey={metric} fill={c.portfolio} radius={[4, 4, 0, 0]} isAnimationActive={false} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </ChartCard>
          </div>
        );
      }}
    </QueryState>
  );
}
