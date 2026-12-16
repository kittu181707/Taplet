// Run on a separate local production server started with --require ./tests/outage.cjs
import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || "msedge",
  headless: true,
});
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  page.setDefaultTimeout(35000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("http://127.0.0.1:" + Number(process.env.PORT || 3212));
  const button = (name) => page.getByRole("button", { name, exact: true });
  const submit = async (name, action) => {
    const [r] = await Promise.all([
      page.waitForResponse(
        (r) =>
          r.url().endsWith("/api/workspace") &&
          r.request().postDataJSON().action === action,
        { timeout: 90000 },
      ),
      button(name).click(),
    ]);
    const data = await r.json();
    if (!r.ok() && !data.guided) throw Error(data.error);
    return data;
  };
  const shot = async (name) => {
    if (process.env.CAPTURE_DIR)
      await page.screenshot({
        path: process.env.CAPTURE_DIR + "/" + name + ".png",
        fullPage: true,
      });
    assert.ok(
      await page.evaluate(() => document.documentElement.scrollWidth <= 390),
    );
  };
  await page.getByLabel("Tool pricing").selectOption("free");
  await page
    .getByLabel("Describe your task")
    .fill("Find US Census variables about commuting.");
  const denied = await submit("Build my app", "plan");
  assert.equal(denied.guided, true);
  await page.getByLabel("Tool search").fill("US Census explore variables");
  const g = await submit("Find tools", "guide");
  console.log(
    "Guided choices",
    g.options.map((o) => o.name),
  );
  await page
    .locator(".option")
    .filter({ hasText: /explore variables/i })
    .first()
    .click();
  await page
    .locator(".input-fields label")
    .filter({ hasText: /keyword/i })
    .locator("input")
    .fill("commuting");
  await shot("guided");
  const q = await submit("Review fresh quote", "plan");
  assert.equal(q.price, 0);
  assert.equal(q.input.queryParams.keyword, "commuting");
  const r = await submit("Run for $0", "approve");
  assert.equal(r.cost, 0);
  assert.ok(r.rows.length);
  assert.equal(r.adapted, true);
  await page.locator(".desk aside").waitFor();
  await shot("guided-result");
  assert.deepEqual(errors, []);
  console.log(
    "Passed real guided run during simulated throttling",
    r.rows.length,
    r.program,
  );
} finally {
  await browser.close();
}
