// Explicitly opt in with LIVE_URL. Submits two free public lookups only.
import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const url = new URL(process.env.LIVE_URL);
assert.equal(url.protocol, "https:");
const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || "msedge",
  headless: true,
});
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  page.setDefaultTimeout(60000);
  const calls = [],
    errors = [];
  page.on("pageerror", (e) => errors.push(e.name));
  page.on("request", (r) => {
    if (r.url().endsWith("/api/workspace")) calls.push(r.postDataJSON().action);
  });
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  async function submit(name, action) {
    const [res] = await Promise.all([
      page.waitForResponse(
        (r) =>
          r.url().endsWith("/api/workspace") &&
          r.request().postDataJSON().action === action,
        { timeout: 225000 },
      ),
      click(name),
    ]);
    const data = await res.json();
    if (!res.ok() && !data.guided)
      throw Error(action + " " + res.status() + " " + data.error);
    return data;
  }
  const response = await page.goto(url.href);
  assert.equal(response.status(), 200);
  await page
    .getByLabel("Describe your task")
    .fill(
      "Find US Census indicator codes about commuting. Compare the codes and descriptions.",
    );
  let q = await submit("Build my app", "plan");
  if (q.guided) {
    console.log("Planner unavailable. Exercising real guided search.");
    await page.getByLabel("Tool search").fill("US Census explore variables");
    await submit("Find tools", "guide");
    await page
      .locator(".option")
      .filter({ hasText: /explore variables/i })
      .first()
      .click();
    await page
      .locator(".session[data-front] .input-fields label")
      .filter({ hasText: /keyword/i })
      .locator("input")
      .fill("commuting");
    q = await submit("Review fresh quote", "plan");
  }
  assert.equal(q.price, 0);
  assert.match(q.source, /explore variables/i);
  console.log("Free quote verified", q.source);
  const first = await submit("Run for $0", "approve");
  assert.equal(first.cost, 0);
  assert.ok(first.rows.length);
  await page.locator(".desk aside").waitFor();
  console.log("Live records", first.rows.length, first.program);
  assert.ok(
    await page.evaluate(() => document.documentElement.scrollWidth <= 390),
  );
  await page.getByRole("button", { name: "Compare", exact: true }).click();
  await page.locator(".session[data-front] .comparison").waitFor();
  const [file] = await Promise.all([
    page.waitForEvent("download"),
    click("Export CSV"),
  ]);
  assert.ok(await file.path());
  await click("Save app");
  await page.getByLabel("App name").fill("Transport statistics");
  const saved = await submit("Save to library", "save");
  assert.equal(saved.version, 1);
  await page
    .locator(".session[data-front] .save-info")
    .getByText("Transport statistics", { exact: false })
    .waitFor();
  await page.reload();
  await page.locator(".session[data-front] .comparison").waitFor();
  await click("Start another task");
  await click("Saved apps");
  await submit("Open", "open");
  await page.locator(".session[data-front] .comparison").waitFor();
  const other = await browser.newContext();
  const blocked = await other.request.post(url.origin + "/api/workspace", {
    headers: { origin: url.origin },
    data: {
      action: "open",
      ref: { appId: saved.appId, version: saved.version },
    },
  });
  assert.equal(blocked.status(), 422);
  await other.close();
  console.log("CSV, save, restore, reopen, and cross-session isolation passed");
  await click("Run again");
  await page
    .locator(".session[data-front] .input-fields label")
    .filter({ hasText: /keyword/i })
    .locator("input")
    .fill("housing vacancy");
  q = await submit("Review fresh quote", "rerun");
  assert.equal(q.price, 0);
  assert.equal(q.input.queryParams.keyword, "housing vacancy");
  const second = await submit("Run for $0", "approve");
  assert.equal(second.cost, 0);
  assert.equal(second.saved.version, 2);
  assert.ok(second.rows.length);
  assert.notEqual(first.rows[0].title, second.rows[0].title);
  await page
    .locator(".session[data-front] .save-info")
    .getByText(/V2/)
    .waitFor();
  await page.setViewportSize({ width: 1360, height: 990 });
  if (process.env.CAPTURE_DIR)
    await page.screenshot({
      path: process.env.CAPTURE_DIR + "/production.png",
    });
  const list = await submit("Saved apps", "list");
  assert.deepEqual(
    list.map((x) => x.version),
    [2, 1],
  );
  await click("Delete Transport statistics");
  await submit("Delete permanently", "delete");
  assert.deepEqual(await submit("Saved apps", "list"), []);
  assert.deepEqual(errors, []);
  assert.equal(calls.filter((x) => x === "approve").length, 2);
  console.log(
    "Passed rerun, version history and deletion",
    second.rows.length,
    calls,
  );
} finally {
  await browser.close();
}
