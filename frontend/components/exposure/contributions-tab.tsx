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
import { AlertTriangle } from "lucide-react";
import type { Schemas } from "@/lib/api/client";
import { useContributions, usePnl, type ContribGroup, type Method, type PnlWindow } from "@/lib/api/hooks";
import { sum, topNWithOther } from "@/lib/api/adapters";
import { date, money, pct, ratio, signedPct } from "@/lib/format";
import { usePalette } from "@/lib/use-palette";
import type { Palette } from "@/lib/palette";
import { ChartCard } from "@/components/common/chart-card";
import { Empty, ErrorState, Loading, Warnings } from "@/components/common/states";
import { Segmented } from "@/components/common/segmented";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { TooltipBox, axisTick } from "@/components/charts/chart-tooltip";

type PnlRow = Schemas["PnlRow"];

const METHODS = [
  { value: "factor", label: "Factor model" },
  { value: "historical", label: "Historical (Ledoit-Wolf)" },
] as const;
const GROUPS = [
  { value: "position", label: "Position" },
  { value: "sector", label: "Sector" },
  { value: "asset_class", label: "Asset class" },
] as const;
const WINDOWS = [
  { value: "1D", label: "1D" },
  { value: "1W", label: "1W" },
  { value: "MTD", label: "MTD" },
  { value: "1M", label: "1M" },
  { value: "3M", label: "3M" },
  { value: "YTD", label: "YTD" },
  { value: "1Y", label: "1Y" },
  { value: "since_start", label: "2Y" },
] as const;

const otherRow = (rest: PnlRow[]): PnlRow => ({
  key: `Other (${rest.length})`,
  sector: null,
  weight: sum(rest, (r) => r.weight),
  pnl_usd: sum(rest, (r) => r.pnl_usd),
  pnl_pct_nav: sum(rest, (r) => r.pnl_pct_nav),
  pctr: sum(rest, (r) => r.pctr),
  risk_without_reward: false,
});

/** One horizontal bar chart; the risk and P&L charts share the same category order and height. */
function RowBars({
  rows,
  dataKey,
  color,
  axisLabel,
  yWidth,
  showNames,
  tooltip,
  testId,
}: {
  rows: PnlRow[];
  dataKey: "pctr" | "pnl_pct_nav";
  color: (v: number) => string;
  axisLabel: string;
  yWidth: number;
  showNames: boolean;
  tooltip: (r: PnlRow) => { label: string; value: string; color?: string }[];
  testId: string;
}) {
  const c = usePalette();
  return (
    <div style={{ height: rows.length * 26 + 50 }} data-testid={testId}>
      <ResponsiveContainer>
        <BarChart data={rows} layout="vertical" barCategoryGap={4} margin={{ top: 0, right: 16, bottom: 16, left: 0 }}>
          <CartesianGrid stroke={c.grid} horizontal={false} />
          <XAxis
            type="number"
            tickFormatter={(v: number) => pct(v, 0)}
            tick={axisTick(c.axis)}
            stroke={c.grid}
            label={{ value: axisLabel, position: "insideBottom", offset: -10, fill: c.axis, fontSize: 11 }}
          />
          <YAxis
            type="category"
            dataKey="key"
            width={showNames ? yWidth : 0}
            tick={showNames ? axisTick(c.axis) : false}
            stroke={c.grid}
            interval={0}
          />
          <ReferenceLine x={0} stroke={c.axis} />
          <Tooltip
            cursor={{ fill: "var(--muted)", opacity: 0.5 }}
            content={({ active, payload }) => {
              const r = payload?.[0]?.payload as PnlRow | undefined;
              if (!active || !r) return null;
              return <TooltipBox title={r.key} rows={tooltip(r)} />;
            }}
          />
          <Bar dataKey={dataKey} radius={4} isAnimationActive={false}>
            {rows.map((r) => (
              <Cell key={r.key} fill={color(r[dataKey])} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

function SideBySide({
  rows,
  groupBy,
  windowLabel,
  c,
}: {
  rows: PnlRow[];
  groupBy: ContribGroup;
  windowLabel: string;
  c: Palette;
}) {
  const plot = topNWithOther(rows, 15, otherRow);
  const yWidth = groupBy === "position" ? 84 : 170;
  const tip = (r: PnlRow) => [
    { label: "PCTR", value: pct(r.pctr, 2), color: r.pctr >= 0 ? c.portfolio : c.neutral },
    {
      label: `P&L (${windowLabel})`,
      value: `${money(r.pnl_usd)} · ${signedPct(r.pnl_pct_nav, 2)}`,
      color: r.pnl_usd >= 0 ? c.positive : c.negative,
    },
    { label: "Weight", value: pct(r.weight) },
  ];
  return (
    <div className="grid grid-cols-2 gap-4">
      <div>
        <div className="mb-1 text-xs font-medium">Risk contribution (PCTR, % of total risk)</div>
        <RowBars
          rows={plot}
          dataKey="pctr"
          color={(v) => (v >= 0 ? c.portfolio : c.neutral)}
          axisLabel="Share of portfolio risk (%)"
          yWidth={yWidth}
          showNames
          tooltip={tip}
          testId="pctr-chart"
        />
      </div>
      <div>
        <div className="mb-1 text-xs font-medium">P&amp;L contribution ({windowLabel}, % of starting NAV)</div>
        <RowBars
          rows={plot}
          dataKey="pnl_pct_nav"
          color={(v) => (v >= 0 ? c.positive : c.negative)}
          axisLabel="P&L (% of starting NAV)"
          yWidth={yWidth}
          showNames
          tooltip={tip}
          testId="pnl-chart"
        />
      </div>
    </div>
  );
}

export function ContributionsTab() {
  const [method, setMethod] = useState<Method>("factor");
  const [groupBy, setGroupBy] = useState<ContribGroup>("position");
  const [pnlWindow, setPnlWindow] = useState<PnlWindow>("YTD");
  const contrib = useContributions(method, groupBy);
  const pnl = usePnl(pnlWindow, method, groupBy);
  const c = usePalette();
  const windowLabel = WINDOWS.find((w) => w.value === pnlWindow)!.label;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-4">
        <Segmented label="Covariance method" value={method} options={METHODS} onChange={setMethod} />
        <Segmented label="Group by" value={groupBy} options={GROUPS} onChange={setGroupBy} />
        <Segmented label="P&L window" value={pnlWindow} options={WINDOWS} onChange={setPnlWindow} />
        {(contrib.isFetching || pnl.isFetching) && !(contrib.isPending || pnl.isPending) && (
          <span className="text-xs text-muted-foreground">Updating…</span>
        )}
      </div>

      <ChartCard
        title="Are we paid for the risk we take?"
        description="Risk share (left) vs P&L contribution (right) per row, top 15 by |PCTR| plus Other. Gray risk bars are hedges (negative PCTR). Pro forma (current holdings)."
      >
        {pnl.isPending ? (
          <Loading className="h-[480px]" />
        ) : pnl.error || !pnl.data ? (
          <ErrorState error={pnl.error} />
        ) : pnl.data.rows.length === 0 ? (
          <Empty>No rows.</Empty>
        ) : (
          <>
            <Warnings warnings={pnl.data.warnings} />
            <SideBySide rows={pnl.data.rows} groupBy={groupBy} windowLabel={windowLabel} c={c} />
            <div className="mt-2 flex flex-wrap gap-x-6 gap-y-1 text-xs tabular-nums text-muted-foreground">
              <span data-testid="pctr-sum">
                Σ PCTR ={" "}
                {pct(
                  sum(pnl.data.rows, (r) => r.pctr),
                  1,
                )}
              </span>
              <span>
                P&amp;L {date(pnl.data.start)} → {date(pnl.data.end)}:{" "}
                <span className="font-medium text-foreground" data-testid="pnl-total">
                  {money(pnl.data.total_pnl_usd)}
                </span>{" "}
                ({signedPct(pnl.data.total_pnl_pct_nav, 2)} of {money(pnl.data.nav_start)})
              </span>
              <span data-testid="pnl-rows-sum">Σ rows = {money(sum(pnl.data.rows, (r) => r.pnl_usd))}</span>
            </div>
          </>
        )}
      </ChartCard>

      <ChartCard
        title="Contribution table"
        description={`MCTR and CTR are annualized. Σ CTR = portfolio vol; Σ PCTR = 100%. P&L over ${windowLabel}. ⚠ = risk without reward (PCTR > ${pct(pnl.data?.high_pctr_flag, 0)} with negative P&L).`}
      >
        {contrib.isPending ? (
          <Loading className="h-96" />
        ) : contrib.error || !contrib.data ? (
          <ErrorState error={contrib.error} />
        ) : (
          <ContribTable
            rows={contrib.data.rows}
            sigma={contrib.data.sigma_annual}
            pnlRows={pnl.data?.rows}
            groupBy={groupBy}
          />
        )}
      </ChartCard>
    </div>
  );
}

function ContribTable({
  rows,
  sigma,
  pnlRows,
  groupBy,
}: {
  rows: Schemas["ContributionRow"][];
  sigma: number;
  pnlRows?: PnlRow[];
  groupBy: ContribGroup;
}) {
  // Display join on the row key; both endpoints use the same method and grouping.
  const byKey = new Map(pnlRows?.map((r) => [r.key, r]));
  const isPos = groupBy === "position";
  return (
    <Table data-testid="contrib-table">
      <TableHeader>
        <TableRow>
          <TableHead className="text-xs">{GROUPS.find((g) => g.value === groupBy)!.label}</TableHead>
          {isPos && <TableHead className="text-xs">Sector</TableHead>}
          {["Weight", "P&L $", "P&L % NAV", "MCTR", "CTR", "PCTR"].map((t) => (
            <TableHead key={t} className="text-right text-xs">
              {t}
            </TableHead>
          ))}
          <TableHead className="text-xs">Flag</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((r) => {
          const p = byKey.get(r.key);
          return (
            <TableRow key={r.key} className={p?.risk_without_reward ? "bg-[#d97706]/8" : undefined}>
              <TableCell className="py-1.5 text-xs font-medium">{r.key}</TableCell>
              {isPos && <TableCell className="py-1.5 text-xs">{r.sector}</TableCell>}
              <TableCell className="py-1.5 text-right text-xs tabular-nums">{pct(r.weight)}</TableCell>
              <TableCell className="py-1.5 text-right text-xs tabular-nums">{money(p?.pnl_usd)}</TableCell>
              <TableCell className="py-1.5 text-right text-xs tabular-nums">{signedPct(p?.pnl_pct_nav, 2)}</TableCell>
              <TableCell className="py-1.5 text-right text-xs tabular-nums">
                {r.mctr == null ? "—" : ratio(r.mctr, 4)}
              </TableCell>
              <TableCell className="py-1.5 text-right text-xs tabular-nums">{pct(r.ctr, 2)}</TableCell>
              <TableCell className="py-1.5 text-right text-xs font-medium tabular-nums">
                {pct(r.pctr, 1)}
                {r.pctr < 0 && <span className="ml-1 text-muted-foreground">(hedge)</span>}
              </TableCell>
              <TableCell className="py-1.5 text-xs">
                {p?.risk_without_reward && (
                  <span className="inline-flex items-center gap-1 text-[#d97706]">
                    <AlertTriangle className="size-3.5" aria-hidden />
                    risk without reward
                  </span>
                )}
              </TableCell>
            </TableRow>
          );
        })}
      </TableBody>
      <TableFooter>
        <TableRow>
          <TableCell className="text-xs font-medium" colSpan={isPos ? 3 : 2}>
            Total (portfolio σ = {pct(sigma, 2)})
          </TableCell>
          <TableCell className="text-right text-xs tabular-nums">
            {pnlRows ? money(sum(pnlRows, (r) => r.pnl_usd)) : "—"}
          </TableCell>
          <TableCell className="text-right text-xs tabular-nums">
            {pnlRows
              ? signedPct(
                  sum(pnlRows, (r) => r.pnl_pct_nav),
                  2,
                )
              : "—"}
          </TableCell>
          <TableCell />
          <TableCell className="text-right text-xs tabular-nums">
            {pct(
              sum(rows, (r) => r.ctr),
              2,
            )}
          </TableCell>
          <TableCell className="text-right text-xs font-medium tabular-nums">
            {pct(
              sum(rows, (r) => r.pctr),
              1,
            )}
          </TableCell>
          <TableCell />
        </TableRow>
      </TableFooter>
    </Table>
  );
}
