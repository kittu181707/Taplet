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
    const product = await page.evaluate(
      () => document.querySelector('meta[name="application-name"]').content,
    );
    assert.equal(await brand.getAttribute("aria-label"), product + " home");
    assert.equal(
      await brand.locator("small").innerText(),
      "Burn the subscription",
    );
    const press = (loc) => (touch ? loc.tap() : loc.click());
    await input.waitFor();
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
    assert.equal(
      await page.getByRole("group", { name: "Recent apps" }).count(),
      0,
    );
    const headline = await page
      .locator(".hero h1")
      .evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
    assert.ok(headline <= (touch ? 38 : 60));
    await page.locator(".landscape[data-ready]").waitFor();
    const frames = () =>
      page.locator(".landscape, .flame canvas").evaluateAll((nodes) =>
        nodes.map((node) => {
          // Read a thumbnail so repeated pixel checks don't force the live
          // animation canvas into software rendering.
          const copy = new OffscreenCanvas(96, 64);
          const ctx = copy.getContext("2d", { willReadFrequently: true });
          ctx.drawImage(node, 0, 0, copy.width, copy.height);
          const data = ctx.getImageData(0, 0, copy.width, copy.height).data;
          let sum = 0;
          for (let i = 0; i < data.length; i += 4)
            sum += data[i] + data[i + 1] + data[i + 2];
          return sum;
        }),
      );
    const snapshot = await frames();
    assert.equal(snapshot.length, 2);
    await page.waitForTimeout(240);
    (await frames()).forEach((sum, i) => assert.notEqual(sum, snapshot[i]));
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
    await input.fill("My own request");
    await press(brand);
    assert.equal(await input.inputValue(), "My own request");
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.waitForTimeout(900);
    const still = await frames();
    await page.waitForTimeout(120);
    assert.deepEqual(await frames(), still);
    assert.equal(
      await page.getByRole("group", { name: "Recent apps" }).count(),
      0,
    );
    assert.deepEqual(requests, []);
    assert.deepEqual(errors, []);
    await page.close();
  }
  console.log(
    "Passed desktop and touch launcher, empty recent dock, and draft retention without API calls.",
  );
} finally {
  await browser.close();
}
