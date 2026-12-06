import { expect, test, type Page } from "@playwright/test";
import { money } from "../lib/format";

const API = "http://localhost:8000";

function trackConsoleErrors(page: Page) {
  const errors: string[] = [];
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  page.on("pageerror", (e) => errors.push(e.message));
  return errors;
}

test("overview loads with KPIs, charts, holdings and the breach banner", async ({ page }) => {
  const errors = trackConsoleErrors(page);
  await page.goto("/");
  await expect(page.getByTestId("breach-banner")).toBeVisible();
  await expect(page.getByTestId("kpi-row")).toBeVisible();
  await expect(page.getByTestId("performance-chart")).toBeVisible();
  await expect(page.getByTestId("drawdown-chart")).toBeVisible();
  await expect(page.getByTestId("sector-treemap")).toBeVisible();
  await expect(page.getByTestId("holdings-table").locator("tbody tr")).toHaveCount(25);
  await expect(page.locator('tr[data-status="breach"]').first()).toBeVisible();
  await expect(page.getByTestId("alert-count")).toBeVisible();
  await expect(page.getByRole("button", { name: "Refresh market data" })).toBeVisible();
  await page.waitForTimeout(300); // let tab/segment transitions settle so screenshots show the final state
  await page.screenshot({ path: "e2e/screenshots/overview.png", fullPage: true });
  expect(errors).toEqual([]);
});

test("risk & exposure tabs render; PCTR sums to 100% and the P&L total matches the API", async ({ page, request }) => {
  const errors = trackConsoleErrors(page);
  await page.goto("/exposure");
  await expect(page.getByTestId("breach-banner")).toBeVisible();
  await expect(page.getByTestId("sector-chart")).toBeVisible();
  await page.waitForTimeout(300); // let tab/segment transitions settle so screenshots show the final state
  await page.screenshot({ path: "e2e/screenshots/exposure-sector.png", fullPage: true });

  await page.getByRole("tab", { name: "Concentration" }).click();
  await expect(page.getByTestId("concentration-stats")).toBeVisible();
  await expect(page.getByTestId("top-chart")).toBeVisible();
  await expect(page.getByTestId("liquidity-table").locator("tbody tr")).toHaveCount(25);
  await page.waitForTimeout(300); // let tab/segment transitions settle so screenshots show the final state
  await page.screenshot({ path: "e2e/screenshots/exposure-concentration.png", fullPage: true });

  await page.getByRole("tab", { name: "Volatility" }).click();
  await expect(page.getByTestId("rolling-vol-chart")).toBeVisible();
  await page.getByRole("radio", { name: "EWMA" }).click();
  await expect(page.getByTestId("holding-vol-chart")).toBeVisible();
  await page.waitForTimeout(300); // let tab/segment transitions settle so screenshots show the final state
  await page.screenshot({ path: "e2e/screenshots/exposure-volatility.png", fullPage: true });

  await page.getByRole("tab", { name: "Contributions" }).click();
  await expect(page.getByTestId("pctr-chart")).toBeVisible();
  await expect(page.getByTestId("pnl-chart")).toBeVisible();
  await expect(page.getByTestId("pctr-sum")).toHaveText("Σ PCTR = 100.0%");
  const ytd = await (
    await request.get(`${API}/api/pnl/contributions?window=YTD&method=factor&group_by=position`)
  ).json();
  await expect(page.getByTestId("pnl-total")).toHaveText(money(ytd.total_pnl_usd));
  await expect(page.getByTestId("pnl-rows-sum")).toHaveText(`Σ rows = ${money(ytd.total_pnl_usd)}`);
  await page.waitForTimeout(300); // let tab/segment transitions settle so screenshots show the final state
  await page.screenshot({ path: "e2e/screenshots/exposure-contributions.png", fullPage: true });

  await page.getByRole("radio", { name: "Sector" }).click();
  await page.getByRole("radio", { name: "1Y" }).click();
  const y1 = await (await request.get(`${API}/api/pnl/contributions?window=1Y&method=factor&group_by=sector`)).json();
  await expect(page.getByTestId("pnl-total")).toHaveText(money(y1.total_pnl_usd));
  await expect(page.getByTestId("pctr-sum")).toHaveText("Σ PCTR = 100.0%");

  await page.getByRole("tab", { name: "Factors" }).click();
  await expect(page.getByTestId("factor-chart")).toBeVisible();
  await expect(page.getByTestId("factor-table").locator("tbody tr")).toHaveCount(10);
  await page.waitForTimeout(300); // let tab/segment transitions settle so screenshots show the final state
  await page.screenshot({ path: "e2e/screenshots/exposure-factors.png", fullPage: true });
  expect(errors).toEqual([]);
});

test("alerts page lists current breaches", async ({ page, request }) => {
  const errors = trackConsoleErrors(page);
  const limits = await (await request.get(`${API}/api/limits`)).json();
  await page.goto("/alerts");
  await expect(page.getByTestId("breach-banner")).toBeVisible();
  await expect(page.getByTestId("alerts-table").locator("tbody tr")).toHaveCount(
    limits.breaches + limits.warnings_count,
  );
  await expect(page.getByTestId("breach-count")).toContainText(String(limits.breaches));
  await page.getByRole("radio", { name: "Breaches" }).click();
  await expect(page.getByTestId("alerts-table").locator("tbody tr")).toHaveCount(limits.breaches);
  await page.waitForTimeout(300); // let tab/segment transitions settle so screenshots show the final state
  await page.screenshot({ path: "e2e/screenshots/alerts.png", fullPage: true });
  expect(errors).toEqual([]);
});
