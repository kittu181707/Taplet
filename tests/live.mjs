// Opt-in browser test. Requires a running loopback preview and free model quota.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright-core";

const prompts = new Map([
  [
    "Explore books",
    "Find books about the history of design and sort them by publication year.",
  ],
  ["Translate text", "Compare tools that translate English text into Hindi."],
  [
    "Check the weather",
    "Compare the next 5 days of weather in Lisbon for outdoor photography.",
  ],
  [
    "Build a watchlist",
    "Find Excel pivot table tutorials on YouTube that fit into 20 minutes.",
  ],
  [
    "Compare videos",
    "Compare views and likes on YouTube videos about baking sourdough.",
  ],
  [
    "Create narration",
    "Find a tool that makes a spoken narration from a short paragraph.",
  ],
  ["Clean a recording", "Remove background noise from my voice recording."],
]);
const port = Number(process.env.PORT || 3000);
const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || "msedge",
  headless: true,
});
try {
  const page = await browser.newPage({
    viewport: { width: 1366, height: 850 },
  });
  let calls = 0;
  page.on("request", (r) => {
    if (r.url().includes("/api/workspace")) calls++;
  });
  await page.goto("http://127.0.0.1:" + port, { timeout: 90000 });
  const name = process.argv[2] || "Build a watchlist";
  if (name.startsWith("goal="))
    await page.locator("textarea").fill(name.slice(5));
  else
    await page.getByLabel("Describe your task").fill(prompts.get(name) ?? name);
  await page.getByRole("button", { name: "Build my app" }).click();
  async function waitForOutcome(selector) {
    await page
      .locator(selector + ",.error")
      .first()
      .waitFor({ timeout: 125000 });
    const error = page.locator(".error");
    if (await error.count()) throw Error(await error.innerText());
  }
  await waitForOutcome(".quote");
  console.log(
    "Plan",
    await page.locator(".proposal strong").innerText(),
    await page.locator(".inputs").innerText(),
  );
  if (process.env.PREVIEW_PRICE) {
    assert.equal(await page.locator(".proposal").count(), 1);
    assert.equal(calls, 1);
    console.log("Estimate only, no execution");
  } else {
    await page.getByRole("button", { name: "Run for $0", exact: true }).click();
    await waitForOutcome(".resulthead");
    await page.locator(".desk aside").waitFor({ timeout: 10000 });
    const rows = page.locator(".entry,tbody tr");
    const count = await rows.count();
    assert.ok(count > 0);
    const program = await page
      .locator(".evidence code")
      .filter({ hasText: "root = Workspace(" })
      .textContent();
    assert.ok(program.startsWith("root = Workspace("));
    const details = page.locator(".record");
    if (await details.count()) {
      await details.first().locator("summary").click();
      await details.first().locator("dd").first().waitFor();
    }
    const budget = page.getByRole("slider");
    if (name === "Build a watchlist") assert.equal(await budget.count(), 1);
    if (name === "Compare videos") assert.match(program, /Compare\("/);
    if (await budget.count()) await budget.press("End");
    const filter = page.getByRole("searchbox");
    await filter.fill("zzzempty0000000000");
    await page.getByText("No matches for this filter.").waitFor();
    await filter.clear();
    const picked = await page.locator(".queued").count();
    assert.ok(picked > 0, "Expected at least one item to fit");
    if (picked > 1) await page.getByLabel("Move item 2 up").click();
    const link = page.locator(".queued").first().locator("a");
    const first = (await link.count()) ? await link.getAttribute("href") : null;
    const [json] = await Promise.all([
      page.waitForEvent("download"),
      page.locator(".json").click(),
    ]);
    assert.ok(JSON.parse(await readFile(await json.path(), "utf8")) !== null);
    const [file] = await Promise.all([
      page.waitForEvent("download", { timeout: 10000 }),
      page.getByRole("button", { name: "Export CSV" }).click(),
    ]);
    const csv = await readFile(await file.path(), "utf8");
    assert.ok(csv.split("\r\n").length > 1);
    if (first) assert.ok(csv.split("\r\n")[1].includes(first));
    await page.setViewportSize({ width: 390, height: 844 });
    assert.ok(
      await page.evaluate(() => document.documentElement.scrollWidth <= 390),
    );
    assert.equal(
      calls,
      2,
      "Only planning and approval should access the server",
    );
    console.log({ count, picked, program, calls });
  }
} finally {
  await browser.close();
}
