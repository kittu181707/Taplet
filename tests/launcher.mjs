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
    await page.route("**/api/**", (route) => {
      const body = route.request().postDataJSON();
      requests.push(body);
      if (body.action === "list") return route.fulfill({ json: [] });
      if (body.action === "guide" && body.query === "image to data") return;
      if (body.action === "guide")
        return route.fulfill({
          json: {
            options: [
              {
                key: "a".repeat(64),
                name: "Item search",
                price: 0,
                summary: "Look up items",
                parameters: [],
              },
            ],
          },
        });
      if (body.action === "plan" && body.selection)
        return route.fulfill({
          json: {
            id: "step",
            title: "Item search",
            source: "Catalog",
            provider: "Fixture",
            token: "test",
            price: 0,
            step: 1,
            input: {},
            attempts: [],
            rejected: [],
          },
        });
      // Hold the search locally for the cancellation and motion checks.
      if (body.action !== "plan") return route.abort();
    });
    await page.addInitScript(() => {
      window.pulses = [];
      Object.defineProperty(navigator, "vibrate", {
        value: (n) => {
          window.pulses.push(n);
          return true;
        },
      });
    });
    await page.goto(
      process.env.LIVE_URL || "http://127.0.0.1:" + (process.env.PORT || 3000),
    );
    const input = page.getByLabel("Describe your task");
    const brand = page.locator(".brand");
    const product = await page.evaluate(
      () => document.querySelector('meta[name="application-name"]').content,
    );
    assert.equal(product, "Taplet");
    assert.equal(await brand.getAttribute("aria-label"), product + " home");
    const press = (loc) => (touch ? loc.tap() : loc.click());
    await input.waitFor();
    const button = (name) => page.getByRole("button", { name, exact: true });
    const free = page.getByLabel("Free tools only");
    const fits = async () =>
      assert.equal(
        await page.evaluate(() => document.documentElement.scrollWidth),
        page.viewportSize().width,
      );
    await page.getByRole("heading", { name: /An app in a tap/ }).waitFor();
    assert.equal(
      await page.evaluate(
        () => getComputedStyle(document.documentElement).colorScheme,
      ),
      "light",
    );
    assert.equal(await page.locator("canvas").count(), 0);
    assert.equal(
      await page.evaluate(() =>
        document
          .getAnimations()
          .some((a) => a.effect.getTiming().iterations === Infinity),
      ),
      false,
    );
    await fits();
    assert.equal(await page.locator(".recents").count(), 0);
    assert.equal(
      await page.locator(".workspace-actions .action-card").count(),
      5,
    );
    assert.equal(await page.getByText("Find by format").count(), 0);
    await press(button("Run history"));
    await page.getByText("No runs this session").waitFor();
    assert.deepEqual(
      await page.evaluate(() => window.pulses),
      touch ? [8] : [],
    );
    await press(button("Start a task"));
    assert.equal(
      await input.evaluate((el) => document.activeElement === el),
      true,
    );
    await press(button("Build my app"));
    await page
      .getByRole("alert")
      .filter({ hasText: /Describe your task/ })
      .waitFor();
    await press(button("Describe a task"));
    assert.equal(
      await input.evaluate((el) => document.activeElement === el),
      true,
    );
    assert.deepEqual(requests, []);
    const saved = button("Saved apps");
    await press(saved);
    await page.getByRole("heading", { name: "No saved apps yet" }).waitFor();
    await press(button("Close saved apps"));
    await fits();
    await input.fill("My own request");
    await press(brand);
    // The caption, prompt, and empty row space must not toggle the price filter.
    for (const expected of [false, true]) {
      await press(page.locator(".price-filter > span"));
      assert.equal(await free.isChecked(), expected);
      await press(input);
      assert.equal(await free.isChecked(), expected);
      const price = await page.locator(".price-filter").boundingBox();
      const mic = await page.locator(".dictate").boundingBox();
      const x = (price.x + price.width + mic.x) / 2;
      const y = price.y + price.height / 2;
      if (touch) await page.touchscreen.tap(x, y);
      else await page.mouse.click(x, y);
      assert.equal(await free.isChecked(), expected);
      await press(free);
      assert.equal(await free.isChecked(), !expected);
    }
    await free.press("Space");
    assert.ok(await free.isChecked());
    await press(button("Explore tools"));
    const query = page.getByLabel("Tool search");
    await query.waitFor();

    await fits();
    assert.equal(await query.inputValue(), "");
    await press(button("Go back"));
    assert.equal(await input.inputValue(), "My own request");
    assert.deepEqual(
      requests.map((r) => r.action),
      ["list"],
    );
    requests.length = 0;
    await press(button("Search tools"));
    await query.fill("audio to text");
    await press(button("Find tools"));
    await page.locator(".option").waitFor();
    assert.deepEqual(requests, [
      { action: "guide", query: "audio to text", budget: "free" },
    ]);
    await query.fill("image to data");
    const held = page.waitForRequest("**/api/workspace");
    await press(button("Find tools"));
    assert.equal((await held).postDataJSON().query, "image to data");
    await press(button("Cancel search"));
    await press(button("Go back"));
    await press(button("Run history"));
    await press(button("Close run history"));
    assert.equal(await input.inputValue(), "My own request");
    requests.length = 0;
    for (const motion of ["no-preference", "reduce"]) {
      await page.emulateMedia({ reducedMotion: motion });
      const sent = page.waitForRequest("**/api/workspace");
      await press(button("Build my app"));
      assert.equal((await sent).postDataJSON().budget, "free");
      await page.getByText("Finding your tools").waitFor();
      assert.equal(
        await page.locator(".requested-task").textContent(),
        "My own request",
      );
      assert.equal(
        await page
          .locator(".progress-line")
          .evaluate((el) => getComputedStyle(el, "::before").animationName),
        motion === "reduce" ? "none" : "scan",
      );
      await press(button("Cancel"));
      await input.waitFor();
      assert.equal(await input.inputValue(), "My own request");
      assert.ok(await free.isChecked());
    }
    // Start a new catalog lookup without any task description.
    await input.fill("");
    await press(button("Search tools"));
    await query.fill("item lookup");
    await press(button("Find tools"));
    await press(page.locator(".option"));
    await press(button("Review fresh quote"));
    await button("Run for $0").waitFor();
    await fits();
    assert.deepEqual(
      requests.map((r) => r.action),
      ["plan", "plan", "guide", "plan"],
    );
    assert.ok(requests.every((r) => r.budget === "free"));
    assert.equal(requests.at(-1).goal, "Use item lookup");
    assert.equal(requests.at(-1).selection.query, "item lookup");
    assert.deepEqual(errors, []);
    await page.close();
  }
  console.log(
    "Passed desktop and touch dashboard, switch hit area, direct catalog review, free-only search, cancellation, motion and drafts.",
  );
} finally {
  await browser.close();
}
