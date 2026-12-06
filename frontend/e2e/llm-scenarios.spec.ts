import { expect, test, type Page } from "@playwright/test";

// The LLM endpoints are mocked in the browser: no Ollama or model is needed for this test.
const STATUS_ON = { enabled: true, reachable: true, model: "llama3.2:3b", detail: null };
const DRAFT = {
  scenario: {
    name: "Oil spike, tech selloff",
    factor_shocks: { Oil: 0.4 },
    rates_bp: 0,
    sector_shocks: { "Information Technology": -0.15 },
  },
  interpretation: "Understood as: Oil +40%, Information Technology sector −15%. Everything else is unshocked.",
  warnings: ["Several shocks were extracted: double-check each sign before running."],
};

function trackConsoleErrors(page: Page) {
  const errors: string[] = [];
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  page.on("pageerror", (e) => errors.push(e.message));
  return errors;
}

test("describe a scenario fills the builder; Run stays a separate click", async ({ page, request }) => {
  const errors = trackConsoleErrors(page);
  await request.post("http://localhost:8000/api/portfolio/reset");
  await page.route("**/api/stress/parse/status", (r) => r.fulfill({ json: STATUS_ON }));
  await page.route("**/api/stress/parse", (r) => r.fulfill({ json: DRAFT }));
  const runs: string[] = [];
  page.on("request", (req) => {
    if (req.url().includes("/api/stress/run")) runs.push(req.postData() ?? "");
  });

  await page.goto("/stress");
  await page.getByRole("button", { name: "Oil spikes 40% and tech sells off 15%" }).click();
  await expect(page.getByRole("textbox", { name: "Describe a scenario" })).toHaveValue(
    "Oil spikes 40% and tech sells off 15%",
  );
  await page.getByTestId("generate-scenario").click();

  await expect(page.getByTestId("interpretation")).toContainText("Oil +40%");
  await expect(page.getByTestId("parse-warnings")).toContainText("double-check each sign");
  const builder = page.getByTestId("custom-builder");
  await expect(builder.getByRole("textbox", { name: "Oil shock (%)" })).toHaveValue("40");
  await expect(builder.getByRole("textbox", { name: "Information Technology shock (%)" })).toHaveValue("-15");
  await expect(builder.getByPlaceholder("Custom scenario")).toHaveValue("Oil spike, tech selloff");

  // Not auto-run: no stress request and no results until the user clicks Run.
  await page.waitForTimeout(500);
  expect(runs).toEqual([]);
  await expect(page.getByTestId("stress-results")).toHaveCount(0);
  await page.screenshot({ path: "e2e/screenshots/stress-describe.png", fullPage: true });

  await page.getByTestId("run-custom").click();
  await expect(page.getByTestId("stress-results")).toContainText("Oil spike, tech selloff");
  expect(runs).toHaveLength(1);
  expect(JSON.parse(runs[0]).custom).toEqual({ ...DRAFT.scenario });
  expect(errors).toEqual([]);
});

test("without a local LLM the box explains setup and the manual builder still works", async ({ page }) => {
  await page.route("**/api/stress/parse/status", (r) =>
    r.fulfill({
      json: {
        enabled: false,
        reachable: false,
        model: "llama3.2:3b",
        detail: "Local LLM not running. Install Ollama and run `ollama pull llama3.2:3b` (see README).",
      },
    }),
  );
  await page.goto("/stress");
  await expect(page.getByTestId("llm-disabled")).toContainText("ollama pull llama3.2:3b");
  await expect(page.getByTestId("generate-scenario")).toHaveCount(0);
  await page.getByRole("textbox", { name: "Market shock (%)" }).fill("-10");
  await page.getByTestId("run-custom").click();
  await expect(page.getByTestId("stress-results")).toBeVisible();
});
