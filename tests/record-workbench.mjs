// Uses localhost only. All workspace operations are intercepted, with no live calls.
import assert from "node:assert/strict";
import { chromium } from "playwright-core";

const origin = "http://127.0.0.1:" + Number(process.env.PORT || 3000);
const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || "msedge",
  headless: true,
});
const page = await browser.newPage({ viewport: { width: 1320, height: 930 } });
const errors = [];
page.on("pageerror", (error) => errors.push(error.message));
page.on("console", (entry) => {
  if (entry.type() === "error" && entry.text().includes("[openui]"))
    errors.push(entry.text());
});

const rows = [
  {
    id: "1",
    title: "Amber",
    byline: "",
    fields: {
      temperature: 3,
      observed: "2026-05-01",
      district: "North",
      score: 776,
    },
  },
  {
    id: "2",
    title: "Birch",
    byline: "",
    fields: {
      temperature: 4,
      observed: "2026-05-01",
      district: "South",
      score: 909,
    },
  },
  {
    id: "3",
    title: "Coral",
    byline: "",
    fields: {
      temperature: 6,
      observed: "2026-05-12",
      district: "South",
      score: 1042,
    },
  },
  {
    id: "4",
    title: "Dune",
    byline: "",
    fields: { temperature: 2, district: "North", score: 1150 },
  },
];
const quote = {
  id: "workbench-fixture",
  step: 1,
  title: "Observe records",
  input: {},
  source: "Fixture",
  provider: "fixture",
  price: 0,
  rejected: [],
  attempts: [],
  token: "fixture",
};
const result = {
  rows,
  program:
    'root = Workspace([Filters(), Facet("f3"), QuickPicks("f1"), Compare("f1,f2"), Shortlist()])',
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
  await page.route("**/catalog-preview", (route) =>
    route.fulfill({ json: [] }),
  );
  await page.route("**/recent-apps*", (route) => route.fulfill({ json: [] }));
  await page.goto(origin);
  await page
    .getByLabel("Describe your task")
    .fill("Compare public observations");
  await page.getByRole("button", { name: "Build my app", exact: true }).click();
  await page.getByRole("button", { name: "Run for $0", exact: true }).click();
  const canvas = page.locator(".desk > section[aria-labelledby]");
  const rail = page.getByRole("region", { name: "Selection and export" });
  await canvas.getByRole("heading", { name: "Compare records" }).waitFor();
  assert.equal(await canvas.locator("table tbody tr").count(), 4);
  assert.equal(await rail.getByLabel("Shortlist measure").count(), 1);
  assert.equal(await canvas.getByLabel("Shortlist measure").count(), 0);
  const cutoff = rail.getByRole("slider", { name: /cutoff/ });
  await cutoff.press("End");
  await rail.getByRole("button", { name: "Shortlist 1", exact: true }).click();
  await rail.getByRole("button", { name: "Undo picks" }).click();
  await rail.getByRole("button", { name: "At most" }).click();
  await rail
    .getByRole("button", { name: "Shortlist 4", exact: true })
    .waitFor();
  const assertRailStack = async () => {
    const tools = await rail.locator(":scope > div").first().boundingBox();
    const picks = rail.locator(":scope > aside");
    const list = await picks.boundingBox();
    assert.ok(tools && list);
    assert.ok(Math.abs(tools.x - list.x) <= 1);
    assert.ok(Math.abs(tools.width - list.width) <= 1);
    assert.ok(list.y >= tools.y + tools.height);
    const titles = await picks
      .locator(".queued > div")
      .evaluateAll((items) =>
        items.map((item) => item.getBoundingClientRect().width),
      );
    assert.ok(titles.length && titles.every((width) => width >= 90));
  };
  await assertRailStack();
  const mainWide = await canvas.boundingBox();
  const sideWide = await rail.boundingBox();
  assert.ok(mainWide.width > sideWide.width * 1.8);
  assert.ok(sideWide.x >= mainWide.x + mainWide.width);
  assert.ok(Math.abs(mainWide.y - sideWide.y) < 5);

  const shortlist = await rail.locator(".queued").allTextContents();
  await canvas
    .getByRole("button", { name: "South", exact: true })
    .press("Enter");
  assert.equal(await canvas.locator("table tbody tr").count(), 2);
  await canvas.getByText("2 of 4 records", { exact: true }).waitFor();
  await canvas
    .getByRole("button", { name: "Clear filters", exact: true })
    .click();
  assert.equal(await canvas.locator("table tbody tr").count(), 4);
  assert.equal(
    await page.evaluate(() =>
      document.activeElement?.getAttribute("aria-label"),
    ),
    "Filter results",
  );

  await page
    .getByRole("button", { name: "Timeline", exact: true })
    .press("Enter");
  await canvas
    .getByRole("heading", { name: "Timeline", exact: true })
    .waitFor();
  const plot = canvas.getByRole("group", {
    name: "Filter timeline by time window",
  });
  assert.ok(await plot.getByRole("button", { disabled: true }).count());
  const interval = plot.getByRole("button", { name: /2 records$/ });
  await interval.press("Enter");
  assert.equal(await interval.getAttribute("aria-pressed"), "true");
  assert.deepEqual(
    await canvas.locator(".timeline .fieldTitle").allTextContents(),
    ["Amber", "Birch"],
  );
  await canvas.getByText("2 of 3 timed records", { exact: true }).waitFor();
  await canvas
    .getByRole("button", { name: "All timed records", exact: true })
    .click();
  assert.deepEqual(
    await canvas.locator(".timeline .fieldTitle").allTextContents(),
    ["Amber", "Birch", "Coral"],
  );
  assert.deepEqual(await rail.locator(".queued").allTextContents(), shortlist);

  const modes = page.getByRole("group", { name: "Local views" });
  await modes.getByRole("button", { name: "Groups", exact: true }).click();
  await canvas.locator("details summary").filter({ hasText: "North" }).click();
  await canvas
    .getByRole("button", { name: "Shortlist 2", exact: true })
    .click();
  await rail.getByText("Shortlist (2)", { exact: true }).waitFor();
  await rail.getByRole("button", { name: "Undo picks" }).click();
  await modes.getByRole("button", { name: "Plot", exact: true }).click();
  const scatter = canvas.getByRole("group", { name: /Select a point/ });
  await scatter.getByRole("button", { name: /Amber/ }).press("Enter");
  await canvas.getByText("1 in focus").waitFor();
  await canvas.getByText("Show all", { exact: true }).click();
  await scatter.evaluate((el) =>
    el.scrollIntoView({ block: "center", behavior: "instant" }),
  );
  const bounds = await scatter.boundingBox();
  await page.mouse.move(bounds.x + bounds.width * 0.2, bounds.y + 5);
  await page.mouse.down();
  await page.mouse.move(
    bounds.x + bounds.width * 0.79,
    bounds.y + bounds.height - 5,
    { steps: 5 },
  );
  await page.mouse.up();
  await canvas
    .getByText("2 in focus", { exact: true })
    .waitFor({ timeout: 4000 });
  await canvas.getByRole("button", { name: "Show all" }).click();
  await page.setViewportSize({ width: 320, height: 800 });
  await page.waitForFunction(() => {
    const canvasEl = document.querySelector(".desk > section[aria-labelledby]");
    const railEl = document.querySelector(
      '.desk > section[aria-label="Selection and export"]',
    );
    return (
      railEl.getBoundingClientRect().top >=
      canvasEl.getBoundingClientRect().bottom
    );
  });
  await assertRailStack();
  assert.equal(
    await page.evaluate(() => document.documentElement.scrollWidth),
    320,
  );
  assert.deepEqual(requests, ["plan", "approve"]);
  assert.deepEqual(errors, []);
  console.log(
    "Passed offline workbench: desktop canvas and selection rail, mobile stack, shared filters and real interval chart.",
  );
} finally {
  await browser.close();
}
