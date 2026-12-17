// Browser integration of the real OpenUI renderer with controlled artifacts.
// Each fake response stays inside this test process.
import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || "msedge",
  headless: true,
});
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
page.setDefaultTimeout(6000);
const errors = [];
page.on("console", (m) => {
  if (m.type() === "error" && m.text().includes("[openui]"))
    errors.push(m.text().slice(0, 180));
});
page.on("pageerror", (e) => errors.push(e.message));
const requests = [];
const rows = [1, 2, 3].map((i) => ({
  id: String(i),
  title: "Record " + i,
  byline: "",
  views: i * 10,
  seconds: 60 * i,
  fields: { startMs: i * 1400, region: i === 1 ? "North" : "South" },
}));
const view = {
  program:
    'root = Workspace([Filters(), Facet("f4"), TimeBudget("f1"), QuickPicks("f2"), Results("f2"), Shortlist()])',
  minutes: 10,
  rows,
  viewToken: "stub",
  sourceJSON: "{}",
  cost: 0,
  fetchedAt: Date.now(),
};
const quote = {
  title: "Short public task",
  input: {},
  source: "Test",
  provider: "test",
  price: 0,
  rejected: [],
  attempts: [],
  token: "stub",
};
await page.route("**/api/workspace", (route) => {
  const { action } = route.request().postDataJSON();
  requests.push(action);
  if (action === "view")
    return route.fulfill({
      json: { error: "Layout unavailable" },
      status: 422,
    });
  return route.fulfill({ json: action === "plan" ? quote : view });
});
try {
  await page.route("**/catalog-preview", (route) =>
    route.fulfill({ json: [] }),
  );
  await page.route("**/recent-apps*", (route) => route.fulfill({ json: [] }));
  await page.goto(
    process.env.LIVE_URL ||
      "http://127.0.0.1:" + Number(process.env.PORT || 3000),
    {
      timeout: 90000,
    },
  );
  await page.locator("textarea").fill("test");
  await page.locator("form .primary").click();
  await page.locator(".quote .primary").click();
  await page.locator(".budget").waitFor();
  const mode = async (name) =>
    page
      .locator(".modes")
      .getByRole("button", { name, exact: true })
      .press("Enter");
  const mobile = async () =>
    assert.ok(
      await page.evaluate(() => document.documentElement.scrollWidth <= 390),
    );
  await mobile();
  await page.getByRole("button", { name: "South" }).press("Enter");
  assert.equal(await page.locator(".entry").count(), 2);
  await page.getByRole("button", { name: "All", exact: true }).click();
  await page.getByRole("button", { name: "Highest 3" }).click();
  assert.match(await page.locator(".queued").first().innerText(), /Record 3/);
  await page.getByLabel("Shortlist measure").selectOption("f1");
  await page.getByRole("button", { name: "Shortest 3" }).click();
  assert.match(await page.locator(".queued").first().innerText(), /Record 1/);
  await page.getByRole("button", { name: "Undo picks" }).click();
  assert.match(await page.locator(".queued").first().innerText(), /Record 3/);
  await mobile();
  await mode("Timeline");
  await page.locator(".timeline").waitFor();
  await mobile();
  await mode("Chart");
  await page.getByLabel("Chart measure").selectOption("f2");
  await page.locator(".bar").first().click();
  await mobile();
  assert.equal(await page.locator(".queued").count(), 2);
  await mode("Compare");
  await page.locator("table").waitFor();
  await page.locator(".view-settings summary").click();
  const settings = page.locator(".view-settings");
  const columns = settings.getByRole("group", { name: "Columns" });
  assert.equal(
    await page
      .locator("th button")
      .first()
      .innerText()
      .then((s) => s.trim().toLowerCase()),
    "views",
  );
  const region = columns.getByRole("button", { name: "region", exact: true });
  await region.click();
  assert.equal(await page.locator('td[data-label="region"]').count(), 0);
  await region.click();
  assert.equal(await page.locator('td[data-label="region"]').count(), 3);
  const category = settings
    .getByRole("group", { name: "Filter by" })
    .getByRole("button", { name: "region" });
  await category.click();
  assert.equal(await page.locator(".facets").count(), 0);
  await category.click();
  await settings.getByRole("button", { name: "Quick picks" }).click();
  assert.equal(await page.locator(".quick-picks").count(), 0);
  await settings.getByRole("button", { name: "Quick picks" }).click();
  await page.getByRole("button", { name: "South", exact: true }).click();
  await region.click();
  assert.equal(await page.locator("tbody tr").count(), 2);
  await region.click();
  await page.getByRole("button", { name: "All", exact: true }).click();
  assert.equal(await page.locator(".queued").count(), 2);
  assert.equal(
    await page.getByLabel("Time budget in minutes").inputValue(),
    "10",
  );
  assert.deepEqual(requests, ["plan", "approve"]);
  await mobile();
  if (process.env.CAPTURE_DIR) {
    await page.setViewportSize({ width: 1320, height: 960 });
    await page.waitForTimeout(650);
    await page.screenshot({
      path: process.env.CAPTURE_DIR + "/result-controls.png",
      fullPage: true,
    });
    await page.setViewportSize({ width: 390, height: 844 });
  }
  await page.locator(".view-settings summary").click();
  const comparison = page.locator(".comparison .scroll");
  assert.ok(
    await comparison.evaluate((node) => node.scrollWidth <= node.clientWidth),
  );
  assert.ok(
    await comparison
      .locator("td[data-label]")
      .first()
      .evaluate((node) => node.clientWidth > 200),
  );
  await comparison.locator("th button").first().click();
  assert.equal(
    await comparison.locator("th button").first().getAttribute("aria-pressed"),
    "true",
  );
  await mobile();
  await mode("Edit");
  await mobile();
  const cell = page.locator(".editor textarea").first();
  await cell.fill("Revised");
  await cell.press("Enter");
  await page.getByRole("button", { name: "Undo edit" }).press("Enter");
  assert.equal(await cell.inputValue(), "Record 1");
  await cell.fill("Revision");
  await cell.press("Enter");
  const control = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  await control("Minimize window");
  await page.locator(".hero").waitFor();
  assert.equal(await page.locator(".app-window:visible").count(), 0);
  await control("Restore Short public task");
  await page.locator(".app-window:visible").waitFor();
  await control("Zoom window");
  await page.locator('.app-window[data-mode="zoomed"]').waitFor();
  await page.keyboard.press("Escape");
  await page.locator('.app-window[data-mode="open"]').waitFor();
  await control("Close window");
  await control("Reopen Short public task");
  assert.equal(await cell.inputValue(), "Revision");
  assert.equal(await page.locator(".queued").count(), 2);
  await mobile();
  await mode("List");
  await page.getByText("Describe a view", { exact: true }).click();
  const follow = page.getByLabel("Describe a different view");
  await follow.fill("unavailable view");
  await follow.press("Enter");
  await page.getByText("Layout unavailable").waitFor();
  assert.ok(
    await page
      .locator(".entry")
      .first()
      .innerText()
      .then((s) => s.includes("Revision")),
  );
  assert.equal(await page.locator(".queued").count(), 2);
  assert.deepEqual(requests, ["plan", "approve", "view"]);
  assert.deepEqual(errors, []);
  console.log(
    "Passed mobile keyboard, all OpenUI components, selection, edits, undo, failed redesign recovery",
  );
} catch (e) {
  console.log(errors);
  throw e;
} finally {
  await browser.close();
}
