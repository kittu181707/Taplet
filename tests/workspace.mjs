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
  await page.goto("http://127.0.0.1:" + Number(process.env.PORT || 3000), {
    timeout: 90000,
  });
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
  await page.locator(".bar").first().click();
  await mobile();
  assert.equal(await page.locator(".queued").count(), 2);
  await mode("Compare");
  await page.locator("table").waitFor();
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
