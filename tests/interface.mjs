// Exercise the responsive shell, guided choices and a successful OpenUI
// redesign without fetching provider data or spending any credits.
import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { fallback, profile } from "../lib/layout.ts";
const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || "msedge",
});
try {
  const p = await browser.newPage({
    viewport: { width: 390, height: 844 },
    reducedMotion: "reduce",
  });
  const errors = [],
    calls = [];
  p.on("pageerror", (e) => errors.push(e.message));
  const rows = [4, 3, 1, 5, 2].map((n, i) => ({
    id: String(i),
    title: "Item " + n,
    byline: "",
    fields: { delta: n - 3, recorded: "2026-11-0" + n },
  }));
  const result = {
    ...fallback(profile(rows)),
    cost: 0,
    rows,
    fetchedAt: Date.now(),
    viewToken: "test",
  };
  const program =
    'root = Workspace([Filters(), QuickPicks("f2"), Timeline("f2"), Shortlist()])';
  await p.route("**/api/workspace", (route) => {
    const body = route.request().postDataJSON();
    calls.push(body);
    if (body.action === "plan" && !body.selection)
      return route.fulfill({
        status: 422,
        json: { guided: true, error: "Use guided search" },
      });
    if (body.action === "guide")
      return route.fulfill({
        json: {
          options: [
            {
              key: "a",
              name: "Look up items",
              price: 0,
              summary: "Public data",
              parameters: [
                {
                  key: "sort",
                  section: "body",
                  kind: "string",
                  choices: ["Newer", "Older"],
                },
                { key: "show", section: "body", kind: "boolean" },
              ],
            },
          ],
        },
      });
    if (body.action === "plan")
      return route.fulfill({
        json: {
          id: "step",
          step: 1,
          price: 0,
          title: "Review items",
          source: "Items",
          provider: "Test",
          token: "dummy",
          input: body.selection.input,
          attempts: [],
          rejected: [],
        },
      });
    if (body.action === "view")
      return route.fulfill({ json: { program, minutes: null } });
    return route.fulfill({ json: result });
  });
  p.setDefaultTimeout(8000);
  await p.goto("http://127.0.0.1:" + (process.env.PORT || 3000));
  const click = (name) => p.getByRole("button", { name, exact: true }).click();
  const fits = async () =>
    assert.equal(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      true,
    );
  await p.getByLabel("Describe your task").fill("Build a watchlist");
  await fits();
  assert.equal(
    await p
      .locator(".hero h1")
      .evaluate((h) => getComputedStyle(h).animationName),
    "none",
  );
  await click("Build my app");
  await click("Find tools");
  await p.locator(".option").click();
  await click("Newer");
  await click("Off");
  await fits();
  await click("Review fresh quote");
  await p.locator(".quote").waitFor();
  assert.deepEqual(calls.at(-1).selection.input, {
    body: { sort: "Newer", show: false },
  });
  await click("Run for $0");
  await click("Highest 3");
  assert.equal(await p.locator(".queued").count(), 3);
  await p.getByText("Describe a view", { exact: true }).click();
  const prompt = p.getByLabel("Describe a different view");
  await prompt.fill("Show the latest records first");
  await click("Update view");
  await click("Earliest 3");
  assert.match(await p.locator(".queued").first().innerText(), /Item 1/);
  await click("Undo picks");
  assert.match(await p.locator(".queued").first().innerText(), /Item 5/);
  await click("Previous view");
  assert.equal(await p.getByLabel("Shortlist measure").inputValue(), "f1");
  for (const width of [320, 390, 768, 1024, 1440]) {
    await p.setViewportSize({ width, height: 850 });
    await fits();
  }
  assert.deepEqual(
    calls.map((c) => c.action),
    ["plan", "guide", "plan", "approve", "view"],
  );
  assert.deepEqual(errors, []);
  console.log(
    "Passed reduced motion, guided input types, fallback and regenerated OpenUI actions, undo and responsive sizes.",
  );
} finally {
  await browser.close();
}
