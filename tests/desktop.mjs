// Exercise two independent OpenUI sessions with no real provider requests.
import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || "msedge",
});
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
  });
  const errors = [],
    calls = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.route("**/recent-apps*", (r) => r.fulfill({ json: [] }));
  await page.route("**/catalog-preview", (r) => r.fulfill({ json: [] }));
  await page.route("**/api/workspace", (route) => {
    const { action, goal, token } = route.request().postDataJSON();
    calls.push(action);
    if (action === "list")
      return route.fulfill({
        json: [
          {
            appId: "example",
            name: "Saved Atlas",
            savedAt: Date.now(),
            version: 1,
            receipts: [],
          },
        ],
      });
    if (action === "plan")
      return route.fulfill({
        json: {
          title: goal,
          icon:
            goal === "Beacon"
              ? {
                  subject: "🔭",
                  base: "#7246df",
                  accent: "#85dafa",
                  finish: "glass",
                  shape: "gem",
                  motion: "pulse",
                }
              : undefined,
          token: goal,
          id: goal,
          step: 1,
          source: "Test",
          price: 0,
          attempts: [],
          rejected: [],
          input: {},
        },
      });
    assert.equal(action, "approve");
    return route.fulfill({
      json: {
        rows: Array.from({ length: 15 }, (_, i) => ({
          title: token + " " + i,
          id: String(i),
          byline: "",
          views: i,
        })),
        program: 'root = Workspace([Filters(), Results("f1"), Shortlist()])',
        cost: 0,
        minutes: null,
        fetchedAt: Date.now(),
      },
    });
  });
  await page.goto(
    process.env.LIVE_URL || "http://127.0.0.1:" + (process.env.PORT || 3000),
  );
  page.setDefaultTimeout(9000);
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  const active = page.locator("[data-front]");
  const search = active.locator(".filters input");
  async function build(name) {
    await page.getByLabel("Describe your task").fill(name);
    await click("Build my app");
    await click("Run for $0");
    await active.locator(".entry").first().waitFor();
    await search.fill(name + " 1");
    assert.equal(await active.locator(".entry").count(), 6);
    assert.ok(
      await active.evaluate((el) => {
        const results = el.querySelector(".wide");
        window.scrollTo({
          top: document.documentElement.scrollHeight,
          behavior: "instant",
        });
        return (
          results.getBoundingClientRect().bottom <=
          el.querySelector(".switcher").getBoundingClientRect().top
        );
      }),
    );
  }
  await build("Atlas");
  // Open the library immediately, while the old app is flying into the dock.
  await click("Start another task");
  await click("Saved apps");
  await page.getByRole("button", { name: "Open", exact: true }).waitFor();
  assert.equal(await page.locator(".session[hidden] dialog[open]").count(), 0);
  await click("Close saved apps");
  await page.locator(".hero").waitFor();
  await page.getByLabel("Describe your task").fill("Draft");
  assert.equal(
    await page.locator(".dock [data-app] .initial").first().textContent(),
    "A",
  );
  await click("Restore Atlas");
  await search.waitFor();
  assert.equal(await search.inputValue(), "Atlas 1");
  await click("Minimize window");
  await page.locator(".hero").waitFor();
  assert.equal(
    await page.getByLabel("Describe your task").inputValue(),
    "Draft",
  );
  await build("Beacon");
  assert.equal(await page.locator(".dock [data-app]").count(), 2);
  assert.equal(
    await page.locator(".dock [data-app] .pictograph").textContent(),
    "🔭",
  );
  await click("Restore Atlas");
  await active.getByRole("heading", { name: "Atlas" }).waitFor();
  assert.equal(await search.inputValue(), "Atlas 1");
  await page.setViewportSize({ width: 320, height: 680 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await click("Restore Beacon");
  await active.getByRole("heading", { name: "Beacon" }).waitFor();
  assert.equal(await search.inputValue(), "Beacon 1");
  assert.equal(
    await page.locator(".dock [data-app] .pictograph").textContent(),
    "🔭",
  );
  assert.equal(
    await page.evaluate(() =>
      document.getAnimations().some((a) => a.id === "dock-flight"),
    ),
    false,
  );
  await click("Minimize window");
  await page.locator(".hero").waitFor();
  assert.equal(
    await page.evaluate(() => document.documentElement.scrollWidth),
    320,
  );
  await click("Restore Atlas");
  await search.waitFor();
  assert.equal(await search.inputValue(), "Atlas 1");
  assert.deepEqual(calls, ["plan", "approve", "list", "plan", "approve"]);
  assert.deepEqual(errors, []);
  console.log(
    "Passed minimize, draft recovery, two independent apps, narrow dock, reduced motion and no additional requests.",
  );
} finally {
  await browser.close();
}
