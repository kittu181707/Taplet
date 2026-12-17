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
    const button = (name) => page.getByRole("button", { name, exact: true });
    const free = page.getByLabel("Free tools only");
    const fits = async () =>
      assert.equal(
        await page.evaluate(() => document.documentElement.scrollWidth),
        page.viewportSize().width,
      );
    await page.getByRole("heading", { name: "App in a tap." }).waitFor();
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
    await page.locator(".deck").evaluate(async (root) => {
      await Promise.all(
        root
          .getAnimations({ subtree: true })
          .map((a) => a.finished.catch(() => {})),
      );
    });
    assert.equal(await page.locator(".case").count(), 3);
    // Each overlapping card must be reachable at its center, including on touch.
    assert.ok(
      await page.locator(".case").evaluateAll((cards) =>
        cards.every((card) => {
          const box = card.getBoundingClientRect();
          return card.contains(
            document.elementFromPoint(
              box.x + box.width / 2,
              box.y + box.height / 2,
            ),
          );
        }),
      ),
    );
    const saved = button("Open saved apps");
    await press(saved);
    await page.getByRole("heading", { name: "No saved apps yet" }).waitFor();
    await press(button("Close saved apps"));
    await fits();
    await input.fill("My own request");
    await press(brand);
    await press(free);
    await press(button("Browse tools"));
    const query = page.getByLabel("Tool search");
    await query.waitFor();
    await page.locator(".finder .catalog").waitFor();
    await fits();
    assert.equal(await query.inputValue(), "");
    await press(button("Go back"));
    assert.equal(await input.inputValue(), "My own request");
    assert.deepEqual(
      requests.map((r) => r.action),
      ["list"],
    );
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
    await press(button("Browse tools"));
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
    "Passed desktop and touch card controls, direct catalog review, free-only search, cancellation, motion and drafts.",
  );
} finally {
  await browser.close();
}
