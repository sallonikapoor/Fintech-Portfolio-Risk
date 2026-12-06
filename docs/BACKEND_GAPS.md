# Backend gaps

Places where the UI needs something the API does not yet provide. For each: what is needed, what the UI does now, and a suggested follow-up. Tier 2 refers to `AGENTS_PHASE2_LEAN.md` §4–5.

| Need | UI today | Follow-up |
| :-- | :-- | :-- |
| `GET /api/pnl/contributions` (P&L vs risk side by side) | The Contributions tab shows an explicit "Not available from API" panel next to the PCTR chart. | Tier 2. The math already exists and is tested (`risk/contributions.pnl_contributions`, and `snapshot.px` / `snapshot.qty`). Add the endpoint with 1M/3M/YTD/1Y windows, as in the Streamlit app. |
| `GET /api/exposures/concentration` (HHI, effective N, top 5/10, liquidity table) | No Concentration tab yet. The top-10 share appears only as a limit gauge. | Tier 2. `risk/exposure.concentration` and days-to-liquidate are already in the snapshot. |
| `GET /api/risk/volatility` (per-holding 21/63/252d and EWMA vol, portfolio rolling vol) | No Volatility tab. Holdings show 63d vol only. | Tier 2. The rolling 63d series is already in `/portfolio/performance`. |
| `POST /api/data/refresh` | No refresh button. The top bar shows the last refresh time. | Tier 2. Call `market_data.download` and then `analytics.clear_cache()`. |
| Alerts page / alert history | The bell and banner use `/api/limits?status=active`. There is no `/alerts` page and no history. | Tier 2 adds a current-alerts page. History needs persistence, which the lean phase cut. |
| Unrealized P&L / cost basis | Column omitted. | The seed has no entry prices (shares derive from the latest price), so unrealized P&L would always be zero. Add `cost_basis` and `entry_date` to the seed if the team wants it. |
| KPI deltas vs prior day | Not shown. The 1D return appears as a sub-line on the YTD card. | Would need a prior-day snapshot. Low priority. |
| Illiquid-position alert (AGENTS.md 4.4) | Does not fire (max days to liquidate ≈ 0.23). | Changing the seed is a team decision. The Streamlit holdings have no small-cap name. |
| As-of date picker | Not built (cut by the lean phase). The top bar shows the cache's latest date. | Needs `as_of` support in `build_snapshot` (slice prices up to that date). |
