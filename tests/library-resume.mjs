// Offline UX fixture: this serves invented display metadata only to the intercepted browser.
import assert from "node:assert/strict";
import { chromium } from "playwright-core";

const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || "msedge",
});
const appId = "receipt-fixture";
const name = "Notebook conversion";
const now = Date.now();
const completion = (source, input, count = 1, cost = 0) => ({
  source,
  input,
  count,
  cost,
  fetchedAt: now,
});
const current = {
  appId,
  name,
  version: 2,
  savedAt: now,
  receipts: [
    completion("Read notebook", { body: { text: "First version label" } }),
    completion("Arrange page notes", {}, 2, null),
  ],
};
const older = {
  ...current,
  version: 1,
  savedAt: now - 60_000,
  receipts: [completion("List headings", {})],
};
const baseQuote = {
  id: "notebook-base",
  step: 1,
  token: "",
  title: name,
  source: "Read notebook",
  price: 0,
  input: { body: { text: "First version label" } },
  rejected: [],
  attempts: [],
  remaining: "Arrange the page notes",
};
const baseResult = {
  assets: [{ kind: "text", text: "Private notebook text" }],
  rows: [],
  cost: 0,
  minutes: null,
  fetchedAt: now,
  program: "root = Outputs([])",
};
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  page.setDefaultTimeout(12000);
  const calls = [];
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  let listReads = 0;
  await page.route("https://example.test/**", (route) => route.abort());
  await page.route("**/api/workspace", (route) => {
    const data = route.request().postDataJSON();
    calls.push(data);
    const reply = (json) => route.fulfill({ json });
    if (data.action === "list")
      return reply(listReads++ === 0 ? [] : [current, older]);
    if (data.action === "open") {
      assert.deepEqual(data.ref, { appId, version: 2 });
      return reply({
        ref: { appId, name, version: 2 },
        goal: "Read the notebook and arrange the page notes",
        index: 1,
        steps: [
          { quote: baseQuote, task: "Read the notebook", result: baseResult },
          {
            quote: {
              ...baseQuote,
              id: "notebook-next",
              step: 2,
              title: "Page notes",
              source: "Arrange page notes",
              remaining: undefined,
            },
            task: "Arrange the page notes",
            result: {
              ...baseResult,
              assets: [
                {
                  kind: "document",
                  url: "https://example.test/download",
                  mime: "application/pdf",
                },
              ],
              cost: null,
            },
          },
        ],
      });
    }
    if (data.action === "rerun") {
      assert.deepEqual(data.ref, { appId, version: 2 });
      assert.deepEqual(data.input, { body: { text: "New notebook input" } });
      return reply({
        ...baseQuote,
        id: "new-quote",
        token: "mock",
        price: 0.02,
      });
    }
    return route.abort();
  });
  const button = (label) =>
    page.getByRole("button", { name: label, exact: true });
  await page.goto("http://127.0.0.1:" + Number(process.env.PORT || 3000));
  await button("Saved apps").click();
  const shelf = page.getByRole("dialog", { name: "Saved apps", exact: true });
  await shelf.getByRole("heading", { name: "No saved apps yet" }).waitFor();
  await button("Back to workspace").press("Enter");
  await shelf.waitFor({ state: "hidden" });
  await page.getByLabel("Describe your task").waitFor();

  await button("Saved apps").click();
  const card = shelf.getByRole("article").filter({ hasText: name });
  const latest = card.locator('.resume-version[data-latest="true"]');
  await latest.getByText("Latest · V2", { exact: true }).waitFor();
  const path = latest.getByRole("list", { name: "Completed steps" });
  assert.deepEqual(await path.getByRole("listitem").allTextContents(), [
    "01Read notebook",
    "02Arrange page notes",
  ]);
  assert.equal(
    await latest.getByText("First version label").isVisible(),
    false,
  );
  await latest.getByText("Run details", { exact: true }).press("Enter");
  await latest.getByText("First version label", { exact: true }).waitFor();
  await latest.getByText(/Cost unknown/).waitFor();
  await card.getByText("Earlier versions (1)", { exact: true }).press("Enter");
  await card
    .locator(".resume-history")
    .getByRole("listitem")
    .filter({ hasText: "List headings" })
    .waitFor();
  assert.equal(
    await shelf.evaluate((dialog) => dialog.scrollWidth <= dialog.clientWidth),
    true,
  );

  await page.setViewportSize({ width: 1280, height: 860 });
  await latest
    .getByRole("button", { name: "Open", exact: true })
    .press("Enter");
  await page.getByRole("link", { name: "Open or download document" }).waitFor();
  await button("Run again").click();
  const rerun = page.getByRole("dialog", { name: "Run again", exact: true });
  await rerun.getByText("Start with step 1", { exact: true }).waitFor();
  await rerun
    .getByText(/Later steps use the new result and need their own quote/)
    .waitFor();
  await button("Save current version").click();
  const save = page.getByRole("dialog", {
    name: "Save a version",
    exact: true,
  });
  await save.getByText(/Providers may expire file links/).waitFor();
  assert.equal(
    await save
      .getByLabel("App name")
      .evaluate((input) => input === document.activeElement),
    true,
  );
  await button("Close saved apps").click();

  await button("Run again").click();
  await rerun
    .getByRole("textbox", { name: /^Text/ })
    .fill("New notebook input");
  await button("Review fresh quote").press("Enter");
  await button("Approve $0.02 & run").waitFor();
  assert.deepEqual(
    calls.map((call) => call.action),
    ["list", "list", "open", "rerun"],
  );
  assert.deepEqual(errors, []);
  console.log(
    "Passed library empty state, save history, responsive resumption, and fresh quote without approval.",
  );
} finally {
  await browser.close();
}
