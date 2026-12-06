# Decisions log

Format: date · decision · reason · alternative considered.

> **Phase 3 plan notes (`AGENTS_PHASE3_PORTFOLIO_AND_STRESS.md`), 2026-12-05.** These findings from the quick audit changed the plan:
> 1. The seed portfolio is **weights only** (no shares, cost basis or entry dates). So "Reset to default" means *delete the saved working portfolio and go back to the seed weights exactly*, not re-deriving shares, which would drift as prices move.
> 2. There is no security master with durations. `data/seed/securities.csv` is added: the 25 seed names plus the factor ETFs, with durations TLT 17, IEF 7.5, LQD 8.5, HYG 3.5.
> 3. The price cache holds only 2 years. Historical replay (2008/2020/2022) therefore needs the separate `prices_history.parquet` download (B2). Until it is run, every replay position is proxied or the replay errors explicitly.
> 4. There is no database. Following the lean rules, the working portfolio is a JSON file (`data/portfolio.json`, gitignored), not SQLite.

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

## 2026-12-05 (Phase 3 · A1 editable portfolio backend)

- **Storage: one working portfolio in `data/portfolio.json`** ({schema, nav, saved_at, positions[ticker, side, shares, name, sector, asset_class]}), written atomically. If the file is missing, the seed is used. Reset deletes the file. `custom_portfolio` = the file exists. `holdings_version` = `"default"` or the first 12 hex characters of the file's sha256. · Simplest store with no database. · Alternative: SQLite (AGENTS.md); the lean phase dropped the database.
- **Shares are the source of truth once saved. Weights entered in the UI are converted at the latest cached close, unrounded** (`shares = |w| × NAV / price`). · Rounding to whole shares would make a saved 10% weight read 9.9998%. · Alternative: whole shares. Can be added later.
- **NAV stays $500M on save**, and cash = NAV − Σ signed MV (the same rule as the seed). · Per the phase doc.
- **A ticker may appear only once (long or short, not both).** · A both-sides position nets to one exposure and would confuse the per-position risk rows.
- **An empty portfolio returns 422 on save.** Analytics on an empty fund raise an explicit `DataUnavailable`, so the API returns 503 and never zeros. · No silent fallbacks.
- **Gross above the limit is a warning, not a block.** Every save also returns the snapshot's own warnings.
- **`POST /api/portfolio/preview`** (an addition): it validates and totals a draft at cached prices without saving, and powers the UI's live totals so no exposure math runs in the frontend. · Required by the "no risk math in the frontend" rule.
- **New tickers (the logged network exception):** `PUT /api/portfolio/holdings` downloads history for tickers not in the cache. It trims them to the cache window and requires prices on ≥95% of cached days, because the snapshot drops tickers with more missing data. It then appends them to `prices.parquet` atomically. Metadata comes from `yfinance.Ticker.info`; if that's unavailable, sector and asset class become "Unknown" and a warning is shown. If the download fails or coverage is too short, the save returns 422 and nothing is written. · Alternative: require `make data` first. That was rejected as too clunky for the add flow.
- **The security master = `data/seed/securities.csv` + `data/cache/securities_extra.json`** (tickers added from the UI, gitignored with the cache). Search is offline over this master, matching a ticker prefix or a name substring.
- **The save test-builds the full snapshot before writing**, so a saved portfolio can never break the dashboard.
- **Analytics cache key now includes `holdings_version`.** `clear_cache()` also runs on save and reset.

### Edits to pre-existing files (A1)
- `backend/app/settings.py`: appended path settings (scenarios, securities, store, extra master, history parquet, `HISTORY_START`).
- `backend/app/services/analytics.py`: `current_fund()` (working portfolio or seed), `required_tickers()` includes the working portfolio, an explicit error on an empty fund, a shares→weights branch when the fund has `shares`, "Unknown" added to the non-GICS groups, and the cache key gains `holdings_version`. Seed behaviour is unchanged (all earlier tests pass unmodified).
- `backend/app/data/market_data.py`: appended `fetch_ticker`, `fetch_metadata`, `append_to_cache` (no change to existing functions).
- `backend/app/schemas.py`: appended Phase 3 models. `Health` gained optional `holdings_version` and `custom_portfolio`, an additive field change.
- `backend/app/api/routes.py`: `/health` fills those two fields. `backend/app/main.py`: registers `portfolio_routes`.
- `backend/tests/conftest.py`: points the store, extra-master and history paths at the session tmp dir.

## 2026-12-05 (Phase 3 · A2 Portfolio page)

- **`/portfolio` edits a local draft and saves the full list with one `PUT`.** The live totals, per-row price/MV/weight and unit conversions come from `POST /api/portfolio/preview`, debounced 300 ms. The browser does no pricing or exposure math; it only converts the % input to a decimal. · Rule: no risk math in the frontend.
- **Untouched rows keep full precision.** A row loaded from the server keeps its exact value until its size box is edited, so saving without edits round-trips exactly. The default book loads as % NAV (the seed's exact weights); a saved custom book loads as shares (its source of truth).
- **The unit toggle (% NAV ↔ shares) converts using the preview's backend numbers for that ticker.** It is disabled for an uncached ticker, which has no price until it is saved. · Alternative: convert in the browser. Rejected because that needs prices in the UI.
- **Ticker autocomplete is a native `<datalist>` fed by `/api/securities/search`.** Free text is still allowed, and unknown tickers show "history downloaded on save". · Simplest accessible combobox with no new dependency.
- **Reset uses a Base UI `AlertDialog`** directly (no new shadcn component was generated).
- **The "Custom portfolio" badge means a saved working portfolio exists**, even if it happens to equal the seed. · Comparing content against the seed would need a tolerance on weight↔shares round-trips. Reset is the way back.
- **Saving or resetting invalidates every TanStack Query** (`invalidateQueries()` with no key), so all pages refetch.
- **Fixed a snapshot cache race:** the cache key's holdings version and the holdings it was built from were read separately. A `PUT` landing between the two reads could cache a custom book under the `default` key, which then survived a reset. Both now come from one read of `portfolio.json` (`load_working_versioned`), and a regression test covers it. Playwright surfaced it (see next item).
- **Playwright runs with `workers: 1`.** The portfolio spec edits server-side state, which would race the read-only smoke specs if files ran in parallel. Before and after the test it resets to the default.

### Edits to pre-existing files (A2)
- `frontend/components/shell/sidebar.tsx`: added the Portfolio nav entry. `frontend/components/shell/top-bar.tsx`: added the "Custom portfolio" badge.
- `frontend/lib/api/hooks.ts`: appended preview/search/save/reset hooks. `frontend/lib/api/schema.d.ts` and `openapi.json` were regenerated with `make types`.
- `frontend/playwright.config.ts`: `workers: 1`.
- `backend/app/services/analytics.py` `get_snapshot`: the race fix above. `backend/app/data/portfolio_store.py`: `load_working_versioned`.

## 2026-12-05 (Phase 3 · B1 hypothetical stress scenarios)

- **Engine in `backend/app/scenarios/engine.py` (pure).** The hook is `apply_shock(book, factor_shocks, asset_shocks, *, rates_bp, sector_shocks, proxied)`. The extra keyword arguments carry the rate shock in bp and sector shocks, which the hook signature in AGENTS.md §12 had no room for.
- **Precedence per position: asset shock > sector shock > factor path.** A shocked sector's return *replaces* that position's factor path, so a tech name gets −25%, not −25% plus its Market beta × the Market shock. · Avoids double-counting the market move already in a sector move. · Alternative: additive. That double counts.
- **Rates are given in bp, never as a factor return.** Non-bond positions get `β_Rates × (−D_IEF × Δy)`, because the Rates factor *is* IEF's return and IEF's duration is 7.5. Bond proxies (securities with a `duration`) get `−D × Δy` and their Rates beta is dropped for that term (no double count). Their other betas (Market, Credit, …) still apply. Durations come from `data/seed/securities.csv`: TLT 17, IEF 7.5, LQD 8.5, HYG 3.5 (the doc's defaults, entered as data).
- **No alpha or intercept** in shocked returns: only betas × shocks.
- **Post-stress limits are re-evaluated with the existing `make_check`** on post-stress weights `MV·(1+r) / (NAV + P&L)`. That covers gross, net, single-name (equities only) and GICS sector gross/net. The other limits (VaR, vol, PCTR, beta, liquidity, top-10) need a re-estimated covariance and are skipped.
- **Shock bounds:** factor and sector shocks within −100%…+500%, rates within ±1000 bp. Unknown factors or sectors return 422.
- **Historical presets are added in B2** together with the replay. Running a historical type before then is an explicit error.
- **Property tests use seeded NumPy loops**, not `hypothesis` (not installed; no new dependency).

### Edits to pre-existing files (B1)
- `backend/app/main.py`: registers `stress_routes`. `backend/app/schemas.py`: appended stress models.

## 2026-12-05 (Phase 3 · B2 historical replay)

- **Replay return = adjusted close at the last trading day ≤ end ÷ the first trading day ≥ start, − 1**, gaps forward-filled up to 3 days, applied to today's market values. Pure in `scenarios/replay.py`.
- **Proxy for missing history:** a position without a price at both window ends gets `β_i,SPY × SPY return`, flagged `proxied` with a note that says why ("no prices before 2015-07-06", or "not in the history cache"). β is the univariate 252-day beta from the *current* window (`metrics.beta_to`, the same estimator as the portfolio beta), not the multi-factor Market beta. · The doc asks for beta to SPY; a beta from the crisis itself can't exist for a position with no history then. If SPY has no data, the result is an explicit 503. If a position has no history and no beta, it's an error, never zero.
- **Full history is a separate cache:** `make data-history` = `python -m app.data.cli --full-history`, which downloads `required_tickers()` from 2007-01-01 into `data/cache/prices_history.parquet` (gitignored). It's memoised in memory by mtime. A missing file gives a 503 that tells the user to run `make data-history`. · `make data -- --full-history` isn't valid make syntax, so it's a separate target.
- **Tickers added from the Portfolio page aren't in the history cache until `make data-history` is re-run.** Until then they're proxied, with a note saying so.
- **Sanity check on real data (as of 2026-12-04):** SPY −40.7% (2008-09-02 → 11-20) and −33.7% (2020-02-19 → 03-23), both inside the expected ranges. 2022: −24.5%. Seed book: −18.0%, −10.2% and −3.5% of NAV respectively. Proxied positions: only PYPL in 2008 (listed 2015). Note that Yahoo's `LIN` history before the 2018 Linde merger is Praxair's series. It's used as is, not proxied.

### Edits to pre-existing files (B2)
- `backend/app/data/market_data.py` `download()`: new optional `start` argument (uses `start=` instead of `period=`). Existing callers are unchanged.
- `backend/app/data/cli.py`: argparse with `--full-history`. With no flag the behaviour is unchanged.
- `Makefile`: `data-history` target. `backend/tests/conftest.py` `make_prices`: optional `start` date.

## 2026-12-05 (Phase 3 · B3 /stress page)

- **A stress run is a TanStack *query* keyed by the request body**, not a mutation. Saving or resetting the portfolio calls `invalidateQueries()`, which refetches the shown result, so stress results follow portfolio edits without a re-click.
- **Layout:** preset cards (Historical / Hypothetical, from `GET /api/stress/scenarios`, nothing hard-coded), then the custom builder, then the results. Historical cards say "run `make data-history`" when the history cache is missing, and running one shows the API's 503 message.
- **Custom builder inputs are %** (factor and sector shocks) **and bp** (rates). The browser only divides by 100; the API validates. The UI copy states the sector rule: other sectors move only through the factor shocks set, and with none they are unchanged.
- **Results:** headline cards (P&L, % NAV, post-stress NAV, long/short P&L), P&L by sector and top 5 detractors/contributors as diverging horizontal bars (red left, green right, so sign is carried by position too), post-stress limits (non-ok rows; the rest counted), a sortable positions table with a "proxied" badge and a tooltip carrying the API's note, and the warnings shown above the results.
- **Compare view and Feature C (natural-language scenarios) were not built**, as instructed.

### Edits to pre-existing files (B3)
- `frontend/components/shell/sidebar.tsx`: the Stress Testing entry is now a live link (the disabled "Coming soon" item was removed). `frontend/lib/api/hooks.ts`: appended stress hooks. Generated API types regenerated.

## 2026-12-05 (Phase 4 · natural-language scenarios, per `AGENTS_PHASE4_LLM_SCENARIOS_OPENSOURCE.md`)

- **Runtime: Ollama's OpenAI-compatible API** (`LLM_BASE_URL=http://localhost:11434/v1`, `LLM_MODEL=llama3.2:3b`, optional `LLM_API_KEY`, sent as a bearer token only if set). Plain `httpx` against `POST {base}/chat/completions`, with no LLM SDK or framework. Any other OpenAI-compatible host works by changing env vars.
- **One schema-constrained call:** `response_format: json_schema` with `CustomScenarioIn.model_json_schema()` (the same model `/api/stress/run` accepts), `temperature 0`, `max_tokens 600`, and a 60 s timeout. If the server answers 400/422 (json_schema unsupported), it falls back **once** to `json_object` with the schema pasted into the system prompt. If the content isn't a JSON object, it retries **once**; after that it returns 502.
- **Prompt:** a short system prompt plus 4 few-shot pairs built from the real config. Factor names and their ETF definitions come from `config/factors.yaml` via `stress.shockable_factors()` (the builder's source). Sectors come from `stress.known_sectors()` at call time. An example is included only if its names exist.
- **Everything the model returns is validated in code:**
  - Names are matched case-insensitively against the allowed lists. Unknown names and non-numeric values are dropped, each with a warning.
  - Factor and sector shocks are clamped to ±100% and rates to ±500 bp, with a warning (tighter than `/stress/run`'s ±500% / ±1000 bp).
  - If a value is above 100% but its number appears as a percent in the user's text ("40%" and the model wrote 40), it is divided by 100, with a warning. · This small extra guard fixes the commonest small-model unit slip instead of clamping it to an absurd ±100%.
- **Interpretation is built in code** from the validated scenario ("Understood as: Oil +40%, Information Technology sector −15%. …"), never written by the model.
- **Sign check** (direction words like drop/fall/crash/selloff/plunge/down and rise/spike/surge/up/jump/rally):
  - With exactly one shock and one-directional wording, a contradicting sign is flipped, with a warning.
  - With several shocks and any direction words, nothing is changed and the user is told to double-check signs.
- **Assumed magnitudes:** if the text has no numbers, the warning says every magnitude was assumed. If it has fewer numbers than shocks, the warning says some were assumed.
- **Guards:** 500-character cap (empty or longer gives 422) and an in-memory limit of 20 requests per rolling minute (429).
- **Errors:**
  - Connection refused → 503 "LLM server not reachable…".
  - 404 → 503 naming `ollama pull <model>`.
  - 401/403 → 503 "check LLM_API_KEY".
  - Timeout → 504.
  - Bad output after one retry → 502.
- **`GET /api/stress/parse/status`** probes `GET {base}/models` (2 s timeout, cached 30 s). It adds `reachable` and `detail` to the doc's `{enabled, model}`: `enabled` is true only when the server is reachable **and** lists the model, so the UI can say "run `ollama pull …`" instead of failing on Generate. Hosts that return an empty model list are treated as enabled.
- **The parse endpoint never runs a scenario and returns no P&L.** Tests assert that `stress.run` is never called. The LLM code lives in `services/llm_scenarios.py` and `api/llm_routes.py`; `scenarios/` stays network-free.
- **Tests mock the server with `httpx.MockTransport`** through a module-level `_transport` hook. No network, no model.

### Edits to pre-existing files (Phase 4 backend)
- `backend/app/settings.py`: appended the `LLM_*` settings. `backend/app/schemas.py`: appended the parse models. `backend/app/main.py`: registers `llm_routes`.
- `backend/pyproject.toml` / `uv.lock`: `httpx` declared directly (it was already installed through `fastapi[standard]`).
- New `config/settings.example.env` (the repo had none).

### Phase 4 frontend
- **"Describe a scenario" card above the custom builder.** It has a textarea with a 500-character counter, three example chips and a Generate button. The button reads "Loading model…" after 3 s, and ⌘/Ctrl+Enter also generates. Results show the code-built interpretation (blue) and warnings (amber). The card hides its input and shows the setup message whenever `/parse/status` says it's not enabled. 502/503/504 errors show inline, and the manual builder always stays usable.
- **The draft fills the builder by remounting it** (`key` bump plus an `initial` prop that converts decimals to the builder's % strings). The builder's fields stay editable. **Nothing auto-runs:** Run is the same separate button as before, and the e2e test asserts that no `/stress/run` request is sent until it is clicked.
- **Playwright mocks both parse endpoints in the browser** (`page.route`), so CI needs no Ollama.

### Edits to pre-existing files (Phase 4 frontend)
- `frontend/components/stress/custom-builder.tsx`: optional `initial` prop. I also fixed the sector-shock input stretching full width (conflicting `w-full`/`w-28` classes).
- `frontend/components/stress/stress-view.tsx`: renders `DescribeScenario` and keys the builder to the latest draft. `frontend/lib/api/hooks.ts`: appended `useParseStatus`, `useParseScenario`. Generated API types regenerated.

### Phase 4 live test (2026-12-05)
- **Model used:** `gemma3:latest` (4B), via `LLM_MODEL`. Ollama was running here, but the default `llama3.2:3b` wasn't pulled, and I didn't download 2 GB unasked. Response time was about 1 s per prompt, and 5 s for the first call while the model loaded.
- **Correct:**
  - "Oil spikes 40% and tech sells off 15%", "Rates rise 150 bp", "Market crashes 20%".
  - An injection attempt and a non-scenario question, both empty with a warning.
  - "Tech plunges and the market slides 8%" (tech −10% assumed and flagged).
- **Wrong, but the warnings fired:**
  - "Rates fall 1% and oil jumps 25%" came back as Rates **+150 bp**: wrong sign and size.
  - "A credit crunch … high yield gets crushed" used Market (and once Financials) instead of the Credit factor, with assumed −20% sizes.
- **Added a fifth few-shot example** ("stocks fall 10% and rates drop 50 bp" → Market −10%, rates −50 bp, beyond the doc's 3–4). Before it, "rates drop 75bp" in a two-shock sentence came back as +75 bp; after it, −75 bp. · This targets the observed failure. The multi-shock sign rule is unchanged (warn only), as the doc specifies.
- `README.md` was empty (its content was deleted in an earlier commit). It now holds only the local-LLM setup section the phase doc asks for.
