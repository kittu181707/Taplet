// Run against a real local preview. One free Monid run plus a follow-up model request.
import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || "msedge",
  headless: true,
});
const page = await browser.newPage({ viewport: { width: 1440, height: 940 } });
const actions = [],
  errors = [];
page.on("request", (r) => {
  if (r.url().endsWith("/api/workspace")) actions.push(r.postDataJSON().action);
});
page.on("pageerror", (e) => errors.push(e.message.slice(0, 100)));
page.on("console", (m) => {
  if (m.type() === "error" && m.text().includes("[openui]"))
    errors.push(m.text().slice(0, 120));
});
const shot = async (name) => {
  if (process.env.CAPTURE_DIR)
    await page.screenshot({
      path: process.env.CAPTURE_DIR + "/" + name + ".png",
    });
};
const wait = async (selector) => {
  await page
    .locator(selector + ",.error")
    .first()
    .waitFor({ timeout: 145000 });
  if (await page.locator(".error").count())
    throw Error(await page.locator(".error").first().innerText());
};
const mode = async (name) =>
  page.locator(".modes").getByRole("button", { name, exact: true }).click();
const program = () =>
  page
    .locator(".evidence code")
    .filter({ hasText: "root = Workspace(" })
    .textContent();
try {
  page.setDefaultTimeout(12000);
  await page.goto("http://127.0.0.1:" + Number(process.env.PORT || 3000), {
    timeout: 90000,
  });
  await page
    .locator("textarea")
    .fill(
      "Build a 45 minute watchlist of public YouTube tutorials for making fresh pasta at home.",
    );
  await page.locator("form .primary").click();
  await wait(".quote");
  const [response] = await Promise.all([
    page.waitForResponse((r) => r.url().endsWith("/api/workspace"), {
      timeout: 140000,
    }),
    page.getByRole("button", { name: "Run for $0", exact: true }).click(),
  ]);
  await wait(".desk");
  const result = await response.json();
  assert.equal(result.adapted, false);
  assert.equal(result.cost, 0);
  assert.equal(result.minutes, 45);
  assert.equal(await page.getByRole("slider").inputValue(), "45");
  console.log("Generated view", await program(), result.rows.length, "rows");
  await shot("watchlist");
  const selected = page.locator(".queued");
  if ((await selected.count()) < 2) await page.getByRole("slider").press("End");
  assert.ok((await selected.count()) > 0);
  if ((await selected.count()) > 1)
    await page.getByLabel("Move item 2 up").click();
  const ids = await selected.allTextContents();
  await page.getByText("Describe a view", { exact: true }).click();
  const prompt = page.getByLabel("Describe a different view");
  await prompt.fill(
    "Rank the results by views using a bar chart and compare their likes and views in a table. Remove the time limit.",
  );
  await prompt.press("Enter");
  await wait(".bars");
  await page.locator(".comparison").waitFor();
  assert.deepEqual(await selected.allTextContents(), ids);
  assert.equal(await page.getByRole("slider").count(), 0);
  console.log("Regenerated view", await program());
  assert.ok(
    (
      await page
        .getByLabel("Chart measure")
        .locator("option:checked")
        .innerText()
    )
      .toLowerCase()
      .includes("views"),
  );
  await page.mouse.move(2, 2);
  await prompt.blur();
  await page.setViewportSize({ width: 1440, height: 1470 });
  await shot("comparison");
  await page.setViewportSize({ width: 390, height: 844 });
  assert.ok(
    await page.evaluate(() => document.documentElement.scrollWidth <= 390),
  );
  await page.locator(".modes").scrollIntoViewIfNeeded();
  await shot("mobile-comparison");
  await page.getByRole("button", { name: "Selected only" }).press("Enter");
  assert.equal(await page.locator("tbody tr").count(), ids.length);
  await mode("Edit");
  const cell = page.locator(".editor textarea").first();
  await cell.focus();
  const before = await cell.inputValue();
  await cell.fill("Working copy");
  await cell.press("Enter");
  await page.getByRole("button", { name: "Undo edit" }).press("Enter");
  assert.equal(await cell.inputValue(), before);
  await cell.fill("Working copy");
  await cell.press("Enter");
  await mode("List");
  assert.ok(
    (await selected.allTextContents()).some((x) => x.includes("Working copy")),
  );
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Export CSV" }).click(),
  ]);
  assert.match(await readFile(await download.path(), "utf8"), /Working copy/);
  assert.ok(!result.sourceJSON.includes("Working copy"));
  assert.ok(
    await page.evaluate(() => document.documentElement.scrollWidth <= 390),
  );
  assert.deepEqual(actions, ["plan", "approve", "view"]);
  assert.deepEqual(errors, []);
  console.log(
    "PASS",
    actions,
    "retained",
    ids.length,
    "selections and exported the edited copy",
  );
} catch (e) {
  console.log("Errors", errors, "actions", actions);
  await shot("failed");
  throw e;
} finally {
  await browser.close();
}
