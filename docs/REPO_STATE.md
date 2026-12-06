# Repo State Audit (Phase 0, frontend phase)

Audited: 2026-12-05, branch `main` at `b2726a97`. Remote branches checked: `origin/main` (same commit), `origin/add-readme` (adds README only).
Method: read-only inspection of every tracked file outside `venv/`, plus a byte-compile of the Python sources. No code was changed.

**Bottom line: the repo is a single Streamlit app. It has no FastAPI backend, no HTTP API, no `frontend/`, no database, no price cache, no tests, no Makefile, and no CI.** `AGENTS_FRONTEND_PHASE.md` assumes a "mostly complete" backend API to wire a frontend to. That API does not exist, so the frontend phase is blocked as specified (see Section D).

---

## A. Layout and tooling

### Actual tree (tracked files, excluding `venv/`)

```
.
├── .devcontainer/devcontainer.json   # Codespaces: Python 3.11 image, runs `streamlit run app.py` on port 8501
├── .gitignore                        # ignores venv/, .venv/, .env*, __pycache__, .vscode/, .DS_Store, pytest/coverage
├── .streamlit/config.toml            # theme (red primary #9b1c1c, light)
├── config.toml                       # a second Streamlit config (server headless, enableCORS=false, monospace theme); not in .streamlit/, so Streamlit does not read it from here
├── Notes.docx
├── README.md                         # 1 byte (emptied in e881b549); origin/add-readme has a README
├── app.py                            # 2,472 lines: Streamlit "QuantFrame v2" portfolio optimizer + exec() of fund_monitor_tab.py
├── fund_monitor_tab.py               # 426 lines: "Portfolio Risk Room", the long/short fund risk monitor
├── logo.svg
├── requirements.txt                  # yfinance, pandas, numpy, scipy, plotly, streamlit
└── venv/                             # 19,476 files COMMITTED to git despite .gitignore (see notes)
```

Untracked: `AGENTS.md`, `AGENTS_FRONTEND_PHASE.md`, `.venv/` (empty: only pip), `.vscode/`.

### Versus `AGENTS.md` Section 3

None of the layout in `AGENTS.md` Section 3 exists. Missing: `Makefile`, `docker-compose.yml`, `config/` (`limits.yaml`, `factors.yaml`), `data/seed/*.csv`, `data/cache/`, `backend/` (app, api, risk, services, models, schemas, scenarios, tests), `frontend/`, `docs/` (before this file).

### Tooling actually in use

| Concern | `AGENTS.md` says | Repo has |
| :-- | :-- | :-- |
| Env manager | uv + `pyproject.toml` | `requirements.txt` + pip venv |
| Python | 3.12+ | 3.11 (devcontainer image and committed venv) |
| API framework | FastAPI | **none** (Streamlit UI only) |
| DB | SQLite via SQLModel | **none** (holdings are a hard-coded list in `fund_monitor_tab.py`) |
| Price cache | Parquet | **none** (`yfinance` called live, cached 1h in memory by `@st.cache_data`) |
| Config | `limits.yaml` + pydantic-settings | Python constants (`LIMITS`, `FACTOR_NAMES`, `SCENARIOS`) in `fund_monitor_tab.py` |
| Charts | Recharts (frontend) | Plotly (server-rendered by Streamlit) |
| Lint / types / tests | ruff, pyright, pytest, hypothesis | **none configured** |
| Frontend | Next.js | **none** (no `frontend/`, no `package.json`) |
| Makefile / CI / Compose | yes | **none** |

Dependencies imported by the code: `streamlit`, `numpy`, `pandas`, `yfinance`, `scipy` (`optimize.minimize`, `stats.norm`), `plotly`, and **`sklearn` (`LedoitWolf`) in `fund_monitor_tab.py`, which is missing from `requirements.txt`**. The file's header comment says to add it, and that was never done.

### How the app is wired

- `app.py` runs the QuantFrame optimizer: efficient frontier, Discovery mode that pulls the S&P 500 list from GitHub, and four analysis tabs. At line 1791 it hides tabs 1 to 4 and the sidebar with CSS (`.st-key-hidden_tabs {display:none}`). **Tabs 1 to 4 still execute on every rerun, including their yfinance downloads**; their output is only hidden.
- The last line of `app.py` runs `exec(open("fund_monitor_tab.py").read())`. That file renders the visible page into `tab5`.
- So the visible product is the **Fund Risk Monitor** ("Portfolio Risk Room", fund name "Cornell Capital Partners · Global Equity Long/Short (fictional)", NAV $500M). It is not "Northbridge" as in `AGENTS.md`.

### What the Fund Risk Monitor computes (`fund_monitor_tab.py`)

25 hard-coded positions by signed weight (18 long, 7 short including a −25% SPY hedge). It computes:

- Pure helpers (lines 104–161): `risk_contributions` (σ, MCTR, CTR, PCTR), `hist_var`, `hist_es`, `factor_returns` (9 ETF-proxy factors per the `AGENTS.md` table), `fit_factor_model` (OLS via `lstsq`), `ewma_cov` (λ=0.94), `factor_decomposition`, `apply_shock`, `make_check`.
- Inside `render_fund_monitor()`: holdings derived from weights (`qty = w·NAV / latest price`, so `cost_basis` and `entry_date` do not exist), constant cash, days-to-liquidate at 20% ADV20, Ledoit-Wolf and factor-model covariance (selectable), 1-day VaR 95/99 (historical, 500d) and parametric 99, ES 97.5, beta to SPY (252d), sector long/short/gross/net, top-10 share, about 12 limit types with ok/warning/breach, P&L vs risk contribution for 1M/3M/YTD/1Y windows, factor exposures and variance split, ex-ante tracking error vs SPY, **stress tests** (7 preset scenarios plus a custom one), and an on-page invariant panel.
- It does **not** compute or show: the HHI / effective-N on screen (not found), period returns (1D/1W/MTD/QTD), Sharpe/Sortino for the fund, the drawdown series, rolling vol, industry grouping, persisted alerts or alert history, or an as-of date (always "latest").
- Prices use `auto_adjust=True` close for both returns and market values. `AGENTS.md` wants raw close for market values.
- Most of this logic is inline in one 250-line Streamlit function, not separable pure functions.

---

## B. Backend reality

### Endpoints

**There are no HTTP endpoints.** No FastAPI, Flask, or other framework is imported anywhere. There is no `/openapi.json`. Streamlit serves its own websocket UI on port 8501, which a separate frontend cannot consume.

Every row of the `AGENTS.md` Section 7 table is **missing**:

| `AGENTS.md` endpoint | Status |
| :-- | :-- |
| `GET /health` | missing |
| `GET /portfolio/summary` | missing (most values exist as locals inside `render_fund_monitor`) |
| `GET /portfolio/holdings`, CRUD | missing (no holdings store; CRUD impossible without a DB) |
| `GET /portfolio/performance` | missing (no NAV/drawdown/rolling-vol series computed) |
| `GET /exposures` | missing (sector aggregation exists inline) |
| `GET /exposures/concentration` | missing (top-10 share and days-to-liquidate exist inline) |
| `GET /risk/volatility` | missing |
| `GET /risk/contributions` | missing (math exists: `risk_contributions`) |
| `GET /risk/factors` | missing (math exists: `factor_decomposition`; tracking error computed inline) |
| `GET /pnl/contributions` | missing (computed inline for 4 fixed windows) |
| `GET /alerts` | missing (no persistence; checks are recomputed per render) |
| `GET /limits` | missing (computed inline) |
| `POST /data/refresh` | missing |

As-of date: not supported. Warnings: shown via `st.warning` / `st.error`, not returned as data. CORS: not applicable. `config.toml` sets `enableCORS=false` for Streamlit only.

### Data state

- No DB, no seed CSVs, no YAML config, no price cache. Everything comes from live Yahoo Finance at render time.
- **The app cannot start offline.** It needs network access for yfinance and, in Discovery mode, for `raw.githubusercontent.com`.

### Seeded alerts (by inspection of the hard-coded weights; not run, because the runtime needs live network data)

| Deliberate alert (`AGENTS.md` 4.4) | Fires? |
| :-- | :-- |
| Single name > 10% | **Yes.** AAPL is set at +12% and the single-name check covers equities. |
| IT sector gross ≥ 30% | **Yes.** AAPL 12 + MSFT 9 + NVDA 8 + INTC 6 = 35% gross. |
| Illiquid position (> 5 days at 20% ADV) | **Probably not.** There is no small-cap name. All holdings are mega-caps or liquid ETFs, so days-to-liquidate should stay well under 5. |

---

## C. Health baseline

| Check | Result |
| :-- | :-- |
| Lint (ruff/eslint) | not configured, nothing to run |
| Type check | not configured |
| Tests | **0 tests exist**, so there is no pytest/vitest suite to pass |
| `python3 -m py_compile app.py fund_monitor_tab.py` | passes |
| App start | not runnable as-is in this checkout. The committed `venv/` points at another machine (`/Users/desai/Applications/anaconda3/bin/python3.11`), and `.venv/` is empty. A fresh `pip install -r requirements.txt` would also be missing `scikit-learn`, and `fund_monitor_tab.py` would fail on import. |

Pre-existing issues (recorded only; left alone per the prime directive):

1. `scikit-learn` is missing from `requirements.txt`.
2. `venv/` (19,476 files) is committed to git even though `.gitignore` lists it.
3. Hidden tabs 1 to 4 still run, including their network calls, on every rerun.
4. Market values use adjusted close rather than raw close.
5. `README.md` is empty on `main`.

---

## D. Gaps: frontend need → backend status → planned handling

| Frontend need (`AGENTS.md` §8) | Backend status | Handling under `AGENTS_FRONTEND_PHASE.md` |
| :-- | :-- | :-- |
| Any data at all over HTTP | **missing: no API server exists** | **Blocked.** §4 only permits adding a "missing read-only endpoint" to an existing API when the math already exists. Standing up a whole FastAPI service, data layer, and holdings store goes beyond "additive endpoint" and amounts to building the backend, which §1 and §4 put out of scope. |
| `/openapi.json` for `openapi-typescript` | missing | Blocked (same reason) |
| KPI row, limits, sector exposure, contributions, factors | math exists inline in a Streamlit render function | Would need extracting into callable functions, which is a refactor of existing code (forbidden by §0.4) unless the team approves |
| Performance/drawdown series, period returns, HHI | not computed | Would need new metrics (forbidden: "don't invent metrics") |
| Alerts history, holdings CRUD, as-of date | no persistence, no as-of support | Would need a DB/schema (forbidden by §4) |

### Why this stops here

`AGENTS_FRONTEND_PHASE.md` §2 says to stop and report if "the backend cannot start at all." Here the backend does not exist as an API, so there is nothing for a frontend to wire to. A frontend built now would be all "Not available from API" states. The team needs to choose a direction (see the final report in the conversation and the options below):

1. **Build the API layer first.** This would be a new FastAPI service that reuses the pure helpers in `fund_monitor_tab.py` lines 104–170. It is effectively `AGENTS.md` milestones M1–M3, and it needs an explicit decision to override `AGENTS_FRONTEND_PHASE.md` §0/§4.
2. **Stay on Streamlit.** Improve the existing app's UI instead of adding Next.js.
3. **Build the Next.js shell only,** with every panel in a "Not available from API" state, as a placeholder until an API exists. This has low value.

---

## Update (2026-12-05, after Phase 2 Tier 1)

The team chose Option 1. The repo now also contains `backend/` (FastAPI, uv), `frontend/` (Next.js, pnpm), `Makefile`, `config/`, `data/seed/`, and `docs/{METHODOLOGY,DECISIONS,BACKEND_GAPS}.md`. The Streamlit app is unchanged apart from one appended `requirements.txt` line (`scikit-learn`). The audit above describes the repo as it was before that work.
