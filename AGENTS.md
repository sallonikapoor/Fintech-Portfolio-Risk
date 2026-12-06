# AGENTS.md — Portfolio Risk Platform (Simulated Hedge Fund)

This file is the build prompt and the standing instructions for any coding agent working in this repo. Read all of it before writing code. When something here conflicts with a guess, this file wins. When this file is silent, choose the simplest option that fits the conventions below and note it in `docs/DECISIONS.md`.

---

## 1\. Mission

Build a risk analytics platform for a **fictional long/short hedge fund**. It shows where the portfolio's risk and exposure come from, and it flags concentrations and limit breaches before they become problems. It should feel like a simplified version of institutional tools such as BlackRock Aladdin, MSCI RiskMetrics/Barra, or Bloomberg PORT.

### Scope for this phase

| In scope (build now) | Out of scope (do NOT build yet) |
| :---- | :---- |
| **Feature 1: Portfolio dashboard**: holdings store, summary stats, breakdowns, limit-breach alerts | Stress testing / scenario simulator (2008, COVID, rate shocks, sector selloffs) |
| **Feature 2: Risk exposure**: sector exposure, concentration, volatility, P\&L contribution, risk contribution, factor exposures | LLM wrapper for custom scenarios |
| Data ingestion, caching, seed portfolio, tests | Auth, multi-user, real brokerage connections, live trading |

Stress testing comes later. Section 12 lists the hooks to leave for it. Do not build scenario logic, scenario UI, or LLM calls in this phase.

---

## 2\. Tech stack (use exactly these unless a decision is logged)

### Backend: analytics and API

| Concern | Tool | Notes |
| :---- | :---- | :---- |
| Language | **Python 3.12+** | Type hints everywhere |
| Package / env manager | **uv** | `pyproject.toml` \+ `uv.lock`, no `requirements.txt` |
| API framework | **FastAPI** | Pydantic v2 models for every request/response |
| Server | **Uvicorn** (via `fastapi dev` / `fastapi run`) |  |
| Numerics | **NumPy**, **pandas**, **SciPy** | All risk math is vectorized; no Python loops over dates |
| Regression | **statsmodels** (OLS) | Factor betas |
| Covariance shrinkage | **scikit-learn** (`LedoitWolf`) | Historical covariance method |
| Market data | **yfinance** | Unofficial Yahoo API: always cache, never call inside a request handler |
| Price cache | **Parquet** via **pyarrow** | `data/cache/prices.parquet` |
| App database | **SQLite** via **SQLModel** (SQLAlchemy 2.x) | Holdings, limits, alerts, run metadata |
| Config | **pydantic-settings** \+ `config/limits.yaml` (PyYAML) |  |
| Lint / format | **ruff** (lint \+ format) |  |
| Type check | **pyright** (basic → strict on `risk/`) |  |
| Tests | **pytest**, **hypothesis** (property tests on math invariants) |  |

### Frontend: dashboard

| Concern | Tool | Notes |
| :---- | :---- | :---- |
| Framework | **Next.js (App Router), latest stable** \+ **React** \+ **TypeScript (strict)** |  |
| Runtime / package manager | **Node 22 LTS+**, **pnpm** |  |
| Styling | **Tailwind CSS** |  |
| Components | **shadcn/ui** (Radix primitives) | Cards, tables, tabs, badges, alerts, dialogs |
| Data fetching | **TanStack Query** | One hook per endpoint in `lib/api/` |
| Tables | **TanStack Table** | Sortable, filterable holdings and exposure tables |
| Charts | **Recharts** | Bar, line, area, treemap |
| API types | **openapi-typescript** | Generate `lib/api/schema.d.ts` from FastAPI's `/openapi.json`; never hand-write API types |
| Number formatting | `Intl.NumberFormat` helpers in `lib/format.ts` |  |
| Lint / format | **ESLint** \+ **Prettier** |  |
| Tests | **Vitest** (units), **Playwright** (one smoke test per page) |  |

### Tooling

- **Makefile** at the repo root for the common commands (Section 10).  
- **Docker Compose** (optional, Milestone 6): `api` \+ `web` services.  
- **GitHub Actions** CI: ruff, pyright, pytest, `pnpm lint`, `pnpm typecheck`, `pnpm build`.  
- **Git**: Conventional Commits (`feat:`, `fix:`, `test:`, `docs:`, `refactor:`).

---

## 3\. Repository layout

```
.
├── AGENTS.md
├── Makefile
├── docker-compose.yml            # Milestone 6
├── config/
│   ├── limits.yaml               # risk limits + alert thresholds
│   ├── factors.yaml              # factor proxy definitions
│   └── settings.example.env
├── data/
│   ├── seed/portfolio.csv        # fictional fund holdings (target weights)
│   ├── seed/securities.csv       # ticker → name, sector, industry, asset class
│   └── cache/                    # gitignored parquet price cache
├── backend/
│   ├── pyproject.toml
│   ├── app/
│   │   ├── main.py               # FastAPI app, CORS, router registration
│   │   ├── settings.py
│   │   ├── db.py                 # SQLModel engine/session
│   │   ├── models/               # SQLModel tables
│   │   ├── schemas/              # Pydantic response models
│   │   ├── api/                  # routers: portfolio, exposures, risk, pnl, alerts, data
│   │   ├── data/
│   │   │   ├── market_data.py    # yfinance fetch + parquet cache
│   │   │   └── seed.py           # builds holdings from seed CSVs
│   │   ├── risk/                 # PURE functions only: no I/O, no DB
│   │   │   ├── returns.py
│   │   │   ├── covariance.py     # sample, Ledoit-Wolf, EWMA
│   │   │   ├── factor_model.py
│   │   │   ├── contributions.py  # MCTR / CTR / PCTR, P&L attribution
│   │   │   ├── metrics.py        # vol, VaR, ES, drawdown, Sharpe, beta
│   │   │   ├── exposure.py       # gross/net/long/short, sector, concentration, liquidity
│   │   │   └── limits.py         # limit evaluation → alerts
│   │   ├── services/
│   │   │   └── analytics.py      # orchestration: loads data, calls risk/, caches results
│   │   └── scenarios/            # EMPTY placeholder for the stress-testing phase
│   └── tests/
│       ├── fixtures/             # small committed parquet files for offline tests
│       ├── risk/                 # math unit + property tests
│       └── api/                  # endpoint tests with FastAPI TestClient
├── frontend/
│   ├── package.json
│   ├── app/
│   │   ├── layout.tsx            # shell: sidebar, top bar, as-of date, alerts bell
│   │   ├── page.tsx              # Overview (Feature 1)
│   │   ├── exposure/page.tsx     # Risk & Exposure (Feature 2)
│   │   └── alerts/page.tsx
│   ├── components/
│   │   ├── kpi/                  # StatCard, KpiRow
│   │   ├── charts/               # PerformanceChart, DrawdownChart, ExposureBar, ContributionBar, SectorTreemap, RollingVolChart
│   │   ├── tables/               # HoldingsTable, ExposureTable, ContributionTable
│   │   └── alerts/               # AlertBanner, AlertList, LimitGauge
│   └── lib/
│       ├── api/                  # schema.d.ts (generated) + query hooks
│       └── format.ts
└── docs/
    ├── DECISIONS.md              # log of every deviation / judgment call
    └── METHODOLOGY.md            # human-readable version of Section 5
```

**Hard rule:** everything under `backend/app/risk/` is pure. It takes NumPy/pandas objects in and returns NumPy/pandas or dataclasses out. No network, DB, file I/O, or globals. This keeps the math testable and lets the stress-testing phase reuse it.

---

## 4\. Data model

### 4.1 Fictional fund

- **Name:** Northbridge Capital Partners, Global Equity Long/Short Fund (fictional).  
- **Inception NAV:** \$500,000,000 USD. **Base currency:** USD only (no FX in this phase).  
- **Benchmark:** SPY.  
- **As-of date:** configurable (`AS_OF_DATE`). Defaults to the latest trading day in the price cache.

### 4.2 Security master: `securities` table / `data/seed/securities.csv`

| Field | Type | Notes |
| :---- | :---- | :---- |
| `ticker` | str, PK | Yahoo ticker |
| `name` | str | Company / fund name |
| `asset_class` | enum `equity` \| `etf` \| `bond` | Bonds are represented by bond ETF proxies (TLT, IEF, LQD, HYG) since yfinance has no single-bond prices |
| `sector` | str | GICS sector (11 sectors). ETFs use `Multi-Sector` unless single-sector; bond proxies use `Fixed Income` |
| `industry` | str | GICS industry |
| `country` | str | Default `US` |
| `duration` | float \| null | Effective duration for bond proxies (hook for future rate shocks) |

### 4.3 Holdings: `holdings` table

| Field | Type | Notes |
| :---- | :---- | :---- |
| `id` | int PK |  |
| `ticker` | FK → securities |  |
| `side` | enum `long` \| `short` |  |
| `shares` | float \> 0 | Always positive; sign comes from `side` |
| `cost_basis` | float | Avg entry price per share |
| `entry_date` | date |  |
| `notes` | str \| null |  |

Derived fields are computed by the API, never stored: `signed_qty = shares × (+1 long / −1 short)`, `price` (latest close), `market_value = signed_qty × price`, `weight = market_value / NAV`, `unrealized_pnl = signed_qty × (price − cost_basis)`.

Cash: `cash = NAV_inception − Σ signed_qty × price_at_inception`. Cash is constant (ignore financing, borrow costs, and dividends in cash for this phase, and log that simplification in DECISIONS.md). `NAV_t = cash + Σ signed_qty × price_t`.

### 4.4 Seed portfolio: `data/seed/portfolio.csv`

Columns: `ticker, side, target_weight, entry_date`. `seed.py` converts target weights into shares using the close on `entry_date`: `shares = round(|target_weight| × NAV / price)`, and sets `cost_basis` to that close.

Composition, so every feature has something to show:

- \~25 long equities across at least 9 GICS sectors, with large-cap US names.  
- \~6 short equities, at least 2 in the same sector as longs (so net vs gross sector exposure differs).  
- 2–3 equity ETFs, including a short SPY or QQQ hedge.  
- 3 bond-proxy ETFs (e.g., TLT, LQD, HYG), long.  
- **Deliberate issues so alerts fire on day one:**  
  - one single name above the 10% position limit (e.g., a mega-cap tech name at \~12%),  
  - Information Technology gross exposure close to or above the 30% sector limit,  
  - one position with poor liquidity (\> 5 days to liquidate at 20% of ADV). Use a smaller-cap name sized large.

Target gross exposure ≈ 160–180% of NAV, net exposure ≈ 40–60%.

### 4.5 Market data

- `market_data.py` downloads **daily** OHLCV plus adjusted close for all holdings, benchmark, factor proxies, and `^IRX` (13-week T-bill, risk-free rate). Lookback is 3 years from the as-of date.  
- **Returns use adjusted close; market values use raw close.**  
- Cache to `data/cache/prices.parquet` in long format (`date, ticker, close, adj_close, volume`). Refresh only via `POST /api/data/refresh` or `make data`. API reads never hit the network.  
- Align to the NYSE trading calendar. Forward-fill gaps up to 3 days, and drop tickers with more than 5% missing data with a logged warning.  
- Tests use the committed fixtures in `backend/tests/fixtures/` and never the network.

### 4.6 Factor proxies: `config/factors.yaml`

Use ETF return series (or long-short spreads of ETFs) as observable factors. This is a simplified, transparent stand-in for a Barra-style fundamental model.

| Factor | Proxy return |
| :---- | :---- |
| Market | SPY |
| Size | IWM − SPY |
| Value | IWD − IWF |
| Momentum | MTUM − SPY |
| Quality | QUAL − SPY |
| Low Volatility | USMV − SPY |
| Rates | IEF |
| Credit | HYG − IEF |
| Oil / Energy | USO |
| Sector factors (optional, Milestone 5\) | XLK, XLF, XLV, XLE, XLI, XLY, XLP, XLU, XLB, XLRE, XLC, each minus SPY |

---

## 5\. Risk methodology (implement exactly)

These are the standard measures reported by institutional risk systems: ex-ante volatility, VaR, Expected Shortfall, beta, factor exposures, and marginal/percent contribution to risk. Document each one in `docs/METHODOLOGY.md` with the formula and a one-line plain-English meaning.

**Conventions:** daily returns are simple returns; annualize vol with √252 and return with ×252; 1-day horizon for VaR/ES unless stated. `w` is the vector of signed position weights (MV / NAV); cash has weight but zero variance.

### 5.1 Portfolio stats (Overview)

- **Total NAV, gross exposure** `Σ|MV_i| / NAV`, **net exposure** `Σ MV_i / NAV`, **long exposure**, **short exposure**.  
- **Number of holdings**, **number of sectors represented** (count of sectors with non-zero gross exposure).  
- **Pro forma historical NAV series**: current holdings held constant over the lookback. Label it "pro forma (current holdings)" everywhere in the UI. All historical stats come from this series.  
- **Returns**: 1D, 1W, MTD, QTD, YTD, 1Y, since inception, and annualized.  
- **Realized volatility**: annualized std of daily returns over 21, 63, and 252 days, plus a rolling 63-day series for the chart.  
- **Max drawdown** `min_t (NAV_t / max_{s≤t} NAV_s − 1)`, **current drawdown**, and an underwater series for the chart.  
- **Sharpe** `(mean(r − rf) × 252) / (std(r) × √252)`, **Sortino** (downside deviation), **beta to SPY** (OLS, 252d), **correlation to SPY**.  
- **VaR (1-day, 95% and 99%)**:  
  - Historical: the empirical quantile of the pro forma daily P\&L over 500 days.  
  - Parametric: `z_α × σ_p,daily × NAV` using the model covariance (5.3).  
- **Expected Shortfall / CVaR (97.5%)**: mean loss beyond the VaR threshold (historical).

### 5.2 Exposure

- **By sector**: long, short, gross, and net exposure (% NAV and \$). The same aggregation works for industry and asset class (`group_by` parameter).  
- **Concentration**:  
  - Top 5 / top 10 positions by \|weight\|, with their combined share of gross exposure.  
  - **HHI** on gross-normalized weights `h_i = |MV_i| / Σ|MV_j|`: `HHI = Σ h_i²`. **Effective number of positions** `= 1 / HHI`.  
  - Flag any position with `|w_i|` above the single-name limit.  
- **Liquidity**: `days_to_liquidate_i = |signed_qty_i| / (participation × ADV20_i)` with participation \= 20%.

### 5.3 Covariance estimation (two methods, user-selectable)

1. **Historical**: Ledoit-Wolf shrunk covariance of daily returns over 252 days. This is the default for VaR cross-checks.  
2. **Factor model**: the default for risk decomposition.  
   - For each asset, run an OLS time-series regression of daily excess returns on factor returns over 252 days to get `β_i` (row of `B`, N×K) and residual variance `d_i`.  
   - Factor covariance `F` (K×K): EWMA with λ \= 0.94 (RiskMetrics convention), seeded with the sample covariance.  
   - `Σ = B F Bᵀ + D`, where `D = diag(d)`.  
- Optional EWMA vol toggle for single-name vol (λ \= 0.94).

### 5.4 Risk contribution (ex-ante, current weights)

With `Σ` from 5.3:

- Portfolio vol: `σ_p = √(wᵀ Σ w)`  
- **Marginal contribution (MCTR)**: `MCTR_i = (Σ w)_i / σ_p`  
- **Contribution (CTR)**: `CTR_i = w_i × MCTR_i`, where `Σ CTR_i = σ_p`  
- **Percent contribution (PCTR)**: `PCTR_i = CTR_i / σ_p`, where `Σ PCTR_i = 1`. A negative PCTR means the position is a hedge.  
- Roll up to sector, industry, and asset class by summing CTR.  
- **Factor decomposition** (factor-model method):  
  - Portfolio factor exposures `x = Bᵀ w` (K-vector). Show them as "beta to each factor".  
  - Factor variance `xᵀ F x`, specific variance `wᵀ D w`, which sum to `σ_p²`.  
  - Per-factor contribution share `x_k (F x)_k / σ_p²`. Specific share `= wᵀ D w / σ_p²`. All shares sum to 1\.  
- Also report **ex-ante tracking error vs SPY**: `√((w − w_b)ᵀ Σ (w − w_b))`, with the benchmark treated as 100% SPY.

### 5.5 P\&L contribution (ex-post)

For a window `[t0, t1]` chosen in the UI (presets: 1D, 1W, MTD, YTD, 1Y, since inception):

- `PnL_i = signed_qty_i × (P_i,t1 − P_i,t0)` using raw close.  
- `Contribution_i (% NAV) = PnL_i / NAV_t0`.  
- These must sum exactly to the portfolio P\&L (cash contributes 0). Roll up by sector and asset class.  
- Show **P\&L contribution vs risk contribution side by side**. This is the key "are we paid for the risk we take?" view.

### 5.6 Required numerical invariants (enforce in tests)

- `Σ PCTR_i = 1` (tolerance 1e-8)  
- `Σ CTR_i = σ_p`  
- Factor shares \+ specific share \= 1  
- `Σ PnL_i = NAV_t1 − NAV_t0`  
- Sum of weights (including cash) \= 1  
- Parametric VaR \= `z × σ × NAV` exactly  
- `Σ` is symmetric positive semi-definite (smallest eigenvalue ≥ −1e-10)

---

## 6\. Limits and alerts

### 6.1 `config/limits.yaml` (starting values; editable without code changes)

```yaml
warning_threshold: 0.80        # warn at 80% of a limit
limits:
  single_name_max_abs_weight: 0.10
  sector_max_gross: 0.30
  sector_max_net: 0.20
  gross_exposure_max: 2.00
  net_exposure_min: 0.00
  net_exposure_max: 0.80
  top10_max_gross_share: 0.60
  var_99_1d_max_pct_nav: 0.03
  portfolio_vol_annual_max: 0.18
  single_name_max_pctr: 0.15
  days_to_liquidate_max: 5
  beta_to_spy_max_abs: 0.80
```

&nbsp;

### 6.2 Behavior

- `risk/limits.py` evaluates every limit against the current analytics and returns `LimitCheck` records with `limit_id, scope (portfolio | sector:<name> | position:<ticker>), value, limit, utilization = value / limit, status (ok | warning | breach)`.  
- Persist alerts in the `alerts` table with `first_seen`, `last_seen`, `status (active | resolved)`, `severity (warning | breach)`. Re-running analytics updates existing alerts and does not duplicate them. An alert resolves when the check returns to `ok`.  
- **UI**: a red banner on every page when any breach is active, an alerts bell with a count in the top bar, an `/alerts` page with history, and **limit utilization gauges** (bar from 0–100%+ coloured ok/warning/breach) on the Overview.

---

## 7\. API contract (FastAPI, prefix `/api`)

Every endpoint accepts an optional `as_of` (date) query param. All responses are Pydantic models. Monetary values are USD floats, and weights and percentages are decimals (0.12 \= 12%). The frontend formats them.

| Method | Path | Returns |
| :---- | :---- | :---- |
| GET | `/health` | status, as-of date, last data refresh time |
| GET | `/portfolio/summary` | NAV, gross/net/long/short, holdings count, sectors count, returns by period, vol (21/63/252), max & current drawdown, Sharpe, Sortino, beta, VaR 95/99 (hist \+ param), ES |
| GET | `/portfolio/holdings` | holdings with all derived fields (Section 4.3) \+ vol, beta, PCTR, days-to-liquidate |
| POST/PUT/DELETE | `/portfolio/holdings[/{id}]` | CRUD on holdings (validate ticker exists in cache) |
| GET | `/portfolio/performance?start&end` | pro forma NAV series, cumulative return, SPY cumulative return, drawdown series, rolling 63d vol |
| GET | `/exposures?group_by=sector|industry|asset_class` | long/short/gross/net per group |
| GET | `/exposures/concentration` | top N, HHI, effective N, liquidity table |
| GET | `/risk/volatility` | per-holding vol (21/63/252, EWMA) \+ portfolio rolling vol |
| GET | `/risk/contributions?method=factor|historical&group_by=position|sector|asset_class` | σ\_p, MCTR, CTR, PCTR rows |
| GET | `/risk/factors` | factor exposures `x`, factor/specific variance split, per-factor contribution, tracking error |
| GET | `/pnl/contributions?start&end&group_by=` | P\&L \$ and % NAV per row, plus the total |
| GET | `/alerts?status=active|resolved|all` | alert records |
| GET | `/limits` | limit checks with utilization |
| POST | `/data/refresh` | re-download prices, rebuild cache, recompute analytics |

Performance: `services/analytics.py` computes a full `AnalyticsSnapshot` once per `(as_of, holdings_version)` and caches it in memory (`functools.lru_cache` or a dict keyed by hash). Endpoints slice the snapshot. Target p95 under 300 ms per endpoint after warm-up for about 40 holdings.

---

## 8\. Frontend spec

### 8.1 App shell

Left sidebar: **Overview**, **Risk & Exposure**, **Alerts** (Stress Testing appears greyed out with "Coming soon"). Top bar: fund name, as-of date picker, NAV, alerts bell, data-refresh button with last-refreshed time. Breach banner sits under the top bar when active. Dark mode is supported via shadcn theming.

### 8.2 Overview page (`/`): Feature 1

1. **KPI row** (StatCards): NAV, Gross / Net exposure, \# Holdings, \# Sectors, YTD return, 63d vol, Max drawdown, 1-day 99% VaR. Each card shows the value, a small delta vs the prior day where meaningful, and a tooltip with the definition from METHODOLOGY.md.  
2. **Limit utilization panel**: gauges for each portfolio-level limit, sorted by utilization.  
3. **Performance chart**: pro forma cumulative return vs SPY, with range presets (1M, 3M, YTD, 1Y, 3Y).  
4. **Drawdown (underwater) chart**.  
5. **Holdings table** (TanStack Table): ticker, name, sector, asset class, side, shares, price, market value, weight, unrealized P\&L (\$, %), 63d vol, PCTR, days-to-liquidate. Sortable and filterable by sector, side, and asset class. Rows in breach are highlighted. Clicking a row opens a drawer with the price chart and position stats.  
6. **Breakdown cards**: sector treemap (gross exposure), long vs short bar by sector, asset-class split.

### 8.3 Risk & Exposure page (`/exposure`): Feature 2

Tabs:

1. **Sector exposure**: diverging horizontal bar chart (long right, short left, net marker), table with long/short/gross/net, and limit lines drawn on the chart.  
2. **Concentration**: top 10 table \+ bar, HHI and effective-N cards, liquidity table with flags.  
3. **Volatility**: rolling portfolio vol chart (21d and 63d), per-holding vol bar chart, and a toggle between realized and EWMA.  
4. **Contributions**: the centerpiece.  
   - Controls: method (factor / historical), group by (position / sector / asset class), P\&L window.  
   - **Side-by-side bar chart**: P\&L contribution vs risk contribution (PCTR) per row, sorted by \|risk contribution\|. Show the top 15 with an "Other" row.  
   - Table: weight, P\&L \$, P\&L % NAV, MCTR, CTR, PCTR, and a "risk-adjusted" flag (high PCTR with negative P\&L).  
5. **Factors**: factor exposure bar chart (beta to each factor), donut or stacked bar of factor vs specific variance, per-factor contribution table, and a tracking error card.

### 8.4 UI rules

- Colors: long/positive \= green family, short/negative \= red family, neutral \= slate. Warning \= amber, breach \= red. Use one consistent palette across all charts.  
- Every chart has a title, units in the axis label, a tooltip with exact values, and an empty/loading/error state.  
- Number formats: `$1.23B / $45.6M` for money, `12.3%` for weights, 2 dp for ratios.  
- Every page works at 1280px and above. Mobile is not required.

---

## 9\. Build plan (milestones; finish each one's acceptance criteria before moving on)

**M1: Skeleton and data**

- Repo layout, uv \+ pnpm projects, Makefile, CI, ruff/pyright/ESLint passing.  
- `securities.csv`, `portfolio.csv`, `factors.yaml`, `limits.yaml` created per Section 4\.  
- `market_data.py` downloads and caches prices. `seed.py` builds holdings in SQLite. Test fixtures committed.  
- ✅ `make data && make seed` produces a populated DB and cache. `/api/health` returns 200\.

**M2: Core math (`risk/`), test-first**

- returns, metrics (vol, drawdown, Sharpe, Sortino, beta, VaR, ES), exposure, concentration, liquidity, covariance (LW, EWMA), factor model, contributions, P\&L attribution, limits.  
- ✅ Every invariant in 5.6 has a test. A golden test on a synthetic 3-asset portfolio with a hand-computed covariance matches to 1e-10. Hypothesis property tests on random weights and PSD matrices pass. Coverage of `risk/` ≥ 90%.

**M3: API**

- `services/analytics.py` snapshot plus all endpoints in Section 7\. Generate the OpenAPI schema.  
- ✅ TestClient tests for every endpoint, the seeded portfolio produces at least the three deliberate alerts from 4.4, and response times meet the target.

**M4: Overview page (Feature 1\)**

- App shell, generated API types, KPI row, limit gauges, performance and drawdown charts, holdings table, breakdown cards, alert banner and bell.  
- ✅ Playwright smoke test loads `/` with no console errors, and the breach banner is visible for the seeded portfolio.

**M5: Risk & Exposure page (Feature 2\)**

- All five tabs from 8.3, plus `/alerts`.  
- ✅ Playwright smoke test passes for `/exposure` and `/alerts`. The contributions chart total matches `/pnl/contributions` total and PCTR sums to 100% on screen (±0.1% rounding).

**M6: Polish**

- METHODOLOGY.md complete, README with screenshots, Docker Compose, holdings CRUD UI (add / edit / remove a position, with analytics re-running).  
- ✅ `docker compose up` serves the full app on a clean machine.

---

## 10\. Commands

```sh
make install     # uv sync (backend) + pnpm install (frontend)
make data        # download/refresh price cache (network)
make seed        # build SQLite holdings from data/seed/*.csv
make dev         # run API (localhost:8000) and web (localhost:3000) together
make api         # cd backend && uv run fastapi dev app/main.py
make web         # cd frontend && pnpm dev
make types       # regenerate frontend/lib/api/schema.d.ts from /openapi.json
make test        # pytest + vitest
make e2e         # playwright
make lint        # ruff check, ruff format --check, pyright, eslint, tsc --noEmit
```

Run `make lint test` before every commit. Never commit with failing tests.

---

## 11\. Agent working rules

1. **Math correctness beats UI.** If a number on screen cannot be traced to a formula in Section 5 and a test, it is a bug.  
2. **No silent fallbacks.** If data is missing, the API returns an explicit warning field and the UI shows it. Never substitute zeros or fabricated prices.  
3. **No network in tests or request handlers.** Only `make data` / `POST /data/refresh` touch yfinance.  
4. **Don't invent metrics.** Use only the measures defined here. Any new one goes into METHODOLOGY.md and DECISIONS.md first.  
5. **Keep `risk/` pure and typed.** Use dataclasses or Pydantic for outputs, NumPy arrays aligned to an explicit `tickers` index, and assert alignment.  
6. **Small PR-sized steps.** One milestone sub-item per commit, Conventional Commit messages.  
7. **Log judgment calls** in `docs/DECISIONS.md` (date, decision, reason, alternative considered).  
8. **Label simplifications in the UI**: "pro forma (current holdings)", "bond exposure via ETF proxies", "factor model: ETF proxies".  
9. **Don't build stress testing or LLM features** in this phase, even if they look easy.  
10. When unsure between two reasonable options, pick the simpler one, log it, and keep going.

---

## 12\. Hooks to leave for the stress-testing phase (do not implement)

- `backend/app/scenarios/` exists with an empty `__init__.py` and a `README.md` describing the intended interface: `apply_shock(holdings, factor_shocks: dict[str, float], asset_shocks: dict[str, float]) -> ScenarioResult`.  
- Factor betas (`B`) and `duration` on bond proxies stay accessible through `services/analytics.py`, since factor-based shocks (market −X%, rates \+Y bp) will be applied through them.  
- The price cache must retain history back to at least **2007-01-01** for the historical-replay scenarios (2008 GFC, 2020 COVID, 2022 rate shock). Add this to `make data` as an optional `--full-history` flag, but don't use it yet.  
- The sidebar shows a disabled "Stress Testing" entry.