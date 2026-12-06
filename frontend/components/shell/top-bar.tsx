"use client";

import Link from "next/link";
import { Bell, Moon, RefreshCw, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import { useHealth, useLimits, useRefresh, useSummary } from "@/lib/api/hooks";
import { date, money } from "@/lib/format";
import { Button } from "@/components/ui/button";

export function TopBar() {
  const health = useHealth();
  const summary = useSummary();
  const limits = useLimits("active");
  const { resolvedTheme, setTheme } = useTheme();
  const refresh = useRefresh();
  const alertCount = limits.data ? limits.data.breaches + limits.data.warnings_count : null;

  return (
    <header className="sticky top-0 z-20 flex h-14 items-center gap-6 border-b bg-background/95 px-6 backdrop-blur">
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          <div className="truncate text-sm font-semibold">{health.data?.fund_name ?? "Portfolio Risk Room"}</div>
          {health.data?.custom_portfolio && (
            <Link
              href="/portfolio"
              data-testid="custom-portfolio-badge"
              title={`Holdings differ from the default seed (version ${health.data.holdings_version})`}
              className="shrink-0 rounded border border-[#257de0]/40 bg-[#257de0]/10 px-1.5 py-0.5 text-[11px] font-medium text-[#1d6fc9] hover:bg-[#257de0]/20 dark:text-[#6aa9f0]"
            >
              Custom portfolio
            </Link>
          )}
        </div>
        <div className="text-xs text-muted-foreground">
          {health.isError
            ? "API unreachable"
            : health.data?.status === "no_data"
              ? "No price data: run make data"
              : `As of ${date(health.data?.as_of)}`}
        </div>
      </div>
      <div className="ml-auto flex items-center gap-6">
        <div className="text-right">
          <div className="text-[11px] uppercase tracking-wide text-muted-foreground">NAV</div>
          <div className="text-sm font-semibold tabular-nums">{summary.data ? money(summary.data.nav) : "—"}</div>
        </div>
        <div className="flex items-center gap-2">
          <div className="text-right">
            <div className="text-[11px] uppercase tracking-wide text-muted-foreground">Data refreshed</div>
            <div className="text-xs tabular-nums" data-testid="last-refresh">
              {health.data?.last_refresh ? `${health.data.last_refresh.replace("T", " ").slice(0, 16)} UTC` : "—"}
            </div>
            {refresh.isError && (
              <div className="max-w-56 truncate text-[11px] text-[#dc3c3d]" title={refresh.error.message} role="alert">
                Refresh failed: {refresh.error.message}
              </div>
            )}
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => refresh.mutate()}
            disabled={refresh.isPending}
            aria-label="Refresh market data"
            title="Re-download prices from Yahoo Finance and recompute all analytics"
          >
            <RefreshCw className={`size-3.5 ${refresh.isPending ? "animate-spin" : ""}`} aria-hidden />
            {refresh.isPending ? "Refreshing…" : "Refresh"}
          </Button>
        </div>
        <Link
          href="/alerts"
          className="relative rounded-md p-2 hover:bg-muted"
          aria-label={alertCount === null ? "Alerts" : `${alertCount} active alerts`}
          title={limits.data ? `${limits.data.breaches} breaches, ${limits.data.warnings_count} warnings` : "Alerts"}
        >
          <Bell className="size-5" aria-hidden />
          {alertCount !== null && alertCount > 0 && (
            <span
              data-testid="alert-count"
              className={`absolute -top-0.5 -right-0.5 min-w-5 rounded-full px-1 text-center text-[11px] font-semibold leading-5 text-white ${limits.data!.breaches > 0 ? "bg-[#dc3c3d]" : "bg-[#d97706]"}`}
            >
              {alertCount}
            </span>
          )}
        </Link>
        <Button
          variant="ghost"
          size="icon"
          aria-label="Toggle dark mode"
          onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
        >
          <Sun className="hidden size-4 dark:block" aria-hidden />
          <Moon className="size-4 dark:hidden" aria-hidden />
        </Button>
      </div>
    </header>
  );
}
