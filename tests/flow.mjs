// Browser recovery checks. Synthetic tool results only exist in this test.
import { chromium } from "playwright-core";
import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || "msedge",
  headless: true,
});
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  page.setDefaultTimeout(8000);
  const errors = [],
    requests = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const rows = [1, 2].map((n) => ({
    id: String(n),
    title: "Item " + n,
    byline: "",
    views: n * 25,
  }));
  const result = {
    rows,
    cost: 0,
    fetchedAt: Date.now(),
    program: 'root = Workspace([Filters(), Results("f1"), Shortlist()])',
    minutes: null,
    viewToken: "test",
  };
  const quote = {
    id: "first",
    step: 1,
    token: "first",
    title: "Search",
    source: "Dataset",
    remaining: "Inspect an item",
    attempts: [],
    rejected: [],
    price: 0,
    input: {},
  };
  let paused = true;
  await page.route("**/api/workspace", (route) => {
    const body = route.request().postDataJSON();
    requests.push(body);
    const ok = (json) => route.fulfill({ json });
    if (body.action === "plan") return ok(quote);
    if (body.action === "restore" || body.action === "status")
      return ok(body.id === "first1" ? { ...result, cost: 0.00095 } : result);
    if (body.action === "next") {
      const step = body.parent === "first" ? 2 : 3;
      const id = body.parent + body.row;
      return ok({
        ...quote,
        step,
        id,
        token: id,
        price: id === "first1" ? 0.00095 : 0,
        funding: id === "first1" ? { available: 1 } : undefined,
        remaining: step === 2 ? "Look up related records" : undefined,
        source: "Details " + step,
        origin: {
          parent: body.parent,
          row: body.row,
          title: "Item " + body.row,
          bindings: [{ from: "views", to: "body.count" }],
        },
      });
    }
    if (body.action === "approve" && body.token === "first2")
      return route.fulfill({
        status: 422,
        json: { error: "Monid blocked this run." },
      });
    if (body.action === "approve" && body.token === "first1" && paused) {
      paused = false;
      return ok({ status: "waiting", id: "first1" });
    }
    return ok(result);
  });
  await page.goto("http://127.0.0.1:" + Number(process.env.PORT || 3000));
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  const approve = () => click("Run for $0");
  const next = () => click("Find next tool");
  const history = (i) =>
    page
      .locator(".progress button")
      .nth(i - 1)
      .click();
  await page
    .locator("form textarea")
    .fill("Look up a dataset and inspect a record");
  await click("Build my app");
  await page.locator(".quote .primary").evaluate((b) => {
    b.click();
    b.click();
  });
  await page.locator(".desk aside").waitFor();
  await click("Stop here");
  await page.locator(".handoff select").waitFor({ state: "hidden" });
  assert.deepEqual(
    requests.map((r) => r.action),
    ["plan", "approve"],
  );
  await page.locator(".handoff summary").click();
  await click("Edit");
  const edit = page.locator(".editor textarea").first();
  await edit.fill("Edited record");
  await edit.press("Enter");
  await page.locator(".handoff select").selectOption("2");
  await next();
  await page.locator(".quote .origin").waitFor();
  assert.deepEqual(requests.at(-1), {
    action: "next",
    parent: "first",
    row: "2",
    budget: "all",
    goal: quote.remaining,
  });
  assert.ok(
    await page.evaluate(() => document.documentElement.scrollWidth <= 390),
  );
  await approve();
  await page.getByText("Monid blocked this run.").waitFor();
  await history(1);
  assert.equal(await edit.inputValue(), "Edited record");
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    click("Export CSV"),
  ]);
  assert.match(await readFile(await download.path(), "utf8"), /Edited record/);
  await page.locator(".handoff select").selectOption("1");
  await next();
  await click("Approve $0.00095 & run");
  await page.getByText("Waiting for Monid").waitFor();
  await click("Stop waiting");
  await page.reload();
  await page.getByText(/Charge unconfirmed/).waitFor();
  assert.equal(
    requests.find((r) => r.token === "first1").approvedPrice,
    0.00095,
  );
  await click("Resume status");
  await page.locator('[data-step="2"] aside').waitFor();
  assert.equal(requests.filter((r) => r.action === "status").length, 1);
  assert.equal(
    requests.filter((r) => r.action === "approve" && r.token === "first1")
      .length,
    1,
  );
  await next();
  await approve();
  await page.locator('[data-step="3"] aside').waitFor();
  assert.equal(await page.locator(".handoff:visible").count(), 0);
  await page.reload();
  await page.locator('[data-step="3"] aside').waitFor();
  assert.match(
    await page.locator('[data-step="3"] .bill').innerText(),
    /Task total \$0\.00095/,
  );
  assert.deepEqual(
    requests.slice(-3).map((r) => r.action),
    ["restore", "restore", "restore"],
  );
  await history(2);
  await page.locator('[data-step="2"] .handoff summary').click();
  await page.locator('[data-step="2"] .handoff select').selectOption("2");
  await next();
  await page.locator(".quote .origin").waitFor();
  assert.equal(requests.at(-1).parent, "first1");
  assert.equal(requests.at(-1).row, "2");
  assert.equal(requests.filter((r) => r.action === "plan").length, 1);
  assert.equal(requests.filter((r) => r.action === "approve").length, 4);
  assert.deepEqual(errors, []);
  console.log(
    "Passed duplicate approval, pause, blocked step, edits and CSV, refresh, resume, mixed-price totals, three steps and selective replanning.",
  );
} finally {
  await browser.close();
}
