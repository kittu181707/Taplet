// Intercept all API calls; this fixture never runs or charges for a tool.
import assert from "node:assert/strict";
import { chromium } from "playwright-core";

const key = "c".repeat(64);
const inverse = {
  name: "Convert text to PDF",
  summary: "Create a PDF document from text.",
  key,
  price: 0.02,
  parameters: [],
  studio: {
    key,
    provider: "Fixture",
    endpoint: "/transform",
    program: 'root = Controls([Entry("0")])',
    fields: [{ key: "text", section: "body", kind: "string" }],
    rate: "$0.02 per run",
  },
};
const another = {
  name: "Export text to a document",
  summary: "Create a document from text.",
  key: "b".repeat(64),
  price: 0.04,
  parameters: [],
};
const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || "msedge",
});
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  page.setDefaultTimeout(10000);
  const calls = [];
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route("**/api/**", async (route) => {
    const request = route.request().postDataJSON();
    calls.push(request.action);
    if (request.action === "plan" && request.goal === "Prepare a transcript")
      return route.fulfill({
        json: {
          id: "mock-transcript",
          token: "mock-free-approval",
          step: 1,
          title: "Transcript",
          source: "Mock transcription",
          price: 0,
          input: {},
          rejected: [],
          attempts: [],
        },
      });
    if (request.action === "approve" && request.token === "mock-free-approval")
      return route.fulfill({
        json: {
          assets: [{ kind: "text", text: "A sample transcript." }],
          rows: [],
          cost: 0,
          minutes: null,
          fetchedAt: Date.now(),
          program: "root = Outputs([])",
        },
      });
    if (request.action === "plan" && !request.selection)
      return route.fulfill({
        // Test unverified on its own; the server also sends choose: true.
        json: {
          tools: { options: [inverse], unverified: true },
          query: request.goal,
        },
      });
    if (request.action === "guide")
      return route.fulfill({
        json: {
          unverified: true,
          options: request.query === "another search" ? [] : [inverse, another],
        },
      });
    return route.abort();
  });
  const button = (name) => page.getByRole("button", { name, exact: true });
  const picker = page.getByRole("heading", {
    name: "Choose a tool",
    exact: true,
  });
  const warning = page
    .getByRole("status")
    .filter({ hasText: "Catalog suggestions only." });
  const quote = button("Review fresh quote");
  const search = page.getByLabel("Tool search", { exact: true });
  await page.goto("http://127.0.0.1:" + (process.env.PORT || 3000));
  await page
    .getByLabel("Describe your task")
    .fill("Extract text from this PDF");
  await button("Build my app").click();
  await picker.waitFor();
  await warning.waitFor();
  assert.equal(await page.locator(".guided.instrument").count(), 0);
  assert.equal(
    await page
      .getByRole("button", { name: "Show Convert text to PDF", exact: true })
      .count(),
    0,
  );
  assert.equal(await quote.count(), 0);
  assert.equal(await page.getByText("Top match", { exact: true }).count(), 0);
  assert.deepEqual(calls, ["plan"]);

  await search.fill("another search");
  await button("Find tools").click();
  await page
    .getByRole("status")
    .filter({ hasText: "Try another search." })
    .waitFor();
  assert.ok(await search.isEditable());

  await search.fill("PDF text extraction");
  await button("Find tools").click();
  await picker.waitFor();
  await warning.waitFor();
  assert.equal(await page.locator(".match-card").count(), 2);
  assert.equal(await page.getByText("Top match", { exact: true }).count(), 0);
  assert.equal(await quote.count(), 0);
  const choice = page
    .locator(".match-card")
    .filter({ hasText: "Convert text to PDF" });
  assert.equal(await choice.getAttribute("aria-pressed"), "false");
  await choice.press("Enter");
  await page
    .getByRole("heading", { name: "Convert text to PDF", exact: true })
    .waitFor();
  await quote.waitFor();
  assert.deepEqual(calls, ["plan", "guide", "guide"]);

  await button("Go back").click();
  await page.getByLabel("Describe your task").fill("Prepare a transcript");
  await button("Build my app").click();
  await button("Run for $0").click();
  const handoff = page.locator(".asset-link");
  await handoff.locator("summary").click();
  const next = handoff.getByLabel("Next operation");
  const find = handoff.getByRole("button", { name: "Find tools", exact: true });
  await next.fill("Summarize this transcript");
  await find.click();
  await handoff
    .getByRole("status")
    .filter({ hasText: "Catalog suggestions only." })
    .waitFor();
  assert.equal(await handoff.locator(".relay-option").count(), 1);
  assert.equal(await handoff.locator(".relay-picked").count(), 0);
  assert.deepEqual(calls.slice(3), ["plan", "approve", "guide"]);

  await next.fill("another search");
  await find.click();
  await handoff
    .getByRole("status")
    .filter({ hasText: "Try another search." })
    .waitFor();
  assert.equal(
    await handoff.getByText(/No match with a compatible/).count(),
    0,
  );
  assert.deepEqual(calls.slice(3), ["plan", "approve", "guide", "guide"]);
  assert.deepEqual(errors, []);
  console.log(
    "Passed unverified warning, explicit tool choice, and handoff fallback without any tool execution.",
  );
} finally {
  await browser.close();
}
