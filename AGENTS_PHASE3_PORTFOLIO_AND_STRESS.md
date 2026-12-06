# AGENTS_PHASE3_PORTFOLIO_AND_STRESS.md — Editable Portfolio + Stress Testing

Read `docs/REPO_STATE.md`, `docs/DECISIONS.md`, and `AGENTS_PHASE2_LEAN.md` first. This file adds two features on top of the working backend and frontend (Tiers 1 and 2 are done). It **overrides earlier prompts where they conflict**, specifically the earlier cuts on holdings CRUD and stress testing, which are now **in scope**. All other standing rules still apply:

- **Preserve what exists.** Extend, don't rebuild. Don't refactor working code, rename things, or change existing endpoint shapes. Additive changes only. If you must edit an existing file, make the smallest edit and log it in `docs/DECISIONS.md`.
- **Search before you create.** Check what already exists first (endpoints, components, hooks, Make targets).
- **Don't touch the Streamlit app or `venv/`.**
- **No risk math in the frontend.** No silent fallbacks: missing data gets an explicit warning in the API and UI, never zeros or invented prices.
- Keep the existing palette, formatting helpers, and component style. Conventional Commits. Run `make test` and the frontend lint/typecheck before every commit. Keep the repo runnable at every commit.
- Speed matters. Pick the simpler option, log it in one line, and keep going. Don't re-audit beyond a quick look (about 10 minutes) at the current state of the backend and frontend, and note anything that changes your plan at the top of `docs/DECISIONS.md`.

---

## Feature A: Choose and edit the portfolio

### Goal
The user can build their own portfolio in the UI: add and remove positions, choose long or short, set the size, and see every page (Overview, Exposure, alerts, and later Stress) recompute for the new holdings. Today the holdings are fixed.

### Decisions already made (don't ask)
- **One active portfolio**, editable, with a **Reset to default** button that restores the original seeded holdings (keep a pristine copy of the seed; never overwrite it).
- **Persistence:** a simple file store, not a database. Put the working portfolio in `data/portfolio.json` (gitignored), initialized from the seed on first run. Keep the NAV constant at the value the app already uses.
- **Sizing:** the user enters either **target weight (% of NAV)** or **shares** per position (a toggle). Store shares as the source of truth, using the latest cached close to convert from weight. Side is `long` or `short`; shares are always positive.
- **Optional, only if Tier A1 goes smoothly:** save and load named portfolios.

### Backend
- Add endpoints (match the existing router style and response conventions):
  - `PUT /api/portfolio/holdings` accepting the full list of positions (the simplest and most robust approach for the UI's "edit table, then Save"). Also add `POST /api/portfolio/reset`.
  - Also add `POST/PUT/DELETE /api/portfolio/holdings[/{ticker}]` if the existing code already scaffolds them. Otherwise skip them.
- Validate: ticker format, positive size, no duplicate ticker per side, gross exposure sanity (warn, don't block, if gross > limit). Return clear 422 errors.
- **New tickers:** if a ticker isn't in the price cache, the add flow **may download that ticker's history on demand** (a deliberate, logged exception to "no network in request handlers," limited to this one action). Append to the parquet cache. Look up name and sector via yfinance. If metadata is unavailable, set sector to `Unknown` and return a visible warning. If prices can't be fetched, reject the add with a clear error. Don't fabricate anything.
- After any change, **invalidate the in-memory analytics snapshot** so all endpoints reflect the new portfolio. Add a `holdings_version` that changes on edit.
- Add `GET /api/securities/search?q=` that searches the securities already known to the cache/seed (cheap and offline). Free-text tickers not found there are validated on add (above).
- Tests: validation, snapshot invalidation after an edit, reset restores the seed, the weight→shares conversion, and the empty portfolio and single-position edge cases (analytics must not crash; return explicit warnings).

### Frontend
- A **Portfolio** page (`/portfolio`, add it to the sidebar) with an editable table: ticker (with search/autocomplete from `/securities/search`, free text allowed), side toggle, size input with a %NAV/shares toggle, remove button, **Add position** row. Show live totals while editing (gross, net, number of positions) using what the backend returns, not computed math beyond simple display sums.
- **Save** sends the full list. Show success, errors, and warnings. **Reset to default** button with a confirm dialog.
- After save, invalidate all TanStack Query caches so every page refreshes. Show a small "Custom portfolio" badge in the top bar when the holdings differ from the default.
- Loading, empty, and error states, like the other pages.

**Acceptance:** adding a new name (including one not in the original portfolio), changing a size, and removing a position all flow through to the Overview KPIs, exposures, contributions, and alerts without restarting anything. Reset restores the original numbers exactly.

---

## Feature B: Stress testing

### Goal
Show what the current portfolio would lose or gain under market shocks: preset historical crises, hypothetical shocks, and user-defined custom shocks. Enable the sidebar's "Stress Testing" entry (currently disabled) and build `/stress`.

### Methodology (document each in `docs/METHODOLOGY.md`, one or two lines each)
All scenario math is **pure and typed** under `backend/app/scenarios/`, following the hook from `AGENTS.md` Section 12: `apply_shock(holdings, factor_shocks, asset_shocks) -> ScenarioResult`. Reuse the existing factor betas and `risk/` functions. Don't reimplement the regression, covariance, or contribution math.

Three scenario types:

1. **Factor shock (hypothetical).** The user or preset gives shocks to factors (for example Market −20%, Rates +100 bp, Credit spread widening, Oil −30%). Position P&L = `signed_qty × price × Σ_k β_ik · shock_k`. **Rates shocks apply to bond-proxy ETFs through duration:** `ΔP/P ≈ −duration × Δy`. Use the `duration` field if the securities data has one; otherwise use a clearly-labelled default per bond ETF (TLT ≈ 17, IEF ≈ 7.5, LQD ≈ 8.5, HYG ≈ 3.5) and log it. The factor and duration paths must not double-count rates for bond ETFs: for bond proxies, apply the duration path for rates and exclude the rates factor from their betas for that scenario. Log how you handled this.
2. **Sector shock (hypothetical).** Percent shocks per sector (for example Technology −25%, Financials −15%). Apply the sector shock to each position in that sector. Positions in unshocked sectors get a second-order effect through the Market factor only if the user also sets a market shock. Otherwise, zero. Make this behavior visible in the UI copy.
3. **Historical replay.** Apply the **actual cumulative returns of each position (or its proxy) over a historical window**:
   - 2008 GFC: 2008-09-02 to 2008-11-20
   - COVID crash: 2020-02-19 to 2020-03-23
   - 2022 rate shock: 2022-01-03 to 2022-10-12
   - Dot-com is optional. Skip it.
   - **Data caveat is critical:** many current holdings and ETFs didn't exist or have no history for the 2008 window. For each position without history in the window, **fall back to a beta-based proxy** (position beta to SPY × SPY's return over the window) and **flag that position as `proxied` in the result and the UI**. Never use zero silently. If SPY itself has no data for the window, the scenario returns an explicit error. Add an optional `make data -- --full-history` flag (or the repo's equivalent) that downloads history back to 2007-01-01 for the current holdings plus the benchmark and factor proxies, stored in a **separate** parquet (for example `data/cache/prices_history.parquet`), so the normal cache stays small and fast.

### Result shape (keep simple)
For each scenario run, return: scenario name and type, total P&L ($ and % of NAV), post-stress NAV, P&L per position (with a `proxied` flag and a short note where applicable), roll-ups by sector and asset class, the top 5 contributors and detractors, **long vs short split**, and a `warnings` list. Also return **post-stress limit status** using the existing limits evaluation if that's a simple re-use (post-stress gross, net, and single-name weights). Skip it if it requires restructuring.

### Endpoints
- `GET /api/stress/scenarios`: the preset list (id, name, type, description, parameters) so the UI renders cards without hard-coding.
- `POST /api/stress/run`: body is either a preset id, or a custom scenario (factor shocks and/or sector shocks, plus an optional name). Returns the result shape above. No network. Historical replay reads the history parquet and errors with a clear message if it's missing (and tells the user to run the data command).
- Presets (define in `config/scenarios.yaml`, editable without code changes): the three historical replays above, plus hypothetical presets such as **Equity crash (Market −20%)**, **Rates +100 bp**, **Rates −100 bp**, **Credit blowout (HYG−IEF −5%, Market −10%)**, **Tech selloff (Technology −25%)**, **Energy shock (Oil −30%)**, **Stagflation (Market −10%, Rates +150 bp, Oil +25%)**.

### Tests (keep tight but real)
- Zero shock ⇒ zero P&L.
- Sum of position P&L = total P&L; roll-ups sum to the total.
- Linearity: doubling a factor shock doubles the factor-shock P&L.
- A pure long book loses in a market-down shock. A pure short book gains.
- Rates +100 bp on a bond-only fixture loses ≈ `duration × 1%` of MV.
- Historical replay: the P&L matches a hand-computed value on a small fixture; a missing-history position is flagged `proxied`, not zero.
- One TestClient test each for `/stress/scenarios` and `/stress/run` (preset and custom).

### Frontend (`/stress`)
- Enable the sidebar entry.
- **Scenario picker:** preset cards grouped as Historical and Hypothetical, each with a short description. Selecting a card runs it and shows the results.
- **Custom scenario builder:** sliders or number inputs for the factor shocks (Market, Size, Value, Momentum, Quality, Low Vol, Rates in bp, Credit, Oil) and a sector-shock table, plus a "Run" button and a "Name this scenario" field. Reset button.
- **Results:** headline cards (total P&L $, % NAV, post-stress NAV, long vs short P&L); a bar chart of P&L by sector; a bar chart of the top contributors and detractors by position; a sortable positions table with the P&L, % of NAV, and a `proxied` badge with tooltip; post-stress limit status if returned; the warnings list shown prominently.
- **Compare view (nice to have):** run several presets and show total P&L side by side in one bar chart.
- Label clearly: "Stress results are estimates from factor betas and historical replay on ETF-proxy factors", and "proxied" wherever a fallback was used. Follow the existing chart rules (title, axis units, tooltips, loading/empty/error states).
- Playwright smoke test: `/stress` loads with no console errors and running one preset shows results. Also one for `/portfolio`.

**Acceptance:** every preset runs against the current (possibly edited) portfolio; results reconcile (sums and roll-ups); proxied positions are visibly flagged; and editing the portfolio changes the stress results.

---

## Optional Feature C: Natural-language custom scenarios (only if asked in the session prompt)

Skip this unless the session's prompt says to build it. If it does: add `POST /api/stress/parse` that takes free text (for example "oil spikes 40% and tech drops 15%") and uses the Anthropic API (key from env `ANTHROPIC_API_KEY`, never committed) to return a **structured custom scenario** (factor shocks and sector shocks only). It must not compute P&L itself. The returned scenario is shown in the custom builder for the user to review and edit before running. If no key is set, the endpoint returns a clear 503 and the UI hides the box. Validate the model's output against the scenario schema and reject anything unrecognized.

---

## Order of work (commit after each; stop where noted)

1. **A1:** Backend portfolio edit/reset/search + tests. Commit.
2. **A2:** `/portfolio` page + top-bar badge + cache invalidation. Commit. Quick manual check: add a new ticker and confirm all pages update.
3. **B1:** `scenarios/` module, `config/scenarios.yaml`, hypothetical scenarios (factor and sector), endpoints, tests. Commit.
4. **B2:** Historical replay + full-history data command + proxy fallback + tests. Commit. Run the history download once and sanity-check the three crisis P&Ls against rough expectations (the 2008 and COVID market drawdowns should be about −40% to −50% and −30% to −34% for SPY).
5. **B3:** `/stress` page (presets, custom builder, results, warnings). Commit.
6. **Stop and report.** Do not start Feature C or the compare view unless the session prompt says so.

## Final report (short)
What works; exact run commands, including the history-download command; files outside `backend/` and `frontend/` that you changed; known gaps (especially which positions get `proxied` in each historical scenario); anything you chose differently than this file said and why.
