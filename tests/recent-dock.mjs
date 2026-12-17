// Exercise the dock with intercepted workspace calls and no provider requests.
import assert from "node:assert/strict";
import { chromium } from "playwright-core";

const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || "msedge",
});
try {
  const page = await browser.newPage({
    viewport: { width: 320, height: 700 },
    reducedMotion: "reduce",
  });
  const calls = [];
  const errors = [];
  let unavailable = false;
  let pauseOpen;
  const saved = { appId: "archive", version: 1, name: "Archived report" };
  const result = (name) => ({
    rows: [{ id: "1", title: name + " record", byline: "" }],
    program: "root = Workspace([Filters(), Results(), Shortlist()])",
    cost: 0,
    minutes: null,
    fetchedAt: Date.now(),
  });
  const quote = (name) => ({
    title: name,
    provider: "Fixture",
    source: "Fixture",
    id: name,
    token: name,
    price: 0,
    step: 1,
    input: {},
    attempts: [],
    rejected: [],
  });
  page.on("pageerror", (error) => errors.push(error.message));
  await page.route("**/api/workspace", async (route) => {
    const body = route.request().postDataJSON();
    if (body.action === "usage")
      return route.fulfill({ json: { available: 3 } });
    calls.push(body.action);
    if (body.action === "plan") {
      if (body.goal === "Search only") {
        return route.fulfill({
          json: {
            tools: {
              options: [
                { key: "a", name: "Search result one", price: 0 },
                { key: "b", name: "Search result two", price: 0 },
              ],
              choose: true,
            },
          },
        });
      }
      return route.fulfill({ json: quote(body.goal) });
    }
    if (body.action === "approve")
      return route.fulfill({ json: result(body.token) });
    if (body.action === "list")
      return route.fulfill({
        json: [{ ...saved, savedAt: Date.now(), receipts: [] }],
      });
    if (body.action === "open") {
      if (unavailable)
        return route.fulfill({
          status: 422,
          json: { error: "This saved app is unavailable in this browser." },
        });
      if (pauseOpen) await pauseOpen;
      assert.deepEqual(body.ref, {
        appId: saved.appId,
        version: saved.version,
      });
      return route.fulfill({
        json: {
          ref: saved,
          goal: saved.name,
          index: 0,
          steps: [
            {
              quote: quote(saved.name),
              result: result(saved.name),
              task: saved.name,
            },
          ],
        },
      });
    }
    throw Error("Unexpected action " + body.action);
  });
  await page.goto("http://127.0.0.1:" + (process.env.PORT || 3000));
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  const task = page.getByRole("textbox", { name: "Describe your task" });
  const dock = page.getByRole("group", { name: "Recent apps", exact: true });
  const visibleApp = page.locator("[data-front]");
  const order = async (expected) => {
    await page.waitForFunction((names) => {
      const current = Array.from(
        document.querySelectorAll(".dock .dock-label"),
        (item) => item.textContent,
      );
      return JSON.stringify(current) === JSON.stringify(names);
    }, expected);
  };
  assert.equal(await dock.count(), 0);
  await task.fill("Search only");
  await click("Build my app");
  await page.getByRole("heading", { name: "Choose a tool" }).waitFor();
  assert.equal(await dock.count(), 0);
  await click("Go back");

  for (const name of ["Atlas", "Beacon", "Canal", "Drift", "Echo", "Fjord"]) {
    await task.fill(name);
    await click("Build my app");
    await click("Run for $0");
    await visibleApp.getByRole("heading", { name, exact: true }).waitFor();
    if (name === "Atlas") {
      await visibleApp
        .getByRole("searchbox", { name: "Filter results" })
        .fill("Atlas");
      await order(["Atlas"]);
    }
    await click("Start another task");
  }
  await order(["Fjord", "Echo", "Drift", "Canal", "Beacon"]);
  assert.equal(await dock.locator(".action-card[data-app]").count(), 5);
  assert.equal(
    await dock.locator('[data-slot="0"] .dock-label').textContent(),
    "Fjord",
  );
  await dock.locator('[data-slot="0"]').press("ArrowRight");
  assert.equal(
    await dock.locator('[data-slot="0"] .dock-label').textContent(),
    "Echo",
  );
  await dock.locator('[data-slot="0"]').press("ArrowLeft");
  await click("Account");
  const log = page.getByRole("dialog", { name: "Account" });
  assert.equal(await log.locator("li").count(), 6);
  await log.getByRole("button", { name: "Charged" }).click();
  await log.getByText("No matching runs").waitFor();
  await log.getByRole("button", { name: "Free", exact: true }).click();
  assert.equal(await log.locator("li").count(), 6);
  await click("Close account");
  await page.getByLabel("Open windows", { exact: true }).press("Enter");
  const menu = await page.locator(".open-windows-list").boundingBox();
  assert.ok(menu && menu.x >= 0 && menu.x + menu.width <= 320);
  await click("Restore Atlas");
  await page.waitForFunction(() =>
    document.activeElement?.classList.contains("app-window"),
  );
  assert.equal(
    await visibleApp
      .getByRole("searchbox", { name: "Filter results" })
      .inputValue(),
    "Atlas",
  );
  await order(["Atlas", "Fjord", "Echo", "Drift", "Canal"]);
  await click("Restore Echo");
  await order(["Echo", "Atlas", "Fjord", "Drift", "Canal"]);
  assert.equal(
    await page.evaluate(() => document.documentElement.scrollWidth),
    320,
  );

  await click("Saved apps");
  await page.getByRole("dialog", { name: "Saved apps" }).waitFor();
  await click("Open");
  await visibleApp
    .getByRole("heading", { name: saved.name, exact: true })
    .waitFor();
  await order([saved.name, "Echo", "Atlas", "Fjord", "Drift"]);
  const search = visibleApp.getByRole("searchbox", { name: "Filter results" });
  await search.fill("unsaved filter");
  await click("Minimize window");
  await task.waitFor();
  assert.equal(await page.getByLabel("Free tools only").count(), 0);
  await task.fill("Draft before opening library");
  await click("Saved apps");
  await click("Open");
  await search.waitFor();
  assert.equal(await search.inputValue(), "unsaved filter");
  assert.equal(await page.locator(".session .app-window").count(), 7);
  await click("Minimize window");
  await task.waitFor();
  assert.equal(await task.inputValue(), "Draft before opening library");
  assert.equal(await page.getByLabel("Free tools only").count(), 0);
  await page.reload();
  await order([saved.name]);
  let releaseOpen;
  pauseOpen = new Promise((resolve) => {
    releaseOpen = resolve;
  });
  await click("Reopen " + saved.name);
  await page.waitForFunction(
    () => document.querySelector("[data-front] main")?.inert,
  );
  await page.locator('.dock button[aria-busy="true"]').waitFor();
  releaseOpen();
  pauseOpen = undefined;
  await visibleApp
    .getByRole("heading", { name: saved.name, exact: true })
    .waitFor();
  await order([saved.name]);
  assert.equal(await dock.getByRole("button").count(), 1);
  await click("Minimize window");
  await task.waitFor();
  await page.reload();
  await order([saved.name]);
  unavailable = true;
  await click("Reopen " + saved.name);
  await page
    .getByText("That saved app is no longer available.", { exact: true })
    .waitFor();
  await order([]);
  assert.equal(calls.filter((call) => call === "open").length, 4);
  assert.equal(calls.filter((call) => call === "approve").length, 6);
  assert.deepEqual(errors, []);
  console.log(
    "Passed recent-dock empty/search exclusion, five-app order, parked state, narrow layout, and saved reopen after refresh.",
  );
} finally {
  await browser.close();
}
