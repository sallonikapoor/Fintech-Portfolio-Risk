import { expect, test, type Page } from "@playwright/test";
import { money } from "../lib/format";

const API = "http://localhost:8000";
const signedMoney = (v: number) => (v > 0 ? "+" : "") + money(v);

function trackConsoleErrors(page: Page) {
  const errors: string[] = [];
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  page.on("pageerror", (e) => errors.push(e.message));
  return errors;
}

test("stress page runs presets, a historical replay and a custom scenario", async ({ page, request }) => {
  const errors = trackConsoleErrors(page);
  // Stress results depend on the active portfolio; start from the default book.
  await request.post(`${API}/api/portfolio/reset`);
  const meta = await (await request.get(`${API}/api/stress/scenarios`)).json();

  await page.goto("/stress");
  await expect(page.getByTestId("stress-label")).toContainText("estimates from factor betas and historical replay");
  await expect(page.getByTestId("scenario-equity_crash")).toBeVisible();

  // Hypothetical preset: headline total matches the API.
  await page.getByTestId("scenario-equity_crash").click();
  const crash = await (await request.post(`${API}/api/stress/run`, { data: { scenario_id: "equity_crash" } })).json();
  await expect(page.getByTestId("stress-total")).toHaveText(signedMoney(crash.total_pnl_usd));
  await expect(page.getByTestId("stress-sector-chart")).toBeVisible();
  await expect(page.getByTestId("stress-movers-chart")).toBeVisible();
  await expect(page.getByTestId("stress-table").locator("tbody tr")).toHaveCount(crash.positions.length);
  await expect(page.getByTestId("post-limits")).toBeVisible();
  await page.waitForTimeout(300);
  await page.screenshot({ path: "e2e/screenshots/stress-equity-crash.png", fullPage: true });

  // Historical replay: proxied positions are flagged, or the missing-history error is explicit.
  await page.getByTestId("scenario-gfc_2008").click();
  if (meta.history_available) {
    const gfc = await (await request.post(`${API}/api/stress/run`, { data: { scenario_id: "gfc_2008" } })).json();
    await expect(page.getByTestId("stress-total")).toHaveText(signedMoney(gfc.total_pnl_usd));
    if (gfc.proxied_count > 0) await expect(page.getByTestId("proxied-badge").first()).toBeVisible();
    await page.waitForTimeout(300);
    await page.screenshot({ path: "e2e/screenshots/stress-gfc-2008.png", fullPage: true });
  } else {
    await expect(page.getByText("make data-history").first()).toBeVisible();
  }

  // Custom scenario: Market −10% and Oil +20%.
  await page.getByRole("textbox", { name: "Market shock (%)" }).fill("-10");
  await page.getByRole("textbox", { name: "Oil shock (%)" }).fill("20");
  await page.getByRole("textbox", { name: "Rates shock (bp)" }).fill("50");
  await page.getByTestId("run-custom").click();
  const custom = await (
    await request.post(`${API}/api/stress/run`, {
      data: { custom: { name: "Custom scenario", factor_shocks: { Market: -0.1, Oil: 0.2 }, rates_bp: 50 } },
    })
  ).json();
  await expect(page.getByTestId("stress-results")).toContainText("Custom scenario");
  await expect(page.getByTestId("stress-total")).toHaveText(signedMoney(custom.total_pnl_usd));
  expect(errors).toEqual([]);
});
