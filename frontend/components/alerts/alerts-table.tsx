"use client";

import { useState } from "react";
import { useLimits } from "@/lib/api/hooks";
import { DAY_LIMITS, RATIO_LIMITS, limitLabel, scopeLabel, type LimitRow } from "@/lib/api/adapters";
import { date, pct, ratio } from "@/lib/format";
import { ChartCard } from "@/components/common/chart-card";
import { Empty, QueryState, Warnings } from "@/components/common/states";
import { Segmented } from "@/components/common/segmented";
import { STATUS_COLOR, StatusBadge } from "@/components/common/status-badge";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

type Filter = "active" | "breach" | "warning" | "all";
const FILTERS = [
  { value: "active", label: "Active" },
  { value: "breach", label: "Breaches" },
  { value: "warning", label: "Warnings" },
  { value: "all", label: "All checks" },
] as const;

const fmt = (c: LimitRow, v: number) =>
  DAY_LIMITS.has(c.limit_id) ? `${v.toFixed(2)} days` : RATIO_LIMITS.has(c.limit_id) ? ratio(v) : pct(v, 1);

const scopeKind = (scope: string) =>
  scope === "portfolio" ? "Portfolio" : scope.startsWith("sector:") ? "Sector" : "Position";

export function AlertsTable() {
  const q = useLimits("all");
  const [filter, setFilter] = useState<Filter>("active");
  return (
    <QueryState q={q} loadingClass="h-96">
      {(d) => {
        const rows = d.checks.filter((c) =>
          filter === "all" ? true : filter === "active" ? c.status !== "ok" : c.status === filter,
        );
        return (
          <>
            <Warnings warnings={d.warnings} />
            <div className="grid grid-cols-3 gap-3">
              <Card className="gap-1 px-4 py-3" data-testid="breach-count">
                <div className="text-xs text-muted-foreground">Breaches (above 100% of limit)</div>
                <div className="text-xl font-semibold" style={{ color: STATUS_COLOR.breach }}>
                  {d.breaches}
                </div>
              </Card>
              <Card className="gap-1 px-4 py-3">
                <div className="text-xs text-muted-foreground">Warnings (≥ {pct(d.warning_threshold, 0)} of limit)</div>
                <div className="text-xl font-semibold" style={{ color: STATUS_COLOR.warning }}>
                  {d.warnings_count}
                </div>
              </Card>
              <Card className="gap-1 px-4 py-3">
                <div className="text-xs text-muted-foreground">Checks evaluated</div>
                <div className="text-xl font-semibold">{d.checks.length}</div>
                <div className="text-xs text-muted-foreground">As of {date(d.as_of)}</div>
              </Card>
            </div>
            <ChartCard
              title="Limit checks"
              description="Sorted by utilization (value ÷ limit). Limits live in config/limits.yaml."
              action={<Segmented label="Filter alerts" value={filter} options={FILTERS} onChange={setFilter} />}
            >
              {rows.length === 0 ? (
                <Empty>No checks match this filter.</Empty>
              ) : (
                <Table data-testid="alerts-table">
                  <TableHeader>
                    <TableRow>
                      <TableHead className="text-xs">Status</TableHead>
                      <TableHead className="text-xs">Limit</TableHead>
                      <TableHead className="text-xs">Scope</TableHead>
                      <TableHead className="text-xs">Applies to</TableHead>
                      <TableHead className="text-right text-xs">Value</TableHead>
                      <TableHead className="text-right text-xs">Limit</TableHead>
                      <TableHead className="text-right text-xs">Utilization</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {rows.map((c) => (
                      <TableRow
                        key={c.limit_id + c.scope}
                        className={
                          c.status === "breach"
                            ? "bg-[#dc3c3d]/8"
                            : c.status === "warning"
                              ? "bg-[#d97706]/6"
                              : undefined
                        }
                      >
                        <TableCell className="py-1.5">
                          <StatusBadge status={c.status} />
                        </TableCell>
                        <TableCell className="py-1.5 text-xs font-medium">{limitLabel(c.limit_id)}</TableCell>
                        <TableCell className="py-1.5 text-xs">{scopeKind(c.scope)}</TableCell>
                        <TableCell className="py-1.5 text-xs">{scopeLabel(c.scope)}</TableCell>
                        <TableCell className="py-1.5 text-right text-xs tabular-nums">{fmt(c, c.value)}</TableCell>
                        <TableCell className="py-1.5 text-right text-xs tabular-nums">{fmt(c, c.limit)}</TableCell>
                        <TableCell className="py-1.5 text-right text-xs font-medium tabular-nums">
                          {pct(c.utilization, 0)}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </ChartCard>
          </>
        );
      }}
    </QueryState>
  );
}
