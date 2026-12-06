import { expect, test, type Page } from "@playwright/test";

const API = "http://localhost:8000";

function trackConsoleErrors(page: Page) {
  const errors: string[] = [];
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  page.on("pageerror", (e) => errors.push(e.message));
  return errors;
}

// This test edits the real working portfolio, so it always starts and ends on the default seed.
test.beforeEach(async ({ request }) => {
  await request.post(`${API}/api/portfolio/reset`);
});
test.afterEach(async ({ request }) => {
  await request.post(`${API}/api/portfolio/reset`);
});

test("edit, save and reset the portfolio; every page follows", async ({ page, request }) => {
  const errors = trackConsoleErrors(page);
  const seedSummary = await (await request.get(`${API}/api/portfolio/summary`)).json();

  await page.goto("/portfolio");
  const rows = page.getByTestId("portfolio-table").locator("tbody tr");
  await expect(rows).toHaveCount(25);
  await expect(page.getByTestId("total-Gross exposure")).toHaveText("166.0%");
  await expect(page.getByTestId("draft-status")).toHaveText("Default portfolio");
  await expect(page.getByTestId("custom-portfolio-badge")).toHaveCount(0);

  // Change a size: AAPL 12% -> 5% of NAV. Gross falls by 7 points (computed by the API preview).
  await page.locator('tr[data-ticker="AAPL"]').getByRole("textbox", { name: /size/ }).fill("5");
  await expect(page.getByTestId("total-Gross exposure")).toHaveText("159.0%");

  // Remove two positions and add one (IWM is cached as a factor ETF, so no download is needed).
  await page
    .locator('tr[data-ticker="XOM"]')
    .getByRole("button", { name: /Remove/ })
    .click();
  await page
    .locator('tr[data-ticker="MSFT"]')
    .getByRole("button", { name: /Remove/ })
    .click();
  await page.getByTestId("add-position").click();
  const added = rows.last();
  await added.getByRole("combobox", { name: /ticker/ }).fill("IWM");
  await added.getByRole("radio", { name: "Short" }).click();
  await added.getByRole("textbox", { name: /size/ }).fill("4");
  await expect(page.getByTestId("total-Positions")).toHaveText("24");
  await expect(added).toContainText("iShares");
  await page.waitForTimeout(300);
  await page.screenshot({ path: "e2e/screenshots/portfolio-edit.png", fullPage: true });

  await page.getByTestId("save-portfolio").click();
  await expect(page.getByTestId("save-success")).toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId("custom-portfolio-badge")).toBeVisible();

  // Every page recomputes: the API and the Overview table now show 24 holdings including IWM.
  const custom = await (await request.get(`${API}/api/portfolio/summary`)).json();
  expect(custom.holdings_count).toBe(24);
  await page.getByRole("link", { name: "Overview" }).click();
  await expect(page.getByTestId("holdings-table").locator("tbody tr")).toHaveCount(24);
  await expect(page.getByTestId("holdings-table")).toContainText("IWM");

  // Reset with confirmation restores the seed numbers exactly.
  await page.getByRole("link", { name: "Portfolio", exact: true }).click();
  await page.getByRole("button", { name: "Reset to default" }).click();
  await page.getByRole("button", { name: "Reset portfolio" }).click();
  await expect(page.getByTestId("custom-portfolio-badge")).toHaveCount(0);
  await expect(page.getByTestId("draft-status")).toHaveText("Default portfolio");
  await expect(rows).toHaveCount(25);
  const after = await (await request.get(`${API}/api/portfolio/summary`)).json();
  expect(after).toEqual(seedSummary);
  expect(errors).toEqual([]);
});
