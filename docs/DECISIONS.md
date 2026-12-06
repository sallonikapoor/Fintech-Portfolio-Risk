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
