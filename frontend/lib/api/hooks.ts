"use client";

// One TanStack Query hook per endpoint, typed from the generated schema.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, unwrap, type Schemas } from "./client";

export type PerfRange = "1M" | "3M" | "YTD" | "1Y" | "ALL";
export type Method = "factor" | "historical";
export type ContribGroup = "position" | "sector" | "asset_class";
export type ExposureGroup = "sector" | "asset_class";

export const useHealth = () =>
  useQuery({ queryKey: ["health"], queryFn: async () => unwrap(await api.GET("/api/health")) });

export const useSummary = () =>
  useQuery({ queryKey: ["summary"], queryFn: async () => unwrap(await api.GET("/api/portfolio/summary")) });

export const useHoldings = () =>
  useQuery({ queryKey: ["holdings"], queryFn: async () => unwrap(await api.GET("/api/portfolio/holdings")) });

export const usePerformance = (range: PerfRange) =>
  useQuery({
    queryKey: ["performance", range],
    queryFn: async () => unwrap(await api.GET("/api/portfolio/performance", { params: { query: { range } } })),
    placeholderData: (prev) => prev,
  });

export const useExposures = (group_by: ExposureGroup) =>
  useQuery({
    queryKey: ["exposures", group_by],
    queryFn: async () => unwrap(await api.GET("/api/exposures", { params: { query: { group_by } } })),
  });

export const useContributions = (method: Method | undefined, group_by: ContribGroup) =>
  useQuery({
    queryKey: ["contributions", method, group_by],
    queryFn: async () => unwrap(await api.GET("/api/risk/contributions", { params: { query: { method, group_by } } })),
    placeholderData: (prev) => prev,
  });

export const useFactors = (method?: Method) =>
  useQuery({
    queryKey: ["factors", method],
    queryFn: async () => unwrap(await api.GET("/api/risk/factors", { params: { query: { method } } })),
  });

export const useLimits = (status: "all" | "active" = "all") =>
  useQuery({
    queryKey: ["limits", status],
    queryFn: async () => unwrap(await api.GET("/api/limits", { params: { query: { status } } })),
  });

// ── Tier 2 ──────────────────────────────────────────────────────────────────
export type PnlWindow = "1D" | "1W" | "MTD" | "1M" | "3M" | "YTD" | "1Y" | "since_start";

export const useConcentration = (top_n = 10) =>
  useQuery({
    queryKey: ["concentration", top_n],
    queryFn: async () => unwrap(await api.GET("/api/exposures/concentration", { params: { query: { top_n } } })),
  });

export const useVolatility = () =>
  useQuery({ queryKey: ["volatility"], queryFn: async () => unwrap(await api.GET("/api/risk/volatility")) });

export const usePnl = (window: PnlWindow, method: Method | undefined, group_by: ContribGroup) =>
  useQuery({
    queryKey: ["pnl", window, method, group_by],
    queryFn: async () =>
      unwrap(await api.GET("/api/pnl/contributions", { params: { query: { window, method, group_by } } })),
    placeholderData: (prev) => prev,
  });

/** POST /api/data/refresh, then refetch every query so the whole UI shows the new snapshot. */
export const useRefresh = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async () => unwrap(await api.POST("/api/data/refresh")),
    onSuccess: () => qc.invalidateQueries(),
  });
};

// ── Phase 3 · editable portfolio ────────────────────────────────────────────
export type PositionIn = Schemas["PositionIn"];

/** Backend-computed totals for a draft (POST /portfolio/preview). Saves nothing; no math in the browser. */
export const usePortfolioPreview = (positions: PositionIn[], enabled: boolean) =>
  useQuery({
    queryKey: ["portfolio-preview", positions],
    queryFn: async () => unwrap(await api.POST("/api/portfolio/preview", { body: { positions } })),
    enabled,
    retry: false,
    placeholderData: (prev) => prev,
  });

export const useSecuritySearch = (q: string, enabled: boolean) =>
  useQuery({
    queryKey: ["securities", q],
    queryFn: async () => unwrap(await api.GET("/api/securities/search", { params: { query: { q, limit: 12 } } })),
    enabled,
    staleTime: 60_000,
  });

/** PUT the full list, then refetch every query so all pages show the new portfolio. */
export const useSaveHoldings = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (positions: PositionIn[]) =>
      unwrap(await api.PUT("/api/portfolio/holdings", { body: { positions } })),
    onSuccess: () => qc.invalidateQueries(),
  });
};

export const useResetPortfolio = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async () => unwrap(await api.POST("/api/portfolio/reset")),
    onSuccess: () => qc.invalidateQueries(),
  });
};

// ── Phase 3 · stress testing ────────────────────────────────────────────────
export type StressRunIn = Schemas["StressRunIn"];

export const useStressScenarios = () =>
  useQuery({
    queryKey: ["stress-scenarios"],
    queryFn: async () => unwrap(await api.GET("/api/stress/scenarios")),
  });

/** A stress run is a pure computation, so it is a query keyed by the request: portfolio edits refetch it. */
export const useStressRun = (body: StressRunIn | null) =>
  useQuery({
    queryKey: ["stress-run", body],
    queryFn: async () => unwrap(await api.POST("/api/stress/run", { body: body! })),
    enabled: body !== null,
    retry: false,
  });

// ── Phase 4 · natural-language scenario drafts (local LLM; never runs or prices anything) ──
export const useParseStatus = () =>
  useQuery({
    queryKey: ["stress-parse-status"],
    queryFn: async () => unwrap(await api.GET("/api/stress/parse/status")),
    staleTime: 30_000,
  });

export const useParseScenario = () =>
  useMutation({
    mutationFn: async (text: string) => unwrap(await api.POST("/api/stress/parse", { body: { text } })),
  });
