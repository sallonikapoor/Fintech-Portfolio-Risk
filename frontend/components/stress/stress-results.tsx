"use client";

import { useMemo } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";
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
import {
  createColumnHelper,
  createSortedRowModel,
  rowSortingFeature,
  sortFn_alphanumeric,
  sortFn_basic,
  tableFeatures,
  useTable,
} from "@tanstack/react-table";
import type { Schemas } from "@/lib/api/client";
import { limitLabel, limitTitle, scopeLabel } from "@/lib/api/adapters";
import { money, pct, signedPct } from "@/lib/format";
import { usePalette } from "@/lib/use-palette";
import { cn } from "@/lib/utils";
import { ChartCard } from "@/components/common/chart-card";
import { StatusBadge } from "@/components/common/status-badge";
import { TooltipBox, axisTick } from "@/components/charts/chart-tooltip";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tooltip as Tip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

type Result = Schemas["StressResult"];
type Position = Schemas["StressPosition"];

const SOURCE_LABEL: Record<Position["source"], string> = {
  factor: "factor betas",
  sector: "sector shock",
  asset: "historical return",
};
const signedMoney = (v: number) => (v > 0 ? "+" : "") + money(v);
const millions = (v: number) => `${v < 0 ? "−" : ""}$${Math.abs(v / 1e6).toFixed(Math.abs(v) < 1e7 ? 1 : 0)}M`;
const signedCls = (v: number) => (v < 0 ? "text-[#ec4647] dark:text-[#eb6263]" : "text-[#008a17] dark:text-[#0aac23]");

export function ProxiedBadge({ note }: { note: string | null }) {
  return (
    <Tip>
      <TooltipTrigger
        className="rounded bg-[#d97706]/15 px-1.5 py-0.5 text-[10px] font-semibold tracking-wide text-[#b45309] uppercase dark:text-[#f59e0b]"
        aria-label={note ?? "Proxied"}
        data-testid="proxied-badge"
      >
        proxied
      </TooltipTrigger>
      <TooltipContent className="max-w-72 text-xs">{note ?? "Estimated from beta × SPY."}</TooltipContent>
    </Tip>
  );
}

function Headline({ r }: { r: Result }) {
  const cards = [
    { label: "Stress P&L", value: signedMoney(r.total_pnl_usd), testid: "stress-total" },
    { label: "% of NAV", value: signedPct(r.total_pnl_pct_nav, 2), testid: "stress-pct" },
    { label: "Post-stress NAV", value: money(r.post_stress_nav), sub: `from ${money(r.nav)}` },
    { label: "Long book P&L", value: signedMoney(r.long_pnl_usd) },
    { label: "Short book P&L", value: signedMoney(r.short_pnl_usd) },
  ];
  return (
    <div className="grid grid-cols-5 gap-3" data-testid="stress-headline">
      {cards.map((k) => (
        <Card key={k.label} size="sm">
          <CardContent>
            <div className="text-xs text-muted-foreground">{k.label}</div>
            <div className="text-xl font-semibold tabular-nums" data-testid={k.testid}>
              {k.value}
            </div>
            {k.sub && <div className="text-[11px] text-muted-foreground">{k.sub}</div>}
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

type BarRow = { key: string; pnl_usd: number; pnl_pct_nav: number; note?: string | null; proxied?: boolean };

/** Horizontal diverging bars: losses left (red), gains right (green); sign is also carried by position. */
function PnlBars({ rows, testid, yWidth = 150 }: { rows: BarRow[]; testid: string; yWidth?: number }) {
  const c = usePalette();
  return (
    <div style={{ height: Math.max(120, rows.length * 28 + 40) }} data-testid={testid}>
      <ResponsiveContainer>
        <BarChart data={rows} layout="vertical" barCategoryGap={4} margin={{ top: 0, right: 16, bottom: 16, left: 0 }}>
          <CartesianGrid stroke={c.grid} horizontal={false} />
          <XAxis
            type="number"
            tickFormatter={millions}
            tick={axisTick(c.axis)}
            stroke={c.grid}
            label={{ value: "Stress P&L (USD)", position: "insideBottom", offset: -10, fill: c.axis, fontSize: 11 }}
          />
          <YAxis
            type="category"
            dataKey="key"
            width={yWidth}
            tick={axisTick(c.axis)}
            stroke={c.grid}
            interval={0}
            tickFormatter={(k: string) => (rows.find((r) => r.key === k)?.proxied ? `${k} (proxied)` : k)}
          />
          <ReferenceLine x={0} stroke={c.axis} />
          <Tooltip
            cursor={{ fill: "var(--muted)", opacity: 0.5 }}
            content={({ active, payload }) => {
              const r = payload?.[0]?.payload as BarRow | undefined;
              if (!active || !r) return null;
              const rowsOut = [
                { label: "P&L", value: signedMoney(r.pnl_usd) },
                { label: "% of NAV", value: signedPct(r.pnl_pct_nav, 2) },
              ];
              if (r.note) rowsOut.push({ label: "Note", value: r.note });
              return <TooltipBox title={r.key} rows={rowsOut} />;
            }}
          />
          <Bar dataKey="pnl_usd" radius={4} isAnimationActive={false}>
            {rows.map((r) => (
              <Cell key={r.key} fill={r.pnl_usd < 0 ? c.negative : c.positive} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

const features = tableFeatures({
  rowSortingFeature,
  sortedRowModel: createSortedRowModel(),
  sortFns: { alphanumeric: sortFn_alphanumeric, basic: sortFn_basic },
});
const h = createColumnHelper<typeof features, Position>();
const columns = h.columns([
  h.accessor("ticker", {
    header: "Ticker",
    sortFn: "alphanumeric",
    cell: (c) => (
      <span className="inline-flex items-center gap-1.5 font-medium">
        {c.getValue()}
        {c.row.original.proxied && <ProxiedBadge note={c.row.original.note} />}
      </span>
    ),
  }),
  h.accessor("name", {
    header: "Name",
    sortFn: "alphanumeric",
    cell: (c) => (
      <span className="block max-w-40 truncate" title={c.getValue() ?? ""}>
        {c.getValue() ?? "—"}
      </span>
    ),
  }),
  h.accessor("sector", { header: "Sector", sortFn: "alphanumeric" }),
  h.accessor("asset_class", { header: "Class", sortFn: "alphanumeric" }),
  h.accessor("market_value", {
    header: "Mkt value",
    sortFn: "basic",
    cell: (c) => money(c.getValue()),
    meta: { num: true },
  }),
  h.accessor("ret", {
    header: "Shocked return",
    sortFn: "basic",
    cell: (c) => signedPct(c.getValue()),
    meta: { num: true },
  }),
  h.accessor("pnl_usd", {
    header: "P&L",
    sortFn: "basic",
    cell: (c) => <span className={signedCls(c.getValue())}>{signedMoney(c.getValue())}</span>,
    meta: { num: true },
  }),
  h.accessor("pnl_pct_nav", {
    header: "% NAV",
    sortFn: "basic",
    cell: (c) => <span className={signedCls(c.getValue())}>{signedPct(c.getValue(), 2)}</span>,
    meta: { num: true },
  }),
  h.accessor("source", {
    header: "Driven by",
    sortFn: "alphanumeric",
    cell: (c) => <span className="text-muted-foreground">{SOURCE_LABEL[c.getValue()]}</span>,
  }),
]);

function PositionsTable({ rows }: { rows: Position[] }) {
  const table = useTable({
    features,
    columns,
    data: rows,
    initialState: { sorting: [{ id: "pnl_usd", desc: false }] },
  });
  return (
    <Table data-testid="stress-table">
      <TableHeader>
        {table.getHeaderGroups().map((g) => (
          <TableRow key={g.id}>
            {g.headers.map((header) => {
              const sorted = header.column.getIsSorted();
              const isNum = (header.column.columnDef.meta as { num?: boolean } | undefined)?.num;
              return (
                <TableHead
                  key={header.id}
                  className={cn("text-xs", isNum && "text-right")}
                  aria-sort={sorted === "asc" ? "ascending" : sorted === "desc" ? "descending" : "none"}
                >
                  <button
                    type="button"
                    onClick={header.column.getToggleSortingHandler()}
                    className={cn("inline-flex items-center gap-1 hover:text-foreground", isNum && "flex-row-reverse")}
                  >
                    <table.FlexRender header={header} />
                    {sorted === "asc" ? (
                      <ArrowUp className="size-3" />
                    ) : sorted === "desc" ? (
                      <ArrowDown className="size-3" />
                    ) : (
                      <ArrowUpDown className="size-3 opacity-40" />
                    )}
                  </button>
                </TableHead>
              );
            })}
          </TableRow>
        ))}
      </TableHeader>
      <TableBody>
        {table.getRowModel().rows.map((row) => (
          <TableRow key={row.id} data-proxied={row.original.proxied || undefined}>
            {row.getAllCells().map((cell) => (
              <TableCell
                key={cell.id}
                className={cn(
                  "py-1.5 text-xs",
                  (cell.column.columnDef.meta as { num?: boolean } | undefined)?.num && "text-right tabular-nums",
                )}
              >
                <table.FlexRender cell={cell} />
              </TableCell>
            ))}
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

function PostStressLimits({ checks }: { checks: Result["post_stress_limits"] }) {
  const flagged = checks.filter((c) => c.status !== "ok");
  const okCount = checks.length - flagged.length;
  return (
    <ChartCard
      title="Post-stress limit status"
      description="Gross, net, single-name and sector limits re-checked on post-stress weights (MV × (1 + return) / post-stress NAV). Risk-model limits (VaR, vol, PCTR, beta) are not re-estimated."
    >
      {flagged.length === 0 ? (
        <p className="text-sm text-muted-foreground" data-testid="post-limits">
          All {checks.length} re-checked limits stay within bounds.
        </p>
      ) : (
        <Table data-testid="post-limits">
          <TableHeader>
            <TableRow>
              <TableHead className="text-xs">Limit</TableHead>
              <TableHead className="text-xs">Scope</TableHead>
              <TableHead className="text-right text-xs">Value</TableHead>
              <TableHead className="text-right text-xs">Limit</TableHead>
              <TableHead className="text-right text-xs">Utilization</TableHead>
              <TableHead className="text-xs">Status</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {flagged.map((c) => (
              <TableRow key={`${c.limit_id}-${c.scope}`} title={limitTitle(c)}>
                <TableCell className="py-1.5 text-xs">{limitLabel(c.limit_id)}</TableCell>
                <TableCell className="py-1.5 text-xs">{scopeLabel(c.scope)}</TableCell>
                <TableCell className="py-1.5 text-right text-xs tabular-nums">{pct(c.value)}</TableCell>
                <TableCell className="py-1.5 text-right text-xs tabular-nums">{pct(c.limit)}</TableCell>
                <TableCell className="py-1.5 text-right text-xs tabular-nums">{pct(c.utilization, 0)}</TableCell>
                <TableCell className="py-1.5">
                  <StatusBadge status={c.status} />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
      {flagged.length > 0 && okCount > 0 && (
        <p className="mt-2 text-xs text-muted-foreground">{okCount} other re-checked limits are ok.</p>
      )}
    </ChartCard>
  );
}

export function StressResults({ r }: { r: Result }) {
  const sectorRows = useMemo<BarRow[]>(() => r.by_sector.map((g) => ({ ...g })), [r]);
  const moverRows = useMemo<BarRow[]>(
    () =>
      [...r.top_detractors, ...[...r.top_contributors].reverse()].map((p) => ({
        key: p.ticker,
        pnl_usd: p.pnl_usd,
        pnl_pct_nav: p.pnl_pct_nav,
        proxied: p.proxied,
        note: p.note,
      })),
    [r],
  );
  const s = r.scenario;
  return (
    <div className="flex flex-col gap-4" data-testid="stress-results">
      <div>
        <div className="flex items-center gap-2">
          <h2 className="text-base font-semibold">{s.name}</h2>
          <span className="rounded bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground capitalize">{s.type}</span>
          {r.proxied_count > 0 && (
            <span className="rounded bg-[#d97706]/15 px-1.5 py-0.5 text-[11px] font-medium text-[#b45309] dark:text-[#f59e0b]">
              {r.proxied_count} proxied
            </span>
          )}
        </div>
        <p className="text-xs text-muted-foreground">{s.description}</p>
      </div>
      <Headline r={r} />
      <div className="grid grid-cols-2 gap-4">
        <ChartCard title="Stress P&L by sector" description="Sum of position P&L in each sector (USD).">
          <PnlBars rows={sectorRows} testid="stress-sector-chart" yWidth={170} />
        </ChartCard>
        <ChartCard
          title="Top detractors and contributors"
          description="The five largest losses and gains by position (USD). Proxied positions are labelled."
        >
          {moverRows.length ? (
            <PnlBars rows={moverRows} testid="stress-movers-chart" yWidth={110} />
          ) : (
            <p className="text-sm text-muted-foreground">No position moves in this scenario.</p>
          )}
        </ChartCard>
      </div>
      <PostStressLimits checks={r.post_stress_limits} />
      <ChartCard
        title="Positions"
        description="Each position's shocked return and P&L. 'Driven by' shows which rule set the return: factor betas, a sector shock, or the historical return over the window."
      >
        <PositionsTable rows={r.positions} />
      </ChartCard>
    </div>
  );
}
