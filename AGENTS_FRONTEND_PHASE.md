# AGENTS_FRONTEND_PHASE.md — Build the Frontend on Top of the Existing Repo

This is the build prompt for the **next phase** of the Portfolio Risk Platform (Northbridge Capital Partners, simulated long/short hedge fund). Read all of it before touching anything.

`AGENTS.md` is the original build prompt. Part of it has already been implemented by a teammate, and the repo has moved on from it in places. **This file supersedes `AGENTS.md` wherever the two disagree.** Where this file is silent, the existing repo is the authority, and `AGENTS.md` is only a reference for intent.

---

## 0. The prime directive: preserve what exists

**The repo as it stands is the source of truth. Extend it. Do not rebuild it.**

Everything below follows from that rule.

1. **Do not rewrite, regenerate, re-scaffold, rename, move, or reformat existing files.** This applies to the backend, config, data, tests, Makefile, CI, and docs.
2. **Do not "fix" divergences from `AGENTS.md`.** If the repo uses a different folder layout, library, endpoint path, response shape, field name, table schema, config format, or command than `AGENTS.md` describes, the repo is right and `AGENTS.md` is out of date. Adapt to the repo.
3. **Do not swap dependencies or tools.** If the backend uses something other than what `AGENTS.md` lists (a different ORM, covariance approach, lint tool, package manager), keep it.
4. **Do not refactor backend code** for style, consistency, or "cleanliness." Do not touch working math. Do not reimplement anything in `risk/` (or wherever the risk math actually lives).
5. **Existing tests must keep passing, unchanged.** Do not edit, delete, skip, or loosen an existing test to make something pass. If an existing test fails before you've changed anything, record it in the audit and leave it alone.
6. **Additive changes only.** New files, new frontend code, new Makefile targets, new endpoints (only under the conditions in Section 4), new docs. If you must modify an existing file, make the smallest edit that works, and log it in `docs/DECISIONS.md` with the reason and the exact file.
7. **If you are unsure whether something already exists, search for it before creating it.** Duplicating existing functionality is the main failure mode to avoid.
8. **If preserving the repo blocks the task** (for example, an endpoint the UI needs does not exist and cannot be added additively), do not work around it by rewriting. Log it, build the UI to show an explicit "not available" state, and continue.

---

## 1. Goal for this phase

Add the **frontend** that `AGENTS.md` Section 8 describes, wired to the **existing** backend API. The backend is believed to be mostly complete. The frontend is believed to be absent or only a bare scaffold, but verify that in Phase 0.

**In scope**
- Frontend app shell, Overview page (Feature 1), Risk & Exposure page (Feature 2), Alerts page.
- Generated API types and query hooks against the *actual* backend.
- Frontend tests (Vitest, Playwright smoke).
- Small additive backend and tooling changes strictly needed to run and connect the frontend (Section 4).
- Docs updates describing what you found and what you built.

**Out of scope (same as before; do not build)**
- Stress testing, scenario simulator, LLM features. Keep the disabled "Stress Testing: Coming soon" sidebar entry.
- Auth, multi-user, brokerage connections, live trading.
- Backend rewrites or math changes.
- Mobile layouts. Target 1280px and above.

---

## 2. Phase 0: Audit the repo (read-only, do this first)

Before writing any code, inspect the repo and produce **`docs/REPO_STATE.md`**. This is the map you build against. Make no code changes in this phase.

Establish and record:

**A. Layout and tooling**
- Actual directory tree (top two to three levels), and where it differs from the `AGENTS.md` Section 3 layout.
- Package/env manager, Python version, backend framework, DB layer, and every dependency actually in use.
- Whether a `frontend/` directory exists. If so, what's in it: framework, version, package manager, any pages, components, or config already present. **Keep and extend anything that exists.**
- Existing `Makefile` targets and what they really do. Existing CI workflow, if any. Existing `docker-compose.yml`, if any.

**B. Backend reality**
- Run the app and fetch `/openapi.json` (or read the route files if the server can't start). List **every endpoint that actually exists**: method, path, query params, and response model. Mark each against the `AGENTS.md` Section 7 table as: *matches*, *differs* (and how), or *missing*. Also list endpoints that exist but aren't in the spec.
- Where responses differ from the spec (field names, units, nesting, decimals vs. percents, date formats, null handling), record the **real** shapes.
- How the as-of date, warnings, errors, and CORS are handled.
- Data state: does the DB exist and is it seeded? Is there a price cache? Are the seed CSVs and config YAMLs present? Can the app start offline?
- Whether the three seeded alerts (single-name over limit, IT sector gross near/over limit, illiquid position) actually fire.

**C. Health baseline**
- Run the existing lint and test commands. Record pass/fail counts and any pre-existing failures. This is your baseline. You must not leave it worse than you found it.

**D. Gaps**
- A short table: *frontend need* → *backend status* (exists / differs / missing) → *planned handling*.

When `docs/REPO_STATE.md` is written, commit it (`docs: add repo state audit`) and continue. Do not stop and wait for approval unless you hit a genuine blocker (for example, the backend cannot start at all). In that case report exactly what's broken and stop.

---

## 3. Frontend specification

The page-level design in `AGENTS.md` Section 8 is still the target. Read it. It's not repeated in full here. The rules below adjust it to fit the existing repo.

### 3.1 Stack (use unless the repo already has something established in `frontend/`)

Next.js (App Router, latest stable) + React + TypeScript (**strict**), Node 22+, **pnpm**, Tailwind CSS, shadcn/ui, TanStack Query, TanStack Table, Recharts, `openapi-typescript`, ESLint + Prettier, Vitest, Playwright.

If a `frontend/` already exists with different choices, **keep its choices** and log the difference.

### 3.2 Data layer: adapt to the API, never the reverse

- Generate `frontend/lib/api/schema.d.ts` from the **running backend's** `/openapi.json` with `openapi-typescript`. Never hand-write API types.
- One TanStack Query hook per endpoint under `frontend/lib/api/`, typed from the generated schema.
- If the real API differs from the `AGENTS.md` spec (names, shapes, units), put the translation in a **thin adapter layer** in `lib/api/`. Components consume adapted, UI-friendly types. **Do not change the backend to match the spec.**
- Every endpoint accepts an optional `as_of`. Thread the as-of date from the top-bar date picker through all hooks via query keys.
- Number formatting lives in `lib/format.ts` (`Intl.NumberFormat`): `$1.23B / $45.6M` money, `12.3%` weights, 2 dp ratios. Confirm from the real API whether values are decimals (0.12) or percents (12) and format accordingly.

### 3.3 Rules that carry over from the original prompt

These still hold and are not overridden:

1. **No risk math in the frontend.** The UI displays what the API returns. Sums for display (such as an "Other" row) are fine. Computing VaR, contributions, vol, and similar is not.
2. **No silent fallbacks.** If the API returns a warning field, show it. If an endpoint is missing or errors, show an explicit unavailable/error state. Never substitute zeros or fake data.
3. **Label simplifications in the UI:** "pro forma (current holdings)", "bond exposure via ETF proxies", "factor model: ETF proxies".
4. **Don't invent metrics.** Show only measures the backend provides and `docs/METHODOLOGY.md` (or the repo's equivalent) defines. KPI tooltips use the repo's definitions.
5. **UI rules:** long/positive green, short/negative red, neutral slate, warning amber, breach red. One palette across all charts. Every chart has a title, axis units, an exact-value tooltip, and loading, empty, and error states. Dark mode via shadcn theming. Works at 1280px+.
6. **Don't build stress testing or LLM features**, even if they look easy.

### 3.4 Pages to build

Build these against whatever the backend actually serves. Sections 8.2 and 8.3 of `AGENTS.md` give the full component lists. Summary:

- **App shell** (`app/layout.tsx`): left sidebar (Overview, Risk & Exposure, Alerts, disabled Stress Testing "Coming soon"); top bar (fund name, as-of date picker, NAV, alerts bell with active count, data-refresh button with last-refreshed time); red breach banner under the top bar when any breach is active.
- **Overview `/`**: KPI row; limit utilization gauges (sorted by utilization); performance chart vs SPY with range presets; drawdown chart; holdings table (TanStack Table, sortable/filterable, breach rows highlighted, row-click drawer); breakdown cards (sector treemap, long/short by sector, asset-class split).
- **Risk & Exposure `/exposure`**: five tabs. These are Sector exposure, Concentration, Volatility, Contributions (P&L vs risk side by side, with method / group-by / window controls), and Factors.
- **Alerts `/alerts`**: active and resolved history.

If an endpoint behind a component doesn't exist (per `docs/REPO_STATE.md`), build the component's shell with a clear "Not available from API" state and log it. Do not remove the component or fake its data.

---

## 4. Allowed backend and tooling changes (narrow)

You may touch the backend and tooling **only** for the following, and only additively:

| Allowed | Conditions |
| :---- | :---- |
| Enable/extend **CORS** for `http://localhost:3000` | Smallest edit possible. Log it. |
| Add **Makefile targets** the frontend needs (`web`, `types`, `e2e`, `dev`, and so on) | Add only targets that don't exist. **Never change or rename existing targets.** If `make test` and `make lint` exist, extend them to include frontend steps only if that doesn't change their current behavior for the backend. |
| Add a **missing read-only endpoint** the UI needs | Only if the underlying math or data already exists in the codebase and you are just exposing it. Reuse existing functions. Add a Pydantic response model and a TestClient test. Do it in its own commit (`feat(api): ...`), and log it. |
| Add an **explicit warning/status field** on a response | Only when required by "no silent fallbacks" and only additively (new optional field). |
| Add **CI steps** for frontend (`pnpm lint`, `pnpm typecheck`, `pnpm build`, `pnpm test`) | Append to the existing workflow. Don't restructure it. |

**Not allowed:** changing existing endpoint paths, response fields, units, or semantics; modifying anything in the risk math; changing the DB schema or seed data; changing config file formats; upgrading or replacing backend dependencies. If the UI needs one of these, log it in `docs/BACKEND_GAPS.md` and build the "not available" state instead.

---

## 5. Build plan

Finish each milestone's acceptance criteria before moving on. One sub-item per commit, Conventional Commits (`feat:`, `fix:`, `test:`, `docs:`, `chore:`). Work on a feature branch, not the default branch. Run the repo's lint and test commands before every commit. Don't commit with failing tests, and never with new failures relative to the Phase 0 baseline.

**F0: Audit (Section 2)**
- ✅ `docs/REPO_STATE.md` exists and is accurate. No code changed.

**F1: Frontend skeleton and wiring**
- Create or extend `frontend/` per Section 3.1. Tailwind, shadcn, TanStack Query provider, ESLint, Prettier, strict TS.
- Backend running locally. CORS allows the frontend. `make types` (or the equivalent you add) generates `lib/api/schema.d.ts`.
- First hook and a bare page call `/api/health` (or the real health path) successfully.
- ✅ `pnpm lint`, `pnpm typecheck`, and `pnpm build` pass. The frontend displays live data from the real backend. The existing backend lint and tests are unchanged from baseline.

**F2: App shell + API layer**
- All query hooks and adapters for existing endpoints. `lib/format.ts`. Sidebar, top bar (as-of picker, NAV, alerts bell, refresh), breach banner, dark mode, shared palette, shared Loading/Empty/Error components.
- ✅ Shell renders on every route. The breach banner appears for the seeded portfolio (if the backend produces breaches, per the audit).

**F3: Overview page (Feature 1)**
- KPI row, limit gauges, performance chart, drawdown chart, holdings table + drawer, breakdown cards.
- ✅ Playwright smoke test loads `/` with **no console errors**, and the breach banner is visible. Vitest tests cover `lib/format.ts` and the adapters.

**F4: Risk & Exposure page + Alerts (Feature 2)**
- All five tabs, plus `/alerts`.
- ✅ Playwright smoke tests pass for `/exposure` and `/alerts`. On the Contributions tab, PCTR sums to 100% on screen (±0.1% rounding), and the P&L total matches the `/pnl/contributions` total.

**F5: Polish and docs**
- Frontend README section, `docs/DECISIONS.md` entries, `docs/BACKEND_GAPS.md` finalized, screenshots if easy.
- Optional, only if `docker-compose.yml` already exists or the team wants it: add a `web` service without altering the existing `api` service.
- Holdings CRUD UI **only if** the backend CRUD endpoints exist and work.
- ✅ A fresh clone can run the documented install, data, seed, and dev commands and see the full app.

---

## 6. Documentation to produce

- **`docs/REPO_STATE.md`**: the Phase 0 audit (Section 2). Keep it updated if you discover more.
- **`docs/BACKEND_GAPS.md`**: every place the UI needed something the backend doesn't provide. For each, record what's needed, what was done (stub state or additive endpoint), and a suggested follow-up for the backend owner.
- **`docs/DECISIONS.md`**: **append** entries (date, decision, reason, alternative considered). Don't rewrite existing entries. Include every edit to a pre-existing file and every place you deviated from `AGENTS.md` to follow the repo.
- Do not edit `AGENTS.md`. This file is a layer on top of it.

---

## 7. Working rules

1. **Search before you create.** Check whether a file, component, hook, endpoint, or Make target already exists.
2. **Repo over spec.** When the repo and `AGENTS.md` disagree, follow the repo and log it. Don't ask, and don't "correct" the repo.
3. **Math correctness beats UI.** Any number on screen must trace to a backend field. If it can't, it's a bug.
4. **Smallest change that works.** When unsure between two options, pick the simpler and less invasive one, log it, and continue.
5. **No network in tests.** Frontend tests use mocked API responses (MSW or fixtures) or a backend started on committed fixtures. Playwright smoke tests run against a local backend with seeded data.
6. **Don't leave the repo broken.** If something you attempt fails and can't be fixed quickly, revert your own change. Never revert or alter other people's work to get unblocked.
7. **Small, reviewable commits.** One logical change each, with a clear message.

---

## 8. Final report

When finished, report briefly:

- What you found (a three or four line summary of `REPO_STATE.md`).
- What you built, by milestone, and which acceptance criteria passed.
- Every pre-existing file you modified, and why. Ideally this is a very short list.
- Anything in `BACKEND_GAPS.md` the team should decide on.
- The exact commands to run the full app locally.
