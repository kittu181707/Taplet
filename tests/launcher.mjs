import assert from "node:assert/strict";
import { chromium } from "playwright-core";
const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || "msedge",
});
try {
  for (const touch of [false, true]) {
    const page = await browser.newPage({
      viewport: touch
        ? { width: 375, height: 760 }
        : { width: 1366, height: 768 },
      isMobile: touch,
      hasTouch: touch,
    });
    const errors = [],
      requests = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.route("**/api/workspace", (route) => {
      requests.push(route.request().method());
      return route.abort();
    });
    await page.goto(
      process.env.LIVE_URL || "http://127.0.0.1:" + (process.env.PORT || 3000),
    );
    const input = page.getByLabel("Describe your task");
    const brand = page.locator(".brand");
    const icons = page.locator(".dock button");
    const press = (loc) => (touch ? loc.tap() : loc.click());
    await page.locator(".dock button:enabled").first().waitFor();
    await page.waitForTimeout(1200);
    const bounds = () =>
      page.evaluate(() => [
        scrollX,
        scrollY,
        document.documentElement.scrollWidth - innerWidth,
        document.querySelector("form").getBoundingClientRect().top,
      ]);
    assert.equal(
      await page
        .locator("body")
        .evaluate((b) => getComputedStyle(b).backgroundColor),
      "rgb(0, 0, 0)",
    );
    assert.equal(await page.locator(".dock .tile svg").count(), 7);
    const before = await bounds();
    assert.equal(before[2], 0);
    await press(brand);
    assert.equal(
      await page.evaluate(() => document.activeElement.tagName === "TEXTAREA"),
      false,
    );
    assert.equal(await brand.locator(".embers").count(), 1);
    await page.waitForTimeout(900);
    assert.deepEqual(await bounds(), before);
    if (!touch) {
      await page.getByRole("button", { name: "Check the weather" }).hover();
      assert.match(await input.getAttribute("placeholder"), /Lisbon/);
      assert.equal(await input.inputValue(), "");
      await page.mouse.move(0, 0);
      for (const icon of await icons.all()) {
        await icon.hover();
        assert.equal(
          await input.evaluate((el) => el.scrollHeight <= el.clientHeight),
          true,
        );
      }
      await page.mouse.move(0, 0);
    }
    await input.fill("My own request");
    await press(brand);
    assert.equal(await input.inputValue(), "My own request");
    const choices = new Set();
    for (let i = 0; i < (await icons.count()); i++) {
      await press(icons.nth(i));
      choices.add(await input.inputValue());
      assert.equal(await icons.nth(i).getAttribute("aria-pressed"), "true");
    }
    assert.equal(choices.size, 7);
    await press(icons.last());
    assert.equal(await input.inputValue(), "My own request");
    assert.deepEqual(await bounds(), before);
    assert.deepEqual(requests, []);
    assert.deepEqual(errors, []);
    await page.close();
  }
  console.log(
    "Passed desktop and touch launcher, stable brand click, dock previews and draft restore without API calls.",
  );
} finally {
  await browser.close();
}
