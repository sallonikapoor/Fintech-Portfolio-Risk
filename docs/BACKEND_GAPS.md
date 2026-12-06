# Backend gaps

Places where the UI needs something the API does not provide. For each: what is needed, what the UI does now, and a suggested follow-up.

Tier 2 (2026-12-05) closed the P&L, concentration, volatility, refresh and current-alerts gaps. These remain:

| Need | UI today | Follow-up |
| :-- | :-- | :-- |
| Alert history (`first_seen` / `last_seen`, resolved alerts) | `/alerts` shows current warnings and breaches, recomputed from the latest snapshot. | Needs persistence (SQLite), which the lean phase cut. |
| As-of date picker | Not built. The top bar shows the cache's latest date. | Needs `as_of` support in `build_snapshot` (slice prices up to that date) plus a picker threaded through query keys. |
| Unrealized P&L / cost basis | Column omitted. | The seed has no entry prices (shares derive from the latest price), so unrealized P&L would always be zero. Add `cost_basis` and `entry_date` to the seed if wanted. |
| KPI deltas vs prior day | Not shown. The 1D return appears as a sub-line on the YTD card. | Would need a prior-day snapshot. Low priority. |
| Illiquid-position alert (AGENTS.md 4.4) | Does not fire (max days to liquidate ≈ 0.23; the liquidity table shows all positions as ok). | Changing the seed is a team decision. The Streamlit holdings have no small-cap name. |
| Holdings CRUD, holdings drawer, Docker | Not built. | Cut by `AGENTS_PHASE2_LEAN.md` §3. |
| Refresh concurrency | `POST /api/data/refresh` runs synchronously (about 1–2 s locally). Two simultaneous refreshes would both download. | Fine for a single user. Add a lock if the app is ever shared. |
