"use client";

import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, CheckCircle2, CloudDownload, Plus, Save, Trash2, Undo2 } from "lucide-react";
import {
  useHealth,
  useHoldings,
  usePortfolioPreview,
  useResetPortfolio,
  useSaveHoldings,
  useSummary,
  type PositionIn,
} from "@/lib/api/hooks";
import { count, money, pct, price } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription, CardAction } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ErrorState, Loading, Warnings } from "@/components/common/states";
import { Segmented } from "@/components/common/segmented";
import { ConfirmReset } from "./confirm-reset";
import { TickerInput } from "./ticker-input";

type Side = "long" | "short";
type Unit = "weight" | "shares";
/** One editable row. `exact` holds the full-precision value until the user edits the size box. */
type Row = { id: number; ticker: string; side: Side; unit: Unit; size: string; exact?: number };

const SIDES = [
  { value: "long", label: "Long" },
  { value: "short", label: "Short" },
] as const;
const UNITS = [
  { value: "weight", label: "% NAV" },
  { value: "shares", label: "Shares" },
] as const;

const trimNum = (v: number, dp: number) => String(Number(v.toFixed(dp)));

/** Display string for a size: percent for weights (0.12 → "12"), shares to 2 dp. */
const shown = (unit: Unit, v: number) => (unit === "weight" ? trimNum(Math.abs(v) * 100, 4) : trimNum(v, 2));

/** Row → API position, or a message saying why it isn't complete yet. Unit conversion only, no risk math. */
function toPosition(r: Row): PositionIn | string {
  const ticker = r.ticker.trim();
  if (!ticker) return "enter a ticker";
  const typed = Number(r.size);
  if (r.exact === undefined && (r.size.trim() === "" || !Number.isFinite(typed) || typed <= 0))
    return "enter a positive size";
  const v = r.exact ?? (r.unit === "weight" ? typed / 100 : typed);
  return r.unit === "weight" ? { ticker, side: r.side, weight: v } : { ticker, side: r.side, shares: v };
}

function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

type HoldingRow = { ticker: string; side: string; shares: number; weight: number };

/** Draft rows from the active portfolio: shares for a saved custom book (its source of truth),
 * the seed's exact weights for the default book. */
function initialRows(holdings: HoldingRow[], unit: Unit): Row[] {
  return holdings.map((h, i) => {
    const exact = unit === "weight" ? Math.abs(h.weight) : h.shares;
    return { id: i, ticker: h.ticker, side: h.side as Side, unit, size: shown(unit, exact), exact };
  });
}

/** Loads the active portfolio, then mounts a fresh editor. Reset and discard remount it from server state. */
export function PortfolioEditor() {
  const holdings = useHoldings();
  const health = useHealth();
  const reset = useResetPortfolio();
  const [generation, setGeneration] = useState(0);
  const reinit = () => setGeneration((g) => g + 1);

  if (holdings.isError) return <ErrorState error={holdings.error} />;
  if (health.isError) return <ErrorState error={health.error} />;
  if (!holdings.data || !health.data) return <Loading className="h-[560px]" />;
  const custom = health.data.custom_portfolio ?? false;
  return (
    <Editor
      key={generation}
      initial={initialRows(holdings.data.holdings, custom ? "shares" : "weight")}
      custom={custom}
      resetting={reset.isPending}
      resetError={reset.isError ? reset.error.message : null}
      onReset={() => reset.mutate(undefined, { onSuccess: reinit })}
      onDiscard={reinit}
    />
  );
}

function Editor({
  initial,
  custom,
  resetting,
  resetError,
  onReset,
  onDiscard,
}: {
  initial: Row[];
  custom: boolean;
  resetting: boolean;
  resetError: string | null;
  onReset: () => void;
  onDiscard: () => void;
}) {
  const save = useSaveHoldings();
  const nav = useSummary().data?.nav;
  const [rows, setRows] = useState<Row[]>(initial);
  const [baseline, setBaseline] = useState(() => JSON.stringify(initial.map(toPosition)));

  const parsed = useMemo(() => rows.map(toPosition), [rows]);
  const complete = useMemo(() => parsed.filter((p): p is PositionIn => typeof p !== "string"), [parsed]);
  const incomplete = parsed
    .map((p, i) => (typeof p === "string" ? `Row ${i + 1}: ${p}` : null))
    .filter((m): m is string => m !== null);
  const draftKey = JSON.stringify(parsed);
  const dirty = draftKey !== baseline;

  const debounced = useDebounced(complete, 300);
  const preview = usePortfolioPreview(debounced, debounced.length > 0);
  const pv = debounced.length > 0 ? preview.data : undefined;
  const pvByTicker = useMemo(() => new Map((pv?.positions ?? []).map((p) => [p.ticker, p])), [pv]);
  const previewError = debounced.length > 0 && preview.isError ? preview.error.message : null;

  const update = (id: number, patch: Partial<Row>) =>
    setRows((rs) => rs.map((r) => (r.id === id ? { ...r, ...patch } : r)));

  /** Switch a row's unit using the backend's conversion for that ticker (no browser-side pricing). */
  const switchUnit = (r: Row, unit: Unit) => {
    const p = pvByTicker.get(r.ticker.trim().toUpperCase());
    const v = unit === "weight" ? p?.weight : p?.shares;
    if (v === null || v === undefined) return;
    update(r.id, { unit, size: shown(unit, v), exact: unit === "weight" ? Math.abs(v) : v });
  };

  const onSave = () => save.mutate(complete, { onSuccess: () => setBaseline(draftKey) });
  const addRow = () =>
    setRows((rs) => [
      ...rs,
      { id: Math.max(-1, ...rs.map((r) => r.id)) + 1, ticker: "", side: "long", unit: "weight", size: "" },
    ]);

  const savingNew = save.isPending && (pv?.new_tickers.length ?? 0) > 0;
  const canSave = dirty && incomplete.length === 0 && complete.length > 0 && !previewError && !save.isPending;

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-5 gap-3" data-testid="portfolio-totals">
        {[
          { label: "Positions", value: pv ? count(pv.count) : "—" },
          { label: "Gross exposure", value: pv ? pct(pv.gross_exposure) : "—" },
          { label: "Net exposure", value: pv ? pct(pv.net_exposure) : "—" },
          { label: "Long", value: pv ? pct(pv.long_exposure) : "—" },
          { label: "Short", value: pv ? pct(pv.short_exposure) : "—" },
        ].map((k) => (
          <Card key={k.label} size="sm">
            <CardContent>
              <div className="text-xs text-muted-foreground">{k.label}</div>
              <div className="text-xl font-semibold tabular-nums" data-testid={`total-${k.label}`}>
                {k.value}
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {previewError && (
        <div
          role="alert"
          className="flex gap-2 rounded-md border border-[#dc3c3d]/40 bg-[#dc3c3d]/5 p-3 text-sm"
          data-testid="portfolio-errors"
        >
          <AlertTriangle className="mt-0.5 size-4 shrink-0 text-[#dc3c3d]" aria-hidden />
          <div>
            <div className="font-medium">Fix before saving</div>
            <div className="text-muted-foreground">{previewError}</div>
          </div>
        </div>
      )}
      {resetError && (
        <div role="alert" className="flex gap-2 rounded-md border border-[#dc3c3d]/40 bg-[#dc3c3d]/5 p-3 text-sm">
          <AlertTriangle className="mt-0.5 size-4 shrink-0 text-[#dc3c3d]" aria-hidden />
          <div>
            <div className="font-medium">Reset failed</div>
            <div className="text-muted-foreground">{resetError}</div>
          </div>
        </div>
      )}
      {save.isError && (
        <div role="alert" className="flex gap-2 rounded-md border border-[#dc3c3d]/40 bg-[#dc3c3d]/5 p-3 text-sm">
          <AlertTriangle className="mt-0.5 size-4 shrink-0 text-[#dc3c3d]" aria-hidden />
          <div>
            <div className="font-medium">Save failed. Nothing was changed.</div>
            <div className="text-muted-foreground">{save.error.message}</div>
          </div>
        </div>
      )}
      {save.isSuccess && !dirty && (
        <div
          role="status"
          data-testid="save-success"
          className="flex items-center gap-2 rounded-md border border-[#008a17]/40 bg-[#008a17]/5 p-3 text-sm"
        >
          <CheckCircle2 className="size-4 text-[#008a17]" aria-hidden />
          Saved {save.data.count} positions. Every page now reflects this portfolio.
        </div>
      )}
      <Warnings warnings={save.isSuccess && !dirty ? save.data.warnings : pv?.warnings} />

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            Holdings
            <span
              className={`rounded px-1.5 py-0.5 text-[11px] font-medium ${dirty ? "bg-[#d97706]/15 text-[#b45309] dark:text-[#f59e0b]" : "bg-muted text-muted-foreground"}`}
              data-testid="draft-status"
            >
              {dirty ? "Unsaved changes" : custom ? "Custom portfolio (saved)" : "Default portfolio"}
            </span>
          </CardTitle>
          <CardDescription>
            Size each position in % of NAV or in shares. NAV is fixed at {money(nav)}; shares are stored and weights
            move with prices. Weights and totals are converted by the API at the latest cached close.
          </CardDescription>
          <CardAction className="flex gap-2">
            <ConfirmReset onConfirm={onReset} pending={resetting} />
            <Button variant="outline" size="sm" onClick={onDiscard} disabled={!dirty || save.isPending}>
              <Undo2 aria-hidden />
              Discard changes
            </Button>
            <Button size="sm" onClick={onSave} disabled={!canSave} data-testid="save-portfolio">
              <Save aria-hidden />
              {savingNew ? "Downloading & saving…" : save.isPending ? "Saving…" : "Save portfolio"}
            </Button>
          </CardAction>
        </CardHeader>
        <CardContent>
          {incomplete.length > 0 && (
            <p className="mb-2 text-xs text-[#b45309] dark:text-[#f59e0b]">
              Incomplete rows are not included in the totals and block saving: {incomplete.join("; ")}.
            </p>
          )}
          <Table data-testid="portfolio-table">
            <TableHeader>
              <TableRow>
                <TableHead className="w-28">Ticker</TableHead>
                <TableHead>Name · sector</TableHead>
                <TableHead className="w-32">Side</TableHead>
                <TableHead className="w-64">Size</TableHead>
                <TableHead className="text-right">Price</TableHead>
                <TableHead className="text-right">Market value</TableHead>
                <TableHead className="text-right">Weight</TableHead>
                <TableHead className="w-10" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r, i) => {
                const p = pvByTicker.get(r.ticker.trim().toUpperCase());
                const label = `Row ${i + 1}`;
                const canConvert = p?.in_cache ?? false;
                return (
                  <TableRow key={r.id} data-ticker={r.ticker}>
                    <TableCell>
                      <TickerInput
                        value={r.ticker}
                        rowLabel={label}
                        invalid={!r.ticker.trim()}
                        onChange={(v) => update(r.id, { ticker: v })}
                      />
                    </TableCell>
                    <TableCell className="max-w-72 truncate text-xs">
                      {p?.name ? (
                        <span title={`${p.name} · ${p.sector}`}>
                          {p.name} <span className="text-muted-foreground">· {p.sector}</span>
                        </span>
                      ) : p && !p.in_cache ? (
                        <span className="inline-flex items-center gap-1 text-[#b45309] dark:text-[#f59e0b]">
                          <CloudDownload className="size-3.5" aria-hidden />
                          New ticker: history downloaded on save
                        </span>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </TableCell>
                    <TableCell>
                      <Segmented
                        label={`${label} side`}
                        value={r.side}
                        options={SIDES}
                        onChange={(side) => update(r.id, { side })}
                      />
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-2">
                        <input
                          aria-label={`${label} size (${r.unit === "weight" ? "% of NAV" : "shares"})`}
                          inputMode="decimal"
                          value={r.size}
                          onChange={(e) => update(r.id, { size: e.target.value, exact: undefined })}
                          className="h-8 w-28 rounded-md border bg-background px-2 text-right text-sm tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
                        />
                        <span title={canConvert ? undefined : "Conversion needs a cached price for this ticker"}>
                          <Segmented
                            label={`${label} size unit`}
                            value={r.unit}
                            options={UNITS}
                            onChange={(u) => (canConvert ? switchUnit(r, u) : undefined)}
                          />
                        </span>
                      </div>
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{price(p?.price)}</TableCell>
                    <TableCell className="text-right tabular-nums">{money(p?.market_value)}</TableCell>
                    <TableCell className="text-right tabular-nums">{pct(p?.weight)}</TableCell>
                    <TableCell>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label={`Remove ${r.ticker || label}`}
                        onClick={() => setRows((rs) => rs.filter((x) => x.id !== r.id))}
                      >
                        <Trash2 aria-hidden />
                      </Button>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
          <Button variant="outline" size="sm" className="mt-3" onClick={addRow} data-testid="add-position">
            <Plus aria-hidden />
            Add position
          </Button>
          <p className="mt-3 text-xs text-muted-foreground">
            Tickers not yet in the price cache are downloaded from Yahoo Finance when you save (about 2 years of history
            is required). If prices can&apos;t be fetched, the save is rejected and nothing changes. Bond exposure is
            via ETF proxies.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
