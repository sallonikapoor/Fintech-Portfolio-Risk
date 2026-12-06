import { defineConfig, devices } from "@playwright/test";

// Smoke tests run against a local API on the real price cache (run `make data` once) and the built web app.
export default defineConfig({
  testDir: "./e2e",
  timeout: 30_000,
  retries: 0,
  // One worker: the portfolio spec edits the shared server-side portfolio, so specs must not overlap.
  workers: 1,
  use: { ...devices["Desktop Chrome"], baseURL: "http://localhost:3000", viewport: { width: 1440, height: 900 } },
  webServer: [
    {
      command: "cd ../backend && uv run fastapi run app/main.py --port 8000",
      url: "http://localhost:8000/api/health",
      reuseExistingServer: true,
      timeout: 60_000,
    },
    {
      command: "pnpm build && pnpm start --port 3000",
      url: "http://localhost:3000",
      reuseExistingServer: true,
      timeout: 180_000,
    },
  ],
});
