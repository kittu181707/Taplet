// Loopback only. Every workspace request is intercepted; no tools execute.
import assert from "node:assert/strict";
import { chromium } from "playwright-core";

const origin = "http://127.0.0.1:" + (process.env.PORT || 3000);
const old = Promise.withResolvers();
const held = Promise.withResolvers();
const calls = [];
const errors = [];
const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || "msedge",
  args: ["--disable-background-networking"],
});
function option(name, key) {
  return { name, key: key.repeat(64), parameters: [], price: 0 };
}
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  page.setDefaultTimeout(11000);
  page.on("pageerror", (e) => errors.push(e.message));
  await page.addInitScript(() => {
    const native = window.fetch.bind(window);
    window.catalogCancelled = [];
    window.fetch = (input, options) => {
      if (input !== "/api/workspace" || !options?.body)
        return native(input, options);
      const payload = JSON.parse(options.body);
      if (payload.action === "guide") {
        options.signal?.addEventListener(
          "abort",
          () => window.catalogCancelled.push(payload.query),
          { once: true },
        );
        // Model a late response that reaches the client despite cancellation.
        if (payload.query === "slow old search")
          return native(input, { ...options, signal: undefined });
      }
      return native(input, options);
    };
  });
  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    if (!url.pathname.startsWith("/api/")) return route.continue();
    const d = route.request().postDataJSON();
    if (d.action === "browse") return route.fulfill({ json: [] });
    if (d.action === "list") return route.fulfill({ json: [] });
    assert.equal(d.action, "guide");
    calls.push(d.query);
    if (d.query === "slow old search") {
      await old.promise;
      return route.fulfill({ json: { options: [option("Old result", "a")] } });
    }
    if (d.query === "cancel this search" || d.query === "leave this search") {
      await held.promise;
      return route.abort().catch(() => {});
    }
    if (d.query === "catalog service outage")
      return route.fulfill({
        status: 503,
        json: { error: "The Monid catalog is temporarily unavailable." },
      });
    if (d.query === "no matching tools")
      return route.fulfill({ json: { options: [] } });
    return route.fulfill({
      json: { options: [option("Current result", "b")] },
    });
  });
  const btn = (name) => page.getByRole("button", { name, exact: true });
  const panel = page.locator(".guided");
  const field = panel.getByLabel("Tool search", { exact: true });
  const waitSearch = (query) =>
    page.waitForRequest(
      (r) =>
        r.url().endsWith("/api/workspace") && r.postDataJSON()?.query === query,
    );
  const submit = async (value) => {
    const sent = waitSearch(value);
    await field.fill(value);
    await field.press("Enter");
    await sent;
  };
  const aborted = (query) =>
    page.waitForFunction((q) => window.catalogCancelled.includes(q), query);
  await page.goto(origin, { waitUntil: "domcontentloaded", timeout: 40000 });
  await btn("Search tools").click();

  await submit("slow old search");
  assert.equal(
    await field.isEditable(),
    true,
    "The query must stay editable during a slow search",
  );
  await field.press("Enter"); // Same in-flight query must not dispatch twice.
  assert.deepEqual(calls, ["slow old search"]);
  const oldReply = page.waitForResponse(
    (r) =>
      r.url().endsWith("/api/workspace") &&
      r.request().postDataJSON()?.query === "slow old search",
  );
  await submit("fast current search");
  await aborted("slow old search");
  await page.getByText("Current result", { exact: true }).waitFor();
  old.resolve();
  await (await oldReply).finished();
  assert.equal(await page.getByText("Old result", { exact: true }).count(), 0);
  await page.getByText("Current result", { exact: true }).waitFor();
  assert.equal(await panel.getByRole("alert").count(), 0);

  await submit("cancel this search");
  await btn("Cancel search").click();
  await aborted("cancel this search");
  assert.equal(await field.inputValue(), "cancel this search");
  assert.ok(await field.evaluate((el) => el === document.activeElement));
  await btn("Find tools").waitFor();

  await submit("catalog service outage");
  await panel
    .getByRole("alert")
    .filter({ hasText: "The Monid catalog is temporarily unavailable." })
    .waitFor();
  assert.equal(await field.inputValue(), "catalog service outage");
  await field.fill("no matching tools");
  assert.equal(
    await panel.getByRole("alert").count(),
    0,
    "Stale errors must clear when the query changes",
  );
  const noMatch = waitSearch("no matching tools");
  await field.press("Enter");
  await noMatch;
  await panel
    .getByRole("status")
    .filter({ hasText: /Try naming the input and result/ })
    .waitFor();

  await submit("leave this search");
  await btn("Go back").click();
  await aborted("leave this search");
  await btn("Search tools").waitFor();
  assert.deepEqual(errors, []);
  assert.deepEqual(calls, [
    "slow old search",
    "fast current search",
    "cancel this search",
    "catalog service outage",
    "no matching tools",
    "leave this search",
  ]);
  console.log(
    "Passed catalog supersession, stale response, cancellation, back, retry and empty states.",
  );
} finally {
  old.resolve();
  held.resolve();
  await browser.close();
}
