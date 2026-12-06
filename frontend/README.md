# Portfolio Risk Room: web dashboard

A Next.js dashboard for the lean risk API in `../backend`. Every number comes from the API, and the UI does no risk math.

## Run (from the repo root)

```sh
make install   # uv sync + pnpm install
make data      # download ~2y of prices into data/cache (needs network, once)
make dev       # API on :8000 and web on :3000
```

Open http://localhost:3000. Set `NEXT_PUBLIC_API_URL` if the API isn't on `http://localhost:8000`.

## Develop

- `make types` regenerates `lib/api/schema.d.ts` from the API's OpenAPI document. Never hand-edit it.
- Hooks live in `lib/api/hooks.ts` (one per endpoint), and display-only adapters in `lib/api/adapters.ts`.
- Formatting helpers are in `lib/format.ts`. The API sends decimals (0.12 = 12%).
- `pnpm test` runs Vitest (format + adapters). `pnpm e2e` runs Playwright smoke tests against a local API plus a production build.
- `pnpm lint`, `pnpm typecheck`, `pnpm build`.

Pages: `/` (Overview), `/exposure` (Sector exposure, Concentration, Volatility, Contributions with P&L vs risk, Factors) and `/alerts` (current alerts). The top-bar **Refresh** button calls `POST /api/data/refresh` (network) and refetches everything. See `../docs/BACKEND_GAPS.md` for what is still missing.
