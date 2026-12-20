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
    let previews = 0;
    await page.route("**/recent-apps*", (r) => r.fulfill({ json: [] }));
    await page.route("**/catalog-preview", (route) => {
      previews++;
      return route.fulfill({
        json: [
          { category: "Waveforms", provider: "Test", name: "audio to text" },
          {
            category: "Graphics",
            provider: "Fixture",
            name: "Render vectors",
          },
        ],
      });
    });
    await page.route("**/api/**", (route) => {
      const body = route.request().postDataJSON();
      if (body.action === "usage")
        return route.fulfill({ json: { available: 1.37 } });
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
      await page.locator(".workspace-actions .empty-print[data-slot]").count(),
      5,
    );
    assert.equal(await page.getByText("Find by format").count(), 0);
    await press(button("Account"));
    await page.getByText("No runs this session").waitFor();
    await page.getByText("$1.37", { exact: true }).waitFor();
    await page.getByText(/share the Monid wallet/).waitFor();
    assert.deepEqual(
      await page.evaluate(() => window.pulses),
      touch ? [8] : [],
    );
    assert.equal(await page.getByText("How it works").count(), 0);
    assert.equal(await brand.textContent(), "Taplet");
    await press(button("Start a task"));
    assert.equal(
      await input.evaluate((el) => document.activeElement === el),
      true,
    );
    const build = button("Build my app");
    assert.equal(await build.isDisabled(), true);
    const top = await input.evaluate((el) => el.offsetTop);
    await input.press("Enter");
    await input.fill("   a ");
    assert.equal(await build.isDisabled(), true);
    await input.press("Enter");
    assert.equal(await page.locator(".composer").getByRole("alert").count(), 0);
    assert.equal(await input.evaluate((el) => el.offsetTop), top);
    await input.fill("test");
    assert.equal(await build.isEnabled(), true);
    await input.fill("");
    assert.equal(previews, 1);
    assert.equal(await page.locator(".workspace-actions button").count(), 0);
    assert.equal(await page.getByText("Your apps will appear here").count(), 0);
    assert.deepEqual(requests, []);
    const saved = button("Saved apps");
    await press(saved);
    await page.getByRole("heading", { name: "No saved apps yet" }).waitFor();
    await press(button("Close saved apps"));
    await fits();
    await input.fill("My own request");
    await press(brand);
    assert.equal(await free.count(), 0);
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollHeight),
      page.viewportSize().height,
    );
    const center = page.locator(".wheel-print.create[data-slot]");
    if (touch) {
      const client = await page.context().newCDPSession(page);
      const deck = await page.locator(".workspace-actions").boundingBox();
      assert.ok(deck.height > 0);
      const x = deck.x + deck.width / 2;
      const y = deck.y + deck.height / 2;
      for (const dir of [1, -1]) {
        for (const [type, dx] of [
          ["touchStart", 0],
          ["touchMove", dir * 78],
          ["touchEnd", null],
        ]) {
          // Space gesture samples so Chromium sees a swipe rather than a zero-duration fling.
          await page.waitForTimeout(95);
          await client.send("Input.dispatchTouchEvent", {
            type,
            touchPoints: dx === null ? [] : [{ x: x + dx, y }],
          });
        }
        await page
          .locator(
            dir > 0 ? '.create[data-slot="1"]' : '.create[data-slot="0"]',
          )
          .waitFor();
      }
      assert.equal(await page.evaluate(() => window.scrollY), 0);
    }
    if (!touch) {
      await page.mouse.move(70, 150);
      await page.locator(".plane-cursor:visible").waitFor();
      await page.mouse.wheel(0, 110);
      await page.locator('.create[data-slot="1"]').waitFor();
      await page.waitForTimeout(580);
      await page.mouse.wheel(0, -120);
      await page.locator('.create[data-slot="0"]').waitFor();
      await page.waitForTimeout(500);
      // High-resolution trackpads emit an entire train of inertial events.
      for (const direction of [1, -1]) {
        await page.evaluate(async (sign) => {
          for (const delta of [6, 11, 24, 98, 122, 103, 66, 34, 13, 4, 1]) {
            document.body.dispatchEvent(
              new WheelEvent("wheel", {
                bubbles: true,
                deltaY: sign * delta,
              }),
            );
            await new Promise(requestAnimationFrame);
          }
        }, direction);
        // The accumulated 482px gesture advances four slots (120px per slot).
        await page
          .locator(".workspace-actions[data-turning]")
          .waitFor({ state: "hidden" });
        assert.equal(
          await center.getAttribute("data-slot"),
          direction > 0 ? "-1" : "0",
        );
      }
      await page.mouse.move(683, 608);
      await page.mouse.wheel(0, 110);
      await page.locator('.create[data-slot="1"]').waitFor();
      await press(button("Next card"));
      await page.locator('.create[data-slot="0"]').waitFor();
      assert.equal(await page.evaluate(() => window.scrollY), 0);
    }
    await press(button("Search tools"));
    const query = page.getByLabel("Tool search");
    await query.waitFor();
    if (touch)
      assert.equal(
        await query.evaluate((el) => el === document.activeElement),
        false,
      );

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
    await page.getByLabel("Filter tools by category").selectOption("Waveforms");
    assert.equal(previews, 1);
    assert.equal(await page.locator(".recommendations button").count(), 1);
    await press(button("Search for audio to text"));
    await page.locator(".option").waitFor();
    await press(page.locator(".price-filter > span"));
    assert.equal(await free.isChecked(), false);
    await press(free);
    await page.locator(".option").waitFor();
    assert.deepEqual(requests, [
      { action: "guide", query: "audio to text", budget: "all" },
      { action: "guide", query: "audio to text", budget: "free" },
    ]);
    await query.fill("image to data");
    const held = page.waitForRequest("**/api/workspace");
    await press(button("Find tools"));
    assert.equal((await held).postDataJSON().query, "image to data");
    await page.locator(".catalog-pending .search-lens").waitFor();
    await press(button("Cancel search"));
    await press(button("Go back"));
    await press(button("Account"));
    await press(button("Close account"));
    assert.equal(await input.inputValue(), "My own request");
    requests.length = 0;
    for (const motion of ["no-preference", "reduce"]) {
      await page.emulateMedia({ reducedMotion: motion });
      if (motion === "reduce") {
        await page.locator(".plane-cursor").waitFor({ state: "hidden" });
        assert.equal(
          await page
            .locator(".brand .taplet-eyes")
            .first()
            .evaluate((el) => getComputedStyle(el).animationName),
          "none",
        );
      }
      const sent = page.waitForRequest("**/api/workspace");
      await press(button("Build my app"));
      assert.equal((await sent).postDataJSON().budget, "all");
      await page.getByText("Finding your tools").waitFor();
      const lens = page.locator(".loading .search-lens");
      await lens.waitFor();
      assert.equal(
        await lens.evaluate((el) => getComputedStyle(el).animationName),
        motion === "reduce" ? "none" : "inspect-prints",
      );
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
      assert.equal(await free.count(), 0);
    }
    // Start a new catalog lookup without any task description.
    await input.fill("");
    await press(button("Search tools"));
    await query.fill("item lookup");
    await press(button("Find tools"));
    await press(free);
    await press(page.locator(".option"));
    // An operation with no inputs goes straight to its quote, never to execution.
    await button("Run for $0").waitFor();
    assert.deepEqual(requests.at(-1).selection.input, {});
    await fits();
    assert.deepEqual(
      requests.map((r) => r.action),
      ["plan", "plan", "guide", "guide", "plan"],
    );
    assert.deepEqual(
      requests.map((r) => r.budget),
      ["all", "all", "all", "free", "free"],
    );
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
