"use client";

import { useState } from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { usePerformance, type PerfRange } from "@/lib/api/hooks";
import { date, money, pct, signedPct } from "@/lib/format";
import { usePalette } from "@/lib/use-palette";
import { ChartCard } from "@/components/common/chart-card";
import { Empty, QueryState, Warnings } from "@/components/common/states";
import { Segmented } from "@/components/common/segmented";
import { TooltipBox, axisTick } from "./chart-tooltip";

const RANGES = [
  { value: "1M", label: "1M" },
  { value: "3M", label: "3M" },
  { value: "YTD", label: "YTD" },
  { value: "1Y", label: "1Y" },
  { value: "ALL", label: "2Y" },
] as const;

const shortDate = (iso: string) => date(iso).replace(/, \d{4}$/, "");

export function PerformanceCharts() {
  const [range, setRange] = useState<PerfRange>("1Y");
  const q = usePerformance(range);
  const c = usePalette();
  const picker = <Segmented label="Performance range" value={range} options={RANGES} onChange={setRange} />;

  return (
    <div className="grid grid-cols-3 gap-4">
      <ChartCard
        className="col-span-2"
        title="Cumulative return vs SPY"
        description="Pro forma (current holdings held constant), % from the start of the range"
        action={picker}
      >
        <QueryState q={q} loadingClass="h-72">
          {(d) => {
            if (!d.points.length) return <Empty>No performance data for this range.</Empty>;
            const last = d.points[d.points.length - 1];
            return (
              <>
                <Warnings warnings={d.warnings} />
                <div className="h-72" data-testid="performance-chart">
                  <ResponsiveContainer>
                    <LineChart data={d.points} margin={{ top: 8, right: 16, bottom: 0, left: 0 }}>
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
                          value: "Cumulative return (%)",
                          angle: -90,
                          position: "insideLeft",
                          fill: c.axis,
                          fontSize: 11,
                          dy: 60,
                        }}
                      />
                      <Tooltip
                        content={({ active, payload }) => {
                          const p = payload?.[0]?.payload as (typeof d.points)[number] | undefined;
                          if (!active || !p) return null;
                          return (
                            <TooltipBox
                              title={date(p.date)}
                              rows={[
                                { label: "Fund (pro forma)", value: signedPct(p.cum_return, 2), color: c.portfolio },
                                {
                                  label: d.benchmark,
                                  value: signedPct(p.benchmark_cum_return, 2),
                                  color: c.benchmark,
                                  dashed: true,
                                },
                                { label: "NAV", value: money(p.nav) },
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
                      <Line
                        name="Fund (pro forma)"
                        dataKey="cum_return"
                        stroke={c.portfolio}
                        strokeWidth={2}
                        dot={false}
                        isAnimationActive={false}
                      />
                      <Line
                        name={d.benchmark}
                        dataKey="benchmark_cum_return"
                        stroke={c.benchmark}
                        strokeWidth={2}
                        strokeDasharray="5 4"
                        dot={false}
                        isAnimationActive={false}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
                <p className="mt-2 text-xs text-muted-foreground tabular-nums">
                  Range end: fund {signedPct(last.cum_return, 1)} vs {d.benchmark}{" "}
                  {signedPct(last.benchmark_cum_return, 1)}
                </p>
              </>
            );
          }}
        </QueryState>
      </ChartCard>

      <ChartCard title="Drawdown (underwater)" description="Pro forma NAV ÷ running peak within the range − 1">
        <QueryState q={q} loadingClass="h-72">
          {(d) =>
            d.points.length ? (
              <div className="h-72" data-testid="drawdown-chart">
                <ResponsiveContainer>
                  <AreaChart data={d.points} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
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
                      width={48}
                      stroke={c.grid}
                      domain={["dataMin", 0]}
                      label={{
                        value: "Drawdown (%)",
                        angle: -90,
                        position: "insideLeft",
                        fill: c.axis,
                        fontSize: 11,
                        dy: 40,
                      }}
                    />
                    <Tooltip
                      content={({ active, payload }) => {
                        const p = payload?.[0]?.payload as (typeof d.points)[number] | undefined;
                        if (!active || !p) return null;
                        return (
                          <TooltipBox
                            title={date(p.date)}
                            rows={[{ label: "Drawdown", value: pct(p.drawdown, 2), color: c.negative }]}
                          />
                        );
                      }}
                    />
                    <Area
                      dataKey="drawdown"
                      stroke={c.negative}
                      fill={c.negative}
                      fillOpacity={0.15}
                      strokeWidth={2}
                      isAnimationActive={false}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <Empty>No drawdown data for this range.</Empty>
            )
          }
        </QueryState>
      </ChartCard>
    </div>
  );
}
