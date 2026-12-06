"use client";

import { useState } from "react";
import { Play, Plus, RotateCcw, Trash2 } from "lucide-react";
import type { Schemas } from "@/lib/api/client";
import type { StressRunIn } from "@/lib/api/hooks";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

type SectorRow = { id: number; sector: string; value: string };

const FACTOR_HELP: Record<string, string> = {
  Market: "SPY return",
  Size: "IWM − SPY",
  Value: "IWD − IWF",
  Momentum: "MTUM − SPY",
  Quality: "QUAL − SPY",
  "Low Vol": "USMV − SPY",
  Credit: "HYG − IEF",
  Oil: "USO return",
};

const inputCls =
  "h-8 w-full rounded-md border bg-background px-2 text-right text-sm tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-ring/50 aria-invalid:border-[#dc3c3d]";

/** "12.5" -> 0.125; "" -> 0; anything else -> NaN (shown as invalid, blocks Run). */
const pctToDecimal = (s: string) => (s.trim() === "" ? 0 : Number(s) / 100);
const isBad = (s: string) => s.trim() !== "" && !Number.isFinite(Number(s));

type Draft = Schemas["CustomScenarioIn"];
/** 0.4 -> "40" (display only; trims float noise). */
const decimalToPct = (v: number) => String(Number((v * 100).toFixed(4)));

export function CustomBuilder({
  factors,
  sectors,
  onRun,
  running,
  initial,
}: {
  factors: string[];
  sectors: string[];
  onRun: (body: StressRunIn) => void;
  running: boolean;
  /** Optional draft to prefill (e.g. from "Describe a scenario"). Remount with a new key to load another. */
  initial?: Draft;
}) {
  const [name, setName] = useState(initial?.name ?? "");
  const [shocks, setShocks] = useState<Record<string, string>>(() =>
    Object.fromEntries(Object.entries(initial?.factor_shocks ?? {}).map(([k, v]) => [k, decimalToPct(v)])),
  );
  const [rates, setRates] = useState(initial?.rates_bp ? String(initial.rates_bp) : "");
  const [rows, setRows] = useState<SectorRow[]>(() =>
    Object.entries(initial?.sector_shocks ?? {}).map(([sector, v], id) => ({ id, sector, value: decimalToPct(v) })),
  );

  const bad = Object.values(shocks).some(isBad) || isBad(rates) || rows.some((r) => isBad(r.value) || !r.sector);
  const dupSector = new Set(rows.map((r) => r.sector)).size !== rows.length;

  const reset = () => {
    setName("");
    setShocks({});
    setRates("");
    setRows([]);
  };

  const run = () => {
    const factor_shocks = Object.fromEntries(
      Object.entries(shocks)
        .filter(([, v]) => v.trim() !== "" && Number(v) !== 0)
        .map(([k, v]) => [k, pctToDecimal(v)]),
    );
    const sector_shocks = Object.fromEntries(
      rows.filter((r) => r.value.trim() !== "").map((r) => [r.sector, pctToDecimal(r.value)]),
    );
    onRun({
      custom: {
        name: name.trim() || "Custom scenario",
        factor_shocks,
        rates_bp: rates.trim() === "" ? 0 : Number(rates),
        sector_shocks,
      },
    });
  };

  const unused = sectors.filter((s) => !rows.some((r) => r.sector === s));

  return (
    <Card data-testid="custom-builder">
      <CardHeader>
        <CardTitle className="text-sm font-semibold">Custom scenario</CardTitle>
        <CardDescription className="text-xs">
          Factor shocks move every position by its beta to that factor (ETF proxies). Rates move bond ETFs by −duration
          × Δy. A sector shock is the whole return for positions in that sector. Positions in other sectors move only
          through the factor shocks you set here; with none, they are unchanged.
        </CardDescription>
        <CardAction className="flex gap-2">
          <Button variant="outline" size="sm" onClick={reset}>
            <RotateCcw aria-hidden />
            Reset
          </Button>
          <Button size="sm" onClick={run} disabled={bad || dupSector || running} data-testid="run-custom">
            <Play aria-hidden />
            {running ? "Running…" : "Run"}
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <label className="flex max-w-sm flex-col gap-1 text-xs text-muted-foreground">
          Name this scenario
          <input
            value={name}
            maxLength={80}
            onChange={(e) => setName(e.target.value)}
            placeholder="Custom scenario"
            className="h-8 rounded-md border bg-background px-2 text-sm text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
          />
        </label>

        <fieldset>
          <legend className="mb-2 text-xs font-semibold text-muted-foreground">Factor shocks (% return)</legend>
          <div className="grid grid-cols-5 gap-3">
            {factors.map((f) => (
              <label key={f} className="flex flex-col gap-1 text-xs">
                <span>
                  {f} <span className="text-muted-foreground">· {FACTOR_HELP[f] ?? "ETF proxy"}</span>
                </span>
                <input
                  aria-label={`${f} shock (%)`}
                  aria-invalid={isBad(shocks[f] ?? "") || undefined}
                  inputMode="decimal"
                  placeholder="0"
                  value={shocks[f] ?? ""}
                  onChange={(e) => setShocks((s) => ({ ...s, [f]: e.target.value }))}
                  className={inputCls}
                />
              </label>
            ))}
            <label className="flex flex-col gap-1 text-xs">
              <span>
                Rates <span className="text-muted-foreground">· yield change, bp</span>
              </span>
              <input
                aria-label="Rates shock (bp)"
                aria-invalid={isBad(rates) || undefined}
                inputMode="decimal"
                placeholder="0"
                value={rates}
                onChange={(e) => setRates(e.target.value)}
                className={inputCls}
              />
            </label>
          </div>
        </fieldset>

        <fieldset>
          <legend className="mb-2 text-xs font-semibold text-muted-foreground">Sector shocks (% return)</legend>
          {rows.length > 0 && (
            <div className="mb-2 flex flex-col gap-2">
              {rows.map((r) => (
                <div key={r.id} className="flex items-center gap-2">
                  <select
                    aria-label="Sector"
                    value={r.sector}
                    onChange={(e) =>
                      setRows((rs) => rs.map((x) => (x.id === r.id ? { ...x, sector: e.target.value } : x)))
                    }
                    className="h-8 w-64 rounded-md border bg-background px-2 text-sm"
                  >
                    {[r.sector, ...unused].map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                  <input
                    aria-label={`${r.sector} shock (%)`}
                    aria-invalid={isBad(r.value) || undefined}
                    inputMode="decimal"
                    placeholder="0"
                    value={r.value}
                    onChange={(e) =>
                      setRows((rs) => rs.map((x) => (x.id === r.id ? { ...x, value: e.target.value } : x)))
                    }
                    className={inputCls.replace("w-full", "w-28")}
                  />
                  <span className="text-xs text-muted-foreground">%</span>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`Remove ${r.sector} shock`}
                    onClick={() => setRows((rs) => rs.filter((x) => x.id !== r.id))}
                  >
                    <Trash2 aria-hidden />
                  </Button>
                </div>
              ))}
            </div>
          )}
          <Button
            variant="outline"
            size="sm"
            disabled={unused.length === 0}
            onClick={() =>
              setRows((rs) => [
                ...rs,
                { id: Math.max(-1, ...rs.map((x) => x.id)) + 1, sector: unused[0] ?? "", value: "" },
              ])
            }
          >
            <Plus aria-hidden />
            Add sector shock
          </Button>
        </fieldset>
        {bad && <p className="text-xs text-[#dc3c3d]">Every shock must be a number (e.g. -20 for a 20% fall).</p>}
      </CardContent>
    </Card>
  );
}
