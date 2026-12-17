// Entirely intercepted, including on a deployment. No uploads, approvals or inference.
import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { surface } from "../lib/studio.ts";

const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || "msedge",
});
const key = "b".repeat(64);
const fields = [
  { key: "content", kind: "string" },
  { key: "copies", reuse: "3", kind: "integer", min: 1, max: 4 },
  {
    key: "channels",
    kind: "array",
    minItems: 1,
    maxItems: 2,
    uniqueItems: true,
    item: { kind: "string", choices: ["print", "web", "digital"] },
  },
  {
    key: "stages",
    kind: "array",
    maxItems: 3,
    item: { kind: "integer", choices: ["10", "20", "30"] },
  },
  {
    key: "palette",
    reuse: "#28bf84",
    kind: "string",
    choices: ["#173258", "#28bf84", "#FFAE42"],
  },
  { key: "start", kind: "string", format: "date" },
].map((field) => ({ ...field, optional: false, section: "body" }));
const studio = {
  fields,
  key,
  program: surface(fields, "canvas", [0]),
  provider: "Fixture",
  rate: "Free",
  endpoint: "/test",
  metered: false,
};
const option = {
  studio,
  key,
  name: "Prepare a layout",
  summary: "",
  parameters: [],
  price: 0,
};
const goal =
  "Prepare 3 copies of “Spring collection” for 2028-04-18 in #28bf84";
try {
  const p = await browser.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  const errors = [],
    requests = [];
  p.setDefaultTimeout(10000);
  p.on("pageerror", (err) => errors.push(err.message));
  p.on("console", (msg) => {
    if (msg.type() === "error" && msg.text().includes("[openui]"))
      errors.push(msg.text());
  });
  await p.route("**/api/**", (r) => {
    const d = r.request().postDataJSON();
    if (d.action === "list") return r.fulfill({ json: [] });
    requests.push(d);
    if (d.action !== "plan") return r.abort();
    return r.fulfill({
      json: d.selection
        ? {
            id: "step",
            token: "fixture",
            title: option.name,
            source: option.name,
            provider: "Fixture",
            input: d.selection.input,
            studio,
            step: 1,
            price: 0,
            rejected: [],
            attempts: [],
          }
        : { tools: { options: [option] }, query: "short search" },
    });
  });
  await p.route("**/catalog-preview", (route) => route.fulfill({ json: [] }));
  await p.route("**/recent-apps*", (route) => route.fulfill({ json: [] }));
  await p.goto(
    process.env.LIVE_URL || "http://127.0.0.1:" + (process.env.PORT || 3000),
    { timeout: 60000 },
  );
  const button = (name) => p.getByRole("button", { name, exact: true });
  const tap = (name) => button(name).tap();
  await p.getByLabel("Describe your task").fill(goal);
  await tap("Build my app");
  await p.locator("[data-front] .match-card").tap();
  await button("Spring collection").waitFor({ timeout: 30000 });
  assert.equal(await p.getByLabel("Content", { exact: true }).inputValue(), "");
  const checkSize = async (width) => {
    await p.setViewportSize({ width, height: 900 });
    await p.waitForTimeout(350);
    assert.equal(
      await p.evaluate(() => document.documentElement.scrollWidth),
      width,
    );
    assert.ok(
      await p
        .locator(".studio-pills button, .reuse button")
        .evaluateAll((nodes) =>
          nodes.every(
            (el) => el.getBoundingClientRect().right <= innerWidth + 1,
          ),
        ),
    );
    if (process.env.CAPTURE_DIR)
      await p.screenshot({
        path: process.env.CAPTURE_DIR + "/controls-" + width + ".png",
        fullPage: true,
      });
  };
  await checkSize(1280);
  await tap("Use all 2");
  assert.equal(await button("3").getAttribute("aria-pressed"), "true");
  assert.equal(await button("#28bf84").getAttribute("aria-pressed"), "true");
  await p.locator(".request-fit").getByRole("button", { name: "Undo" }).tap();
  assert.equal(await button("3").getAttribute("aria-pressed"), "false");
  assert.equal(await button("#28bf84").getAttribute("aria-pressed"), "false");
  await checkSize(320);
  await tap("Review fresh quote");
  await p.getByRole("alert").filter({ hasText: "Add Content." }).waitFor();
  await p.waitForFunction(
    () => document.activeElement?.getAttribute("aria-label") === "Content",
  );
  await tap("Spring collection");
  await p.locator(".studio [role=alert]").waitFor({ state: "detached" });
  assert.equal(
    await p.getByLabel("Content", { exact: true }).inputValue(),
    "Spring collection",
  );
  await tap("3");
  await tap("Print");
  await tap("Web");
  assert.ok(await button("Digital").isDisabled());
  await tap("Print");
  await tap("Digital");
  await tap("20");
  await tap("10");
  await tap("20");
  await tap("Remove 10 at position 2");
  await tap("#28bf84");
  await tap("2028-04-18");
  await checkSize(390);
  assert.deepEqual(
    requests.map((r) => r.action),
    ["plan"],
  );
  await tap("Review fresh quote");
  await p.locator(".quote").waitFor();
  assert.deepEqual(
    requests.map((r) => r.action),
    ["plan", "plan"],
  );
  assert.deepEqual(requests[1].selection.input.body, {
    content: "Spring collection",
    copies: 3,
    channels: ["web", "digital"],
    stages: [20, 20],
    palette: "#28bf84",
    start: "2028-04-18",
  });
  assert.deepEqual(errors, []);
  console.log(
    "Passed tap-only OpenUI form from request to quote, typed arrays, bounds and mobile hit targets.",
  );
} finally {
  await browser.close();
}
