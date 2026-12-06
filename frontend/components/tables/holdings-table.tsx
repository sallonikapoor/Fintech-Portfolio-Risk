"use client";

import { useMemo, useState } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";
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
import { useHoldings } from "@/lib/api/hooks";
import { count, money, pct, price } from "@/lib/format";
import { cn } from "@/lib/utils";
import { ChartCard } from "@/components/common/chart-card";
import { Empty, QueryState, Warnings } from "@/components/common/states";
import { StatusBadge } from "@/components/common/status-badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

type Holding = Schemas["Holding"];

const features = tableFeatures({
  rowSortingFeature,
  sortedRowModel: createSortedRowModel(),
  sortFns: { alphanumeric: sortFn_alphanumeric, basic: sortFn_basic },
});
const h = createColumnHelper<typeof features, Holding>();
const num = "text-right tabular-nums";
const signed = (v: number) => (v < 0 ? "text-[#ec4647] dark:text-[#eb6263]" : "text-[#008a17] dark:text-[#0aac23]");

const columns = h.columns([
  h.accessor("ticker", {
    header: "Ticker",
    sortFn: "alphanumeric",
    cell: (c) => <span className="font-medium">{c.getValue()}</span>,
  }),
  h.accessor("name", {
    header: "Name",
    sortFn: "alphanumeric",
    cell: (c) => (
      <span className="block max-w-36 truncate" title={c.getValue()}>
        {c.getValue()}
      </span>
    ),
  }),
  h.accessor("sector", { header: "Sector", sortFn: "alphanumeric" }),
  h.accessor("asset_class", { header: "Class", sortFn: "alphanumeric" }),
  h.accessor("side", {
    header: "Side",
    sortFn: "alphanumeric",
    cell: (c) => <span className={signed(c.getValue() === "short" ? -1 : 1)}>{c.getValue()}</span>,
  }),
  h.accessor("shares", { header: "Shares", sortFn: "basic", cell: (c) => count(c.getValue()), meta: { num: true } }),
  h.accessor("price", { header: "Price", sortFn: "basic", cell: (c) => price(c.getValue()), meta: { num: true } }),
  h.accessor("market_value", {
    header: "Mkt value",
    sortFn: "basic",
    cell: (c) => <span className={signed(c.getValue())}>{money(c.getValue())}</span>,
    meta: { num: true },
  }),
  h.accessor("weight", {
    header: "Weight",
    sortFn: "basic",
    cell: (c) => <span className={signed(c.getValue())}>{pct(c.getValue())}</span>,
    meta: { num: true },
  }),
  h.accessor("vol_63d", { header: "63d vol", sortFn: "basic", cell: (c) => pct(c.getValue()), meta: { num: true } }),
  h.accessor("pctr", { header: "PCTR", sortFn: "basic", cell: (c) => pct(c.getValue()), meta: { num: true } }),
  h.accessor("days_to_liquidate", {
    header: "Days to liq.",
    sortFn: "basic",
    cell: (c) => (c.getValue() == null ? "n/a" : c.getValue()!.toFixed(2)),
    meta: { num: true },
  }),
  h.accessor("status", {
    header: "Limits",
    sortFn: "alphanumeric",
    cell: (c) => <StatusBadge status={c.getValue()} />,
  }),
]);

function Filter({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: string[];
  onChange: (v: string) => void;
}) {
  return (
    <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
      {label}
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="rounded-md border bg-background px-2 py-1 text-xs text-foreground"
      >
        <option value="">All</option>
        {options.map((o) => (
          <option key={o} value={o}>
            {o}
          </option>
        ))}
      </select>
    </label>
  );
}

const uniq = (rows: Holding[], k: keyof Holding) => [...new Set(rows.map((r) => String(r[k])))].sort();

function HoldingsGrid({ rows }: { rows: Holding[] }) {
  const [sector, setSector] = useState("");
  const [side, setSide] = useState("");
  const [assetClass, setAssetClass] = useState("");
  const data = useMemo(
    () =>
      rows.filter(
        (r) =>
          (!sector || r.sector === sector) &&
          (!side || r.side === side) &&
          (!assetClass || r.asset_class === assetClass),
      ),
    [rows, sector, side, assetClass],
  );
  const table = useTable({ features, columns, data, initialState: { sorting: [{ id: "weight", desc: true }] } });

  return (
    <>
      <div className="mb-3 flex items-center gap-4">
        <Filter label="Sector" value={sector} options={uniq(rows, "sector")} onChange={setSector} />
        <Filter label="Side" value={side} options={uniq(rows, "side")} onChange={setSide} />
        <Filter label="Asset class" value={assetClass} options={uniq(rows, "asset_class")} onChange={setAssetClass} />
        <span className="ml-auto text-xs text-muted-foreground">
          {data.length} of {rows.length} positions
        </span>
      </div>
      {data.length === 0 ? (
        <Empty>No positions match these filters.</Empty>
      ) : (
        <Table data-testid="holdings-table">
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
                        className={cn(
                          "inline-flex items-center gap-1 hover:text-foreground",
                          isNum && "flex-row-reverse",
                        )}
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
              <TableRow
                key={row.id}
                data-status={row.original.status}
                className={cn(
                  row.original.status === "breach" && "bg-[#dc3c3d]/8 hover:bg-[#dc3c3d]/12",
                  row.original.status === "warning" && "bg-[#d97706]/6 hover:bg-[#d97706]/10",
                )}
              >
                {row.getAllCells().map((cell) => (
                  <TableCell
                    key={cell.id}
                    className={cn(
                      "py-1.5 text-xs",
                      (cell.column.columnDef.meta as { num?: boolean } | undefined)?.num && num,
                    )}
                  >
                    <table.FlexRender cell={cell} />
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </>
  );
}

export function HoldingsTable() {
  const q = useHoldings();
  return (
    <ChartCard
      title="Holdings"
      description="Shares = target weight × NAV ÷ latest price (pro forma). Rows with a position-level breach are tinted red, warnings amber. Bond exposure via ETF proxies."
    >
      <QueryState q={q} loadingClass="h-96">
        {(d) => (
          <>
            <Warnings warnings={d.warnings} />
            <HoldingsGrid rows={d.holdings} />
          </>
        )}
      </QueryState>
    </ChartCard>
  );
}
