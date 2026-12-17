// Runs against a loopback Taplet preview. All workspace requests are intercepted.
import assert from "node:assert/strict";
import { chromium } from "playwright-core";

const origin = "http://127.0.0.1:" + Number(process.env.PORT || 3000);
const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || "msedge",
  headless: true,
});
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
const errors = [];
page.on("pageerror", (error) => errors.push(error.message));
const quote = {
  id: "sorting-fixture",
  step: 1,
  title: "Inspect records",
  input: {},
  source: "Fixture",
  provider: "fixture",
  price: 0,
  rejected: [],
  attempts: [],
  token: "fixture",
};
const rows = [
  {
    id: "1",
    title: "North",
    byline: "",
    fields: { estimatedFee: 12, observed: "2026-12-12T08:00:00+04:00" },
  },
  {
    id: "2",
    title: "East",
    byline: "",
    fields: { observed: "2026-12-12T07:00:00Z" },
  },
  {
    id: "3",
    title: "West",
    byline: "",
    fields: { estimatedFee: 0, observed: "2026-12-12T06:00:00Z" },
  },
  { id: "4", title: "South", byline: "", fields: { estimatedFee: 5 } },
];
const result = {
  rows,
  program: 'root = Workspace([Filters(), Compare("f1,f2"), Shortlist()])',
  minutes: null,
  cost: 0,
  fetchedAt: Date.now(),
  viewToken: "fixture",
};
const requests = [];
await page.route("**/*", (route) => {
  const url = new URL(route.request().url());
  if (url.origin !== origin) return route.abort();
  if (url.pathname !== "/api/workspace") return route.continue();
  const { action } = route.request().postDataJSON() ?? {};
  requests.push(action);
  if (action === "plan") return route.fulfill({ json: quote });
  if (action === "approve") return route.fulfill({ json: result });
  return route.abort();
});

try {
  await page.goto(origin);
  await page.getByLabel("Describe your task").fill("Inspect public inventory");
  await page.getByRole("button", { name: "Build my app", exact: true }).click();
  await page.getByRole("button", { name: "Run for $0", exact: true }).click();
  const table = page.locator(".comparison table");
  const titles = () => table.locator("tbody .fieldTitle").allTextContents();
  const source = ["North", "East", "West", "South"];
  await table.waitFor();
  assert.deepEqual(await titles(), source);
  const shortlist = await page.locator(".queued").allTextContents();
  const fee = table.getByRole("button", { name: "estimated Fee", exact: true });
  const feeHeader = fee.locator("..");

  await fee.press("Enter");
  assert.equal(await feeHeader.getAttribute("aria-sort"), "descending");
  assert.deepEqual(await titles(), ["North", "South", "West", "East"]);
  await fee.press("Enter");
  assert.equal(await feeHeader.getAttribute("aria-sort"), "ascending");
  assert.deepEqual(await titles(), ["West", "South", "North", "East"]);
  await fee.press("Enter");
  assert.equal(await feeHeader.getAttribute("aria-sort"), null);
  assert.deepEqual(await titles(), source);

  const order = page.getByLabel("Sort results");
  await order.selectOption({ label: "observed: earliest first" });
  assert.deepEqual(await titles(), ["North", "West", "East", "South"]);
  const dateHeader = table
    .getByRole("button", { name: "observed", exact: true })
    .locator("..");
  assert.equal(await dateHeader.getAttribute("aria-sort"), "ascending");
  await order.selectOption({ label: "observed: latest first" });
  assert.deepEqual(await titles(), ["East", "West", "North", "South"]);
  assert.equal(await dateHeader.getAttribute("aria-sort"), "descending");

  assert.deepEqual(await page.locator(".queued").allTextContents(), shortlist);
  assert.equal(
    await page.evaluate(() => document.documentElement.scrollWidth),
    390,
  );
  assert.deepEqual(requests, ["plan", "approve"]);
  assert.deepEqual(errors, []);
  console.log(
    "Passed offline record sorting: keyboard, both directions, source order, typed timestamps, missing values, unchanged shortlist.",
  );
} finally {
  await browser.close();
}
