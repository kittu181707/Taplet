import assert from "node:assert/strict";
import { chromium } from "playwright-core";

const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || "msedge",
});
try {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
  });
  const page = await context.newPage();
  page.setDefaultTimeout(12000);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const calls = [];
  const title = "Transcript workspace";
  await page.route("**/api/workspace", (route) => {
    const data = route.request().postDataJSON();
    calls.push({ data, bytes: Buffer.byteLength(route.request().postData()) });
    const reply = (json) => route.fulfill({ json });
    if (data.action === "plan")
      return reply({
        id: "transcript-run",
        token: "fixture",
        title,
        source: "Transcripts",
        step: 1,
        price: 0,
        input: {},
        rejected: [],
        attempts: [],
      });
    if (data.action === "approve")
      return reply({
        assets: Array.from({ length: 6 }, (_, i) => ({
          kind: "text",
          text: "Original transcript " + (i + 1),
        })),
        rows: [],
        cost: 0,
        minutes: null,
        fetchedAt: Date.now(),
        program: "root = Outputs([])",
      });
    if (data.action === "save")
      return reply({ appId: "fixture-app", version: 1, name: data.name });
    return route.abort();
  });
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  await page.goto("http://127.0.0.1:" + Number(process.env.PORT || 3000));
  await page.getByLabel("Describe your task").fill("Transcribe six recordings");
  await click("Build my app");
  await click("Run for $0");

  const editors = page.getByRole("textbox", { name: "Editable result" });
  // Below the per-edit cap; six edits exceed the request cap only in bytes.
  const longEdit = "界".repeat(30_000);
  for (let i = 0; i < 6; i++) await editors.nth(i).fill(longEdit);
  await page.getByLabel("Name this app").fill("Kept transcripts");
  await click("Save app");
  const dialog = page.getByRole("dialog", { name: "Save app", exact: true });
  const name = dialog.getByLabel("App name");
  await dialog.waitFor();
  assert.equal(
    await name.evaluate((input) => document.activeElement === input),
    true,
    "Opening Save app should put keyboard focus in the app name",
  );
  assert.equal(await name.inputValue(), "Kept transcripts");
  await name.press("Enter");
  const error = await dialog.getByRole("alert").innerText();
  const size = error.match(/This save is (\d+) KB \(limit: 512 KB\)/);
  assert.ok(Number(size?.[1]) > 512, error);
  assert.match(error, /shorten or undo some result edits/);
  assert.deepEqual(
    calls.map(({ data }) => data.action),
    ["plan", "approve"],
  );
  assert.equal(await name.inputValue(), "Kept transcripts");

  await click("Close saved apps");
  for (let i = 0; i < 6; i++)
    assert.equal(await editors.nth(i).inputValue(), longEdit);
  await editors.nth(5).fill("Shorter final transcript.");
  await click("Save app");
  assert.equal(await name.inputValue(), "Kept transcripts");
  await name.press("Enter");
  await page
    .getByText("Saved · Kept transcripts · V1", { exact: true })
    .waitFor();
  assert.deepEqual(
    calls.map(({ data }) => data.action),
    ["plan", "approve", "save"],
  );
  const save = calls.at(-1);
  assert.ok(save.bytes < 512_000);
  const edited = save.data.steps[0].textEdits;
  assert.equal(edited.length, 6);
  assert.equal(edited[0].text, longEdit);
  assert.equal(edited[5].text, "Shorter final transcript.");
  await click("Minimize window");
  await page
    .locator(".workspace-actions .dock-label", { hasText: "Kept transcripts" })
    .waitFor();
  const tab = await context.newPage();
  const tabCalls = [];
  await tab.route("**/api/**", (route) => {
    const { action } = route.request().postDataJSON();
    tabCalls.push(action);
    if (action === "list")
      return route.fulfill({
        json: [
          {
            appId: "fixture-app",
            version: 1,
            name: "Kept transcripts",
            receipts: [],
            savedAt: Date.now(),
          },
        ],
      });
    return route.abort();
  });
  await tab.goto(page.url());
  await tab
    .getByRole("button", { name: "Reopen Kept transcripts" })
    .waitFor({ timeout: 6000 });
  assert.deepEqual(tabCalls, ["list"]);
  assert.ok(
    !(await tab.evaluate(() =>
      localStorage
        .getItem("taplet-recent-versions-v1")
        .includes("Kept transcripts"),
    )),
  );
  await tab.close();
  assert.deepEqual(errors, []);
  console.log(
    "Passed keyboard save, UTF-8 size validation, a single successful retry, and named cards in a new tab.",
  );
} finally {
  await browser.close();
}
