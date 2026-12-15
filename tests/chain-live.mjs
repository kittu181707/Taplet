// Opt in to two real free public operations and live OpenUI requests.
import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || "msedge",
  headless: true,
});
try {
  const page = await browser.newPage({
    viewport: { width: 1360, height: 940 },
  });
  page.setDefaultTimeout(12000);
  const actions = [],
    errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("request", (r) => {
    if (r.url().endsWith("/api/workspace"))
      actions.push(r.postDataJSON().action);
  });
  const goal =
    process.argv[2] ||
    "Find product categories for yoga mats, then look up the full details and subcategories for a category I select by its slug.";
  await page.goto("http://127.0.0.1:" + Number(process.env.PORT || 3000));
  const wait = async (selector) => {
    await page
      .locator(selector + ",.error:visible")
      .first()
      .waitFor({ timeout: 125000 });
    if (await page.locator(".error:visible").count())
      throw Error(await page.locator(".error:visible").first().innerText());
  };
  async function send(button) {
    const [response] = await Promise.all([
      page.waitForResponse((r) => r.url().endsWith("/api/workspace"), {
        timeout: 125000,
      }),
      button.click(),
    ]);
    const data = await response.json();
    if (!response.ok()) throw Error(data.error);
    return data;
  }
  const capture = async (name) => {
    if (process.env.CAPTURE_CHAIN)
      await page.screenshot({
        path: process.env.CAPTURE_CHAIN + name + ".png",
      });
  };
  await page.locator("form textarea").fill(goal);
  let quote = await send(page.locator("form .primary"));
  assert.ok(quote.remaining, "Expected a follow-up goal");
  const sources = [];
  for (let i = 1; i <= 2; i++) {
    await wait(".quote");
    assert.equal(quote.step, i);
    assert.equal(quote.price, 0);
    sources.push(quote.source);
    console.log("Step", i, quote.source, quote.origin?.bindings ?? []);
    const result = await send(
      page.getByRole("button", { name: "Run for $0", exact: true }),
    );
    const current = page.locator('[data-step="' + i + '"]');
    await wait('[data-step="' + i + '"] .desk aside');
    assert.ok(result.rows.length);
    assert.equal(result.cost, 0);
    console.log(
      result.rows.length,
      "records, $" + result.cost,
      result.program,
      "fallback",
      result.adapted,
    );
    assert.equal(result.adapted, false);
    assert.match(result.program, /Workspace\(/);
    await capture("result" + i);
    if (i === 1) {
      const select = current.locator(".handoff select");
      await select.selectOption({
        index: Math.min(1, (await select.locator("option").count()) - 1),
      });
      const selectedId = await select.inputValue();
      const row = result.rows.find((r) => r.id === selectedId);
      const parent = quote.id;
      quote = await send(
        current.getByRole("button", { name: "Find next tool" }),
      );
      assert.equal(quote.origin.parent, parent);
      assert.equal(quote.origin.row, row.id);
      assert.equal(quote.origin.title, row.title);
      for (const b of quote.origin.bindings) {
        const actual = b.to.split(".").reduce((v, k) => v[k], quote.input);
        assert.equal(actual, row.fields?.[b.from] ?? row[b.from]);
      }
      await wait(".quote .origin");
      await capture("quote");
    }
  }
  assert.notEqual(...sources);
  await page.reload();
  await wait('[data-step="2"] .desk aside');
  await page.locator(".progress button").first().click();
  await wait('[data-step="1"] .desk aside');
  await page.setViewportSize({ width: 390, height: 844 });
  await capture("mobile");
  assert.ok(
    await page.evaluate(() => document.documentElement.scrollWidth <= 390),
  );
  assert.deepEqual(actions, [
    "plan",
    "approve",
    "next",
    "approve",
    "restore",
    "restore",
  ]);
  assert.deepEqual(errors, []);
  console.log("Passed live transfer, layouts, refresh, history and mobile.");
} finally {
  await browser.close();
}
