// Opt-in. Exercises real planning and two free approved runs, then deletes its own app.
import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || "msedge",
  headless: true,
});
const url = "http://127.0.0.1:" + Number(process.env.PORT || 3000);
const errors = [];
const capture = async (name) => {
  if (process.env.CAPTURE_LIBRARY)
    await page.screenshot({
      path: process.env.CAPTURE_LIBRARY + name + ".png",
    });
};
const context = await browser.newContext({
  viewport: { width: 1300, height: 920 },
});
const page = await context.newPage();
page.setDefaultTimeout(11000);
page.on("pageerror", (e) => errors.push(e.message));
const by = (name) => page.getByRole("button", { name, exact: true });
const click = (name) => by(name).click();
const log = [];
page.on("request", (req) => {
  if (req.url().endsWith("/api/workspace")) log.push(req.postDataJSON().action);
});
async function send(button, action) {
  const [res] = await Promise.all([
    page.waitForResponse(
      (r) =>
        r.url().endsWith("/api/workspace") &&
        r.request().postDataJSON().action === action,
      { timeout: 160000 },
    ),
    button.click(),
  ]);
  const data = await res.json();
  if (!res.ok()) throw Error(data.error);
  return data;
}
const main = async () => {
  await page.goto(url);
  await page
    .locator("form textarea")
    .fill(
      "Search YouTube for 5 videos on watercolor techniques for beginners and compare views.",
    );
  const first = await send(by("Build my app"), "plan");
  assert.equal(first.price, 0);
  assert.match(first.endpoint, /youtube\/search/);
  console.log("Discovered", first.endpoint);
  const result = await send(by("Run for $0"), "approve");
  assert.equal(result.cost, 0);
  assert.ok(result.rows.length >= 2);
  console.log("Initial records", result.rows.length);
  await page.locator(".modes").getByText("Edit", { exact: true }).click();
  const cell = page.locator(".editor textarea").first();
  await cell.fill("My saved edit");
  await cell.press("Enter");
  await page.locator(".queued").last().locator("button").last().click();
  const count = await page.locator(".queued").count();
  assert.equal(count, result.rows.length - 1);
  await click("Save app");
  await page.getByLabel("App name").fill("Creative research");
  const ref = await send(by("Save to library"), "save");
  assert.equal(ref.version, 1);
  await page
    .locator(".save-info")
    .getByText(/Creative research/)
    .waitFor();
  await capture("saved");
  await page.reload();
  await cell.waitFor();
  assert.equal(await cell.inputValue(), "My saved edit");
  assert.equal(await page.locator(".queued").count(), count);
  await click("Start another task");
  await click("Saved apps");
  await send(by("Open"), "open");
  await cell.waitFor();
  assert.equal(await cell.inputValue(), "My saved edit");
  assert.deepEqual(log, ["plan", "approve", "save", "open", "list", "open"]);
  const other = await browser.newContext();
  for (const action of ["open", "delete", "rerun"]) {
    const r = await other.request.post(url + "/api/workspace", {
      headers: { origin: url },
      data: {
        action,
        ref: { appId: ref.appId, version: ref.version },
        ...(action === "rerun" ? { input: first.input } : {}),
      },
    });
    assert.equal(r.status(), 422);
  }
  await other.close();
  await click("Run again");
  await page
    .locator(".input-fields input[type=text]")
    .first()
    .fill("origami cranes");
  await capture("inputs");
  const q = await send(by("Review fresh quote"), "rerun");
  assert.equal(q.price, 0);
  assert.ok(JSON.stringify(q.input).includes("origami cranes"));
  assert.notEqual(q.id, first.id);
  assert.equal(log.filter((i) => i === "approve").length, 1);
  const rerun = await send(by("Run for $0"), "approve");
  assert.equal(rerun.cost, 0);
  assert.equal(rerun.saved.version, 2);
  assert.notEqual(result.rows[0].title, rerun.rows[0].title);
  console.log(
    "Reran with new input",
    rerun.rows.length,
    "records, $" + rerun.cost,
  );
  await page.locator(".save-info").getByText(/V2/).waitFor();
  await page.setViewportSize({ width: 390, height: 844 });
  assert.ok(
    await page.evaluate(() => document.documentElement.scrollWidth <= 390),
  );
  const history = await send(by("Saved apps"), "list");
  assert.deepEqual(
    history.map((h) => h.version),
    [2, 1],
  );
  await page.locator(".library summary").click();
  await capture("history");
  await send(
    page.locator(".library details").getByText("Open", { exact: true }),
    "open",
  );
  await cell.waitFor();
  assert.equal(await cell.inputValue(), "My saved edit");
  await click("Saved apps");
  await click("Delete Creative research");
  await send(by("Delete permanently"), "delete");
  const empty = await send(by("Saved apps"), "list");
  assert.deepEqual(empty, []);
  assert.deepEqual(errors, []);
  console.log(
    "Passed real save, reload, reopen, guest isolation, changed inputs, versions, mobile and delete.",
  );
};
try {
  await main();
} catch (e) {
  await capture("fail");
  console.log(log, errors);
  throw e;
} finally {
  await browser.close();
}
