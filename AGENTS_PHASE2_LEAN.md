# AGENTS_PHASE2_LEAN.md — Build a Lean API, Then the Frontend

Read `docs/REPO_STATE.md` (your own audit) first. This file **overrides** `AGENTS.md` and `AGENTS_FRONTEND_PHASE.md` where they conflict. Everything else in `AGENTS_FRONTEND_PHASE.md` still applies (preserve existing code, search before creating, no stress testing/LLM, no silent fallbacks, no risk math in the frontend, UI palette and labels, Conventional Commits, log decisions in `docs/DECISIONS.md`).

## 1. What changed

The team has decided on **Option 1: build the API, then the Next.js frontend.** The rule "do not build the backend" no longer applies. You are now authorized to create a new `backend/` FastAPI service.

**Time and credits are limited. Build the smallest thing that makes a good-looking, correct app. Speed beats completeness.** Work in tiers. Each tier must leave the repo in a working, committed state, so the team can stop after any tier and still have something usable.

## 2. Preservation rules (still in force)

- **Do not modify the Streamlit app** (`app.py`, `fund_monitor_tab.py`, `requirements.txt` except as noted). It keeps working exactly as before.
- **Copy, don't move.** Port the math from `fund_monitor_tab.py` (risk contributions, VaR/ES, Ledoit-Wolf and factor-model covariance, factor decomposition, tracking error, limit checks) into pure functions under `backend/app/risk/`. Do not refactor the original. Log the duplication in `DECISIONS.md`.
- Keep the holdings, weights, and limits exactly as hard-coded in the Streamlit app. Extract them into `data/seed/portfolio.csv` and `config/limits.yaml`. Do not change any value. Keep the NAV the app already uses.
- Leave `venv/` alone. Don't touch it or try to remove it from git. Just note it in the final report.
- Add `scikit-learn` to the *new* backend's `pyproject.toml`. You may also append it to the root `requirements.txt` (a one-line additive fix).

## 3. Cuts (do NOT build these)

SQLite/SQLModel, holdings CRUD, alert history/persistence, as-of date picker (always use the latest data), Docker, `hypothesis` property tests, 3-year history, `--full-history`, openapi extras, GitHub Actions, the holdings drawer, the sector-factor extras, and the stress-testing hooks. Alerts are computed on the fly from the current snapshot. No database.

## 4. Backend (lean)

- `backend/` with FastAPI + Pydantic v2, managed by **uv** (`pyproject.toml`). CORS for `http://localhost:3000`.
- `backend/app/risk/`: pure functions only (no I/O). Port from the Streamlit math, and add only what the UI needs and the repo lacks: returns by period, drawdown + underwater series, rolling 63d vol, HHI/effective N, days-to-liquidate, P&L contribution. Define each in `docs/METHODOLOGY.md` in one or two lines.
- `backend/app/data/market_data.py`: yfinance download, cache to `data/cache/prices.parquet`. **Only `make data` and `POST /api/data/refresh` touch the network.** Request handlers read the cache only. Use 2 years of history, not 3.
- `backend/app/services/analytics.py`: compute one snapshot from cache + holdings, held in memory, and have the endpoints slice it.
- Missing data returns an explicit `warnings` field, never zeros.
- **Tests:** one pytest file for the math invariants that matter (PCTR sums to 1, CTR sums to σ_p, factor shares + specific = 1, P&L sums to NAV change, parametric VaR = z·σ·NAV, Σ symmetric PSD), run on a small fixture. One TestClient test per endpoint. Nothing more.
- `Makefile` (new): `install`, `data`, `api`, `web`, `types`, `dev`, `test`.

### Endpoints by tier (paths per `AGENTS.md` §7; response shapes as simple as possible)

- **Tier 1:** `/api/health`, `/api/portfolio/summary`, `/api/portfolio/holdings`, `/api/portfolio/performance`, `/api/exposures`, `/api/risk/contributions`, `/api/risk/factors`, `/api/limits` (also serves the alerts: active breaches/warnings).
- **Tier 2:** `/api/exposures/concentration`, `/api/risk/volatility`, `/api/pnl/contributions`, `POST /api/data/refresh`.

## 5. Frontend (lean)

Stack: Next.js (App Router) + TypeScript strict + pnpm + Tailwind + shadcn/ui + TanStack Query + TanStack Table + Recharts + `openapi-typescript` (types generated from the real `/openapi.json`; never hand-written).

- **Tier 1:**
  - Shell: sidebar (Overview, Risk & Exposure, disabled "Stress Testing: Coming soon"), top bar (fund name, NAV, alerts bell with count), red breach banner when any breach is active, dark mode.
  - Overview: KPI row, limit-utilization gauges, performance chart vs SPY, drawdown chart, holdings table (sortable, breach rows highlighted), sector treemap.
  - `/exposure`: tabs for Sector exposure, Contributions (risk contribution; add P&L alongside once the Tier 2 endpoint exists), and Factors.
- **Tier 2:** Concentration tab, Volatility tab, a P&L vs risk side-by-side chart, a refresh button, and a simple `/alerts` page (current alerts only).
- One Playwright smoke test per page (loads with no console errors; breach banner visible). Vitest only for `lib/format.ts`.

## 6. Order of work

1. **Tier 1 backend.** Extract seed/config, port math, snapshot, endpoints, minimal tests. Commit. Run `make data` and verify with the Tier 1 endpoints via `curl` on the real cache. Fix any numbers that don't reconcile with what the Streamlit app shows for the same inputs.
2. **Tier 1 frontend.** Shell, Overview, `/exposure` (3 tabs). Commit.
3. **Report to the team and stop.** Say what's working, how to run it, and what Tier 2 would add. Do **not** continue into Tier 2 unless the prompt that starts the session says to.
4. **Tier 2** (only when asked), then backend endpoints first, then UI.

## 7. Working rules

- Don't over-engineer. Pick the simpler option, log it in one line, and keep going.
- Don't re-audit. `docs/REPO_STATE.md` already exists. Update it only if something you learn contradicts it.
- Cross-check against the Streamlit app: for the same holdings, key numbers (portfolio vol, VaR, factor betas, top risk contributors) should closely match what it shows. If they differ, find out why before building UI on top.
- Keep each commit small and the repo runnable at every commit. Run `make test` before each commit.
- Final report (keep it short): what's built, exact run commands, known gaps, and files outside `backend/` and `frontend/` that you changed.
