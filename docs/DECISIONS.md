# Decisions log

Format: date · decision · reason · alternative considered.

## 2026-12-05 (phase 2, lean API + frontend, per `AGENTS_PHASE2_LEAN.md`)

- **The risk math is copied into `backend/app/risk/`, not imported from `fund_monitor_tab.py`.** · That file runs Streamlit code on import (the `with tab5:` block), and the phase rules forbid refactoring it. · Alternative: import with a stubbed `streamlit`. Rejected as fragile. Consequence: the formulas now exist in two places, and a change to one must be mirrored in the other. A cross-check script (it runs the unmodified Streamlit file against the API cache) showed a 0.0 difference on PCTR, MCTR and factor betas, and identical KPIs and limit checks.
- **Fund identity follows the repo, not AGENTS.md.** The name is "Cornell Capital Partners" (not Northbridge), NAV is $500M, and there are 25 positions with the app's exact weights. · Repo over spec.
- **All prices use the adjusted close**, including market values and P&L. · This matches the Streamlit app, so the numbers reconcile. At the latest date the adjusted close equals the raw close, so current market values are unaffected. · Alternative: raw close for MV (AGENTS.md 4.5). The cache stores both, so this can be switched later.
- **Two return series are used.** Constant-weight `r_p` drives VaR, ES and beta, as in Streamlit. The constant-quantity NAV series drives performance, period returns, drawdown and realized vol. · The first keeps VaR and beta identical to the app. The second keeps period returns consistent with P&L contribution totals.
- **No database, alert history, as-of picker, CRUD or Docker.** · Cut by the lean phase doc. Alerts are the active rows of `/api/limits?status=active`.
- **2 years of history** (Streamlit uses 3). · Lean doc. Historical VaR still gets its full 500 days.
- **Plain `os.getenv` in `app/settings.py`** instead of pydantic-settings. · Fewer dependencies; only 4 paths are configurable.
- **`sectors_count` counts GICS sectors only** (it excludes Fixed Income and Multi-Sector). · These are the same groups the sector limits apply to.
- **There is no unrealized P&L or cost basis.** · The Streamlit fund has no entry prices (shares come from the latest price), so unrealized P&L would be zero by construction. It is omitted rather than shown as fake zeros.
- **Utilization of exactly 80% can show as "ok"** (for example NVDA single-name: 0.08/0.10 = 0.7999…). · This is floating-point behaviour inherited unchanged from Streamlit's `make_check`. It was kept so the two apps agree.
- **The illiquid-position alert does not fire.** The largest days-to-liquidate is about 0.23. · The Streamlit holdings contain no small-cap name, and the phase rules forbid changing the seed values.
- **The Makefile `types` target builds the OpenAPI document from `app.openapi()`** and passes it to `openapi-typescript`. · This is the same document `/openapi.json` serves, and it works without a running server.

### Edits to pre-existing files
- `requirements.txt`: appended `scikit-learn>=1.3.0` (one line). · `fund_monitor_tab.py` imports sklearn but the dependency was missing, so a fresh install of the Streamlit app failed.

## 2026-12-05 (Tier 1 frontend)

- **Stack is Next.js 16.5 (App Router, Cache Components on by default), React 19, Tailwind 4, shadcn/ui ("base-nova" style on Base UI, not Radix), TanStack Query 5, TanStack Table 9, Recharts 3.** · These are the current versions from `create-next-app` and `shadcn init`. · Alternative: pin older versions to match AGENTS.md wording ("Radix"). Not worth it.
- **All data is fetched client-side with `useQuery`.** Pages are static shells. · This is the simplest option with Cache Components, and the API is local. No `useSearchParams` and no time reads during render.
- **The TanStack Table 9 instance does sorting only.** The sector/side/asset-class filters narrow the rows before they reach the table. · This is less API surface on a brand-new major version.
- **Custom `Segmented` control instead of the shadcn ToggleGroup.** · The Base UI ToggleGroup is array-valued, and a radiogroup of buttons is simpler.
- **Fonts are system-ui** (the Geist `next/font/google` import was removed). · No network at build time, and it follows the dataviz guidance.
- **Chart palette:** portfolio blue `#257de0`, dashed slate SPY, and green `#008a17` / red `#ec4647` for long/short and +/−. The validator flagged green/red as a weak colour-blind pair in dark mode (ΔE 4.7). They are mandated by AGENTS.md §8.4, so every green/red use also encodes sign by position (left/right of zero), a legend, and tooltips. SPY vs portfolio is below the normal-vision floor (13.6), so SPY is also dashed.
- **Sector limit status in the exposure table comes from `/api/limits`**, not from comparing numbers in the browser. · No risk math in the frontend.
- **"Other" row and Σ PCTR on the Contributions tab are plain sums** of API rows (display aggregation only).
- **The alerts bell links to the Overview limits panel** (`/#limits`), because `/alerts` is Tier 2.
- **Playwright runs against the real local cache** (`make data` first). It starts the API and a production build of the web app.

## 2026-12-05 (Tier 2)

- **`download()` never overwrites the cache with an empty download.** Refresh also refuses a partial one (`require_all=True`), and the write is an atomic temp-file swap. · A Yahoo hiccup during `POST /api/data/refresh` must not take a working app down. `make data` still accepts a partial download, with a warning, so a first install can proceed.
- **P&L windows are 1D, 1W, MTD, 1M, 3M, YTD, 1Y and since start.** · This is the union of the AGENTS.md presets and the Streamlit windows (1M/3M/YTD/1Y). YTD P&L matches Streamlit to the dollar ($31,701,137 on the 2026-12-04 cache).
- **`/pnl/contributions` also returns each row's PCTR and the risk-without-reward flag** (Streamlit rule: PCTR > `high_pctr_flag` and P&L < 0). · The flag needs both numbers, and computing it in the browser would be risk logic in the frontend. The side-by-side chart uses this one response, so both panels share a row set and order.
- **The Contributions table joins `/risk/contributions` (MCTR/CTR) and `/pnl/contributions` by row key** on the client. · This is a display join only, with the same method and grouping on both requests.
- **EWMA single-name vol uses the same convention as the factor EWMA covariance** (zero-mean, seeded with the sample variance, λ from `factors.yaml`, 252-day window). A test checks it equals √diag of `ewma_cov`.
- **Rolling 21d/63d portfolio vol comes from the pro forma NAV series**, consistent with the Overview's realized vol.
- **Rolling vol uses categorical slots 1 and 2 (blue/orange).** Both pass the dataviz validator in light and dark mode.
- **`/alerts` shows current alerts only**, with filters for active, breaches, warnings and all checks. History needs a DB (see BACKEND_GAPS).
- **The Next.js dev indicator is hidden** (`devIndicators: false`). · It overlapped the sidebar footer.
