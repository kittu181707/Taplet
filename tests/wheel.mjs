import assert from "node:assert/strict";
import { chromium } from "playwright-core";
const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || "msedge",
});
try {
  const page = await browser.newPage({
    viewport: { width: 1366, height: 768 },
  });
  const titles = [
    "Voice notes",
    "Monthly report",
    "Clip editor",
    "Travel expenses",
    "Image cleanup",
  ];
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.setDefaultTimeout(8000);
  const calls = [];
  let shared = true;
  await page.route("**/recent-apps?scope=home", (r) =>
    r.fulfill({
      json: shared
        ? titles.map((title) => ({ title, provider: "Test", source: title }))
        : [],
    }),
  );
  await page.route("**/catalog-preview", (r) => r.fulfill({ json: [] }));
  await page.route("**/api/**", (r) => {
    calls.push(r.request().url());
    return r.abort();
  });
  await page.route("**/recent-apps", (r) =>
    r.fulfill({
      json: shared
        ? []
        : titles.map((name, i) => ({
            name,
            appId: "fixture" + i,
            version: 1,
          })),
    }),
  );
  await page.goto(
    process.env.LIVE_URL || "http://127.0.0.1:" + (process.env.PORT || 3000),
  );
  const deck = page.locator(".workspace-actions");
  const center = deck.locator('[data-slot="0"] .dock-label');
  await center.waitFor();
  const check = async (name) => {
    await page.waitForFunction(
      (name) =>
        !document.querySelector(".workspace-actions[data-turning]") &&
        document.querySelector('.workspace-actions [data-slot="0"] .dock-label')
          ?.textContent === name,
      name,
    );
    assert.equal(await deck.locator(".action-card").count(), 5);
    assert.equal(await page.evaluate(() => window.scrollY), 0);
  };
  await check(titles[0]);
  await deck.getByRole("button", { name: "Start Voice notes" }).waitFor();
  const shot = async (name) => {
    if (process.env.CAPTURE_DIR)
      await page.screenshot({
        path: process.env.CAPTURE_DIR + "/" + name + ".png",
      });
  };
  await page.waitForTimeout(450);
  await shot("deckDesktop");
  await center.hover();
  for (const index of [2, 4, 3, 1, 0]) {
    await page.mouse.wheel(0, 115);
    await check(titles[index]);
  }
  await page.mouse.wheel(0, 100);
  await page.waitForTimeout(65);
  await page.mouse.wheel(0, -100);
  await page.waitForTimeout(350);
  await check(titles[0]);
  const bounds = await center.boundingBox();
  const x = bounds.x + 12,
    y = bounds.y + 6;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x - 94, y, { steps: 5 });
  assert.equal(await deck.getAttribute("data-turning"), "");
  await page.mouse.up();
  await check(titles[1]);
  await page.getByRole("button", { name: "Previous card" }).click();
  await check(titles[0]);
  for (const [width, height] of [
    [390, 844],
    [320, 568],
    [844, 390],
    [1024, 768],
  ]) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(220);
    await shot("deck" + width);
    assert.ok(
      await center.evaluate((el) => {
        const r = el.getBoundingClientRect();
        return (
          r.top >= 0 &&
          r.bottom <= innerHeight &&
          document.documentElement.scrollHeight <= innerHeight
        );
      }),
      "Visible active app name at " + width,
    );
  }
  // Older browsers may have only one shortcut even with a populated library.
  shared = false;
  await page.evaluate(
    (name) =>
      sessionStorage.setItem(
        "cinderkit-recent-dock-v1",
        JSON.stringify([{ name, appId: "fixture3", version: 1 }]),
      ),
    titles[3],
  );
  await page.reload();
  await deck.locator(".action-card").nth(4).waitFor();
  await check(titles[3]);
  assert.equal(
    await deck.getByRole("button", { name: "Reopen Travel expenses" }).count(),
    1,
  );
  assert.deepEqual(calls, []);
  assert.deepEqual(errors, []);
  console.log(
    "Passed five saved cards without local history, full rotation over cards, reversal, drag, navigation and viewport checks.",
  );
} finally {
  await browser.close();
}
