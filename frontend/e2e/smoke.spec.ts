import { expect, test, type Page } from "@playwright/test";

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
  await page.screenshot({ path: "e2e/screenshots/overview.png", fullPage: true });
  expect(errors).toEqual([]);
});

test("risk & exposure tabs render and PCTR sums to 100%", async ({ page }) => {
  const errors = trackConsoleErrors(page);
  await page.goto("/exposure");
  await expect(page.getByTestId("breach-banner")).toBeVisible();
  await expect(page.getByTestId("sector-chart")).toBeVisible();
  await page.screenshot({ path: "e2e/screenshots/exposure-sector.png", fullPage: true });

  await page.getByRole("tab", { name: "Contributions" }).click();
  await expect(page.getByTestId("pctr-chart")).toBeVisible();
  await expect(page.getByTestId("pctr-sum")).toHaveText("Σ PCTR = 100.0%");
  await expect(page.getByTestId("pnl-unavailable")).toBeVisible();
  await page.getByRole("radio", { name: "Sector" }).click();
  await expect(page.getByTestId("pctr-sum")).toHaveText("Σ PCTR = 100.0%");
  await page.screenshot({ path: "e2e/screenshots/exposure-contributions.png", fullPage: true });

  await page.getByRole("tab", { name: "Factors" }).click();
  await expect(page.getByTestId("factor-chart")).toBeVisible();
  await expect(page.getByTestId("factor-table").locator("tbody tr")).toHaveCount(10);
  await page.screenshot({ path: "e2e/screenshots/exposure-factors.png", fullPage: true });
  expect(errors).toEqual([]);
});
