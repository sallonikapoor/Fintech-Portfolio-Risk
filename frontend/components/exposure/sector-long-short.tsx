"use client";

import { useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ReferenceDot,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { useExposures, useLimits, type ExposureGroup } from "@/lib/api/hooks";
import { money, pct } from "@/lib/format";
import { usePalette } from "@/lib/use-palette";
import { ChartCard } from "@/components/common/chart-card";
import { Empty, QueryState, Warnings } from "@/components/common/states";
import { Segmented } from "@/components/common/segmented";
import { StatusBadge, type Status } from "@/components/common/status-badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { TooltipBox, axisTick } from "@/components/charts/chart-tooltip";

/** Net marker: a diamond with a 2px surface ring so it reads over the bars. */
function Diamond(props: { cx?: number; cy?: number }) {
  const { cx = 0, cy = 0 } = props;
  const r = 6;
  return (
    <path
      d={`M${cx},${cy - r} L${cx + r},${cy} L${cx},${cy + r} L${cx - r},${cy} Z`}
      fill="var(--foreground)"
      stroke="var(--card)"
      strokeWidth={2}
    />
  );
}

const GROUPS = [
  { value: "sector", label: "Sector" },
  { value: "asset_class", label: "Asset class" },
] as const;

export function SectorLongShort({ compact = false }: { compact?: boolean }) {
  const [groupBy, setGroupBy] = useState<ExposureGroup>("sector");
  const q = useExposures(groupBy);
  const limits = useLimits("all");
  const c = usePalette();

  const statusFor = (group: string, limitId: string): Status | null =>
    (limits.data?.checks.find((x) => x.limit_id === limitId && x.scope === `sector:${group}`)?.status as Status) ??
    null;

  return (
    <ChartCard
      title={compact ? "Long vs short by sector" : "Exposure by group"}
      description="% of NAV. Long right of zero, short left; ◆ marks net. Dashed amber lines are the ±net sector limit."
      action={
        compact ? undefined : <Segmented label="Group by" value={groupBy} options={GROUPS} onChange={setGroupBy} />
      }
    >
      <QueryState q={q} loadingClass="h-80">
        {(d) => {
          if (!d.rows.length) return <Empty>No exposure.</Empty>;
          const height = Math.max(240, d.rows.length * 30 + 60);
          return (
            <>
              <Warnings warnings={d.warnings} />
              <div style={{ height }} data-testid="sector-chart">
                <ResponsiveContainer>
                  <BarChart
                    data={d.rows}
                    layout="vertical"
                    stackOffset="sign"
                    barCategoryGap={6}
                    margin={{ top: 4, right: 16, bottom: 16, left: 8 }}
                  >
                    <CartesianGrid stroke={c.grid} horizontal={false} />
                    <XAxis
                      type="number"
                      tickFormatter={(v: number) => pct(v, 0)}
                      tick={axisTick(c.axis)}
                      stroke={c.grid}
                      label={{
                        value: "Exposure (% of NAV)",
                        position: "insideBottom",
                        offset: -10,
                        fill: c.axis,
                        fontSize: 11,
                      }}
                    />
                    <YAxis
                      type="category"
                      dataKey="group"
                      width={compact ? 150 : 170}
                      tick={axisTick(c.axis)}
                      stroke={c.grid}
                      interval={0}
                    />
                    <Tooltip
                      cursor={{ fill: "var(--muted)", opacity: 0.5 }}
                      content={({ active, payload }) => {
                        const r = payload?.[0]?.payload as (typeof d.rows)[number] | undefined;
                        if (!active || !r) return null;
                        return (
                          <TooltipBox
                            title={r.group}
                            rows={[
                              { label: "Long", value: `${pct(r.long)} (${money(r.long_usd)})`, color: c.positive },
                              { label: "Short", value: `${pct(r.short)} (${money(r.short_usd)})`, color: c.negative },
                              { label: "Net", value: pct(r.net) },
                              { label: "Gross", value: pct(r.gross) },
                            ]}
                          />
                        );
                      }}
                    />
                    <Legend verticalAlign="top" align="right" height={24} wrapperStyle={{ fontSize: 12 }} />
                    <ReferenceLine x={0} stroke={c.axis} />
                    {d.net_limit != null && (
                      <>
                        <ReferenceLine x={d.net_limit} stroke={c.warning} strokeDasharray="4 3" />
                        <ReferenceLine x={-d.net_limit} stroke={c.warning} strokeDasharray="4 3" />
                      </>
                    )}
                    <Bar
                      name="Long"
                      dataKey="long"
                      stackId="x"
                      fill={c.positive}
                      radius={[0, 4, 4, 0]}
                      isAnimationActive={false}
                    />
                    <Bar
                      name="Short"
                      dataKey="short"
                      stackId="x"
                      fill={c.negative}
                      radius={[0, 4, 4, 0]}
                      isAnimationActive={false}
                    />
                    {d.rows.map((r) => (
                      <ReferenceDot key={r.group} x={r.net} y={r.group} r={5} shape={Diamond} />
                    ))}
                  </BarChart>
                </ResponsiveContainer>
              </div>
              {!compact && (
                <Table className="mt-4">
                  <TableHeader>
                    <TableRow>
                      <TableHead className="text-xs">{groupBy === "sector" ? "Sector" : "Asset class"}</TableHead>
                      {["Long", "Short", "Net", "Gross", "Gross $"].map((t) => (
                        <TableHead key={t} className="text-right text-xs">
                          {t}
                        </TableHead>
                      ))}
                      {groupBy === "sector" && (
                        <>
                          <TableHead className="text-xs">
                            Gross limit {d.gross_limit != null && `(${pct(d.gross_limit, 0)})`}
                          </TableHead>
                          <TableHead className="text-xs">
                            Net limit {d.net_limit != null && `(±${pct(d.net_limit, 0)})`}
                          </TableHead>
                        </>
                      )}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {d.rows.map((r) => {
                      const gs = statusFor(r.group, "sector_max_gross");
                      const ns = statusFor(r.group, "sector_max_net");
                      return (
                        <TableRow key={r.group}>
                          <TableCell className="py-1.5 text-xs font-medium">{r.group}</TableCell>
                          <TableCell className="py-1.5 text-right text-xs tabular-nums">{pct(r.long)}</TableCell>
                          <TableCell className="py-1.5 text-right text-xs tabular-nums">{pct(r.short)}</TableCell>
                          <TableCell className="py-1.5 text-right text-xs tabular-nums">{pct(r.net)}</TableCell>
                          <TableCell className="py-1.5 text-right text-xs font-medium tabular-nums">
                            {pct(r.gross)}
                          </TableCell>
                          <TableCell className="py-1.5 text-right text-xs tabular-nums">{money(r.gross_usd)}</TableCell>
                          {groupBy === "sector" && (
                            <>
                              <TableCell className="py-1.5 text-xs">
                                {gs ? (
                                  <StatusBadge status={gs} />
                                ) : (
                                  <span className="text-muted-foreground">n/a (non-GICS)</span>
                                )}
                              </TableCell>
                              <TableCell className="py-1.5 text-xs">
                                {ns ? (
                                  <StatusBadge status={ns} />
                                ) : (
                                  <span className="text-muted-foreground">n/a (non-GICS)</span>
                                )}
                              </TableCell>
                            </>
                          )}
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              )}
            </>
          );
        }}
      </QueryState>
    </ChartCard>
  );
}
