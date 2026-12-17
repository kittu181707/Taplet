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
    assert.ok(headline >= (touch ? 40 : 72));
    assert.equal(await page.locator(".hero h1").textContent(), "App in a tap.");
    assert.equal(await page.locator(".key-stack > span").count(), 3);
    assert.equal(await page.locator("canvas").count(), 0);
    const animations = (selector) =>
      page.locator(selector).evaluate((node) =>
        node
          .getAnimations({ subtree: true })
          .filter((a) => a.playState === "running")
          .map((a) => a.animationName),
      );
    assert.ok((await animations(".key-stack")).includes("suspend"));
    assert.ok((await animations(".hero h1")).includes("tap-beat"));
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
    await press(page.locator(".return-key"));
    assert.ok(await input.evaluate((e) => e === document.activeElement));
    await input.fill("My own request");
    await press(brand);
    assert.equal(await input.inputValue(), "My own request");
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.waitForTimeout(900);
    assert.deepEqual(await animations(".hero h1"), []);
    assert.equal(
      await page.getByRole("group", { name: "Recent apps" }).count(),
      0,
    );
    assert.deepEqual(requests, []);
    // Hold the search open locally. No tool request can reach the server.
    await page.route("**/api/workspace", () => {});
    for (const motion of ["no-preference", "reduce"]) {
      await page.emulateMedia({ reducedMotion: motion });
      await press(
        motion === "reduce"
          ? page.getByLabel("Build my app")
          : page.locator(".return-key"),
      );
      const search = page.locator('.key-stage[data-state="search"]');
      await search.waitFor();
      await page.getByText("Finding your tools").waitFor();
      assert.equal(
        (await animations(".key-stack")).includes("release-cap"),
        motion === "no-preference",
      );
      assert.equal(
        await page.locator(".requested-task").textContent(),
        "My own request",
      );
      await press(page.getByRole("button", { name: "Cancel", exact: true }));
      await input.waitFor();
      assert.equal(await input.inputValue(), "My own request");
      assert.equal(await search.count(), 0);
    }
    assert.deepEqual(errors, []);
    await page.close();
  }
  console.log(
    "Passed desktop and touch launcher, empty recent dock, search, cancellation, reduced motion and draft retention.",
  );
} finally {
  await browser.close();
}
