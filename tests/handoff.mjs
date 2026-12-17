import assert from "node:assert/strict";
import { chromium } from "playwright-core";
const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || "msedge",
});
try {
  const p = await browser.newPage({ viewport: { width: 390, height: 844 } });
  p.setDefaultTimeout(12000);
  const calls = [],
    errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  const quote = {
    id: "a",
    step: 1,
    token: "a",
    title: "First app",
    price: 0,
    input: {},
    source: "Source",
    rejected: [],
    attempts: [],
  };
  const longNext =
    "Classify this transcript by recurring themes, preserving each speaker label and original timestamps even when some sections are marked unclear in the final notes.";
  const result = {
    assets: [{ kind: "text", text: "Source copy" }],
    rows: [],
    cost: 0,
    minutes: null,
    fetchedAt: Date.now(),
    program: "root = Outputs([])",
  };
  const field = { key: "content", section: "body", kind: "string" };
  const studio = {
    provider: "unknown",
    endpoint: "/process",
    key: "b",
    fields: [field, { ...field, key: "quality", choices: ["low", "high"] }],
    rate: "$0.05 per run",
  };
  const secondResult = {
    ...result,
    assets: [{ kind: "text", text: "Second result" }],
    cost: 0.05,
  };
  const saved = { appId: "transcript-app", version: 1, name: "Transcript app" };
  let secondQuote, savedSteps;
  await p.route("**/api/workspace", (r) => {
    const d = r.request().postDataJSON();
    calls.push(d);
    const ok = (json) => r.fulfill({ json });
    if (d.action === "plan") return ok(quote);
    if (d.action === "guide")
      return ok({
        options: [
          {
            name: "Wrong type",
            key: "c",
            studio: {
              ...studio,
              fields: [{ ...field, key: "sound", file: "audio" }],
            },
          },
          { name: "Correct type", key: "b", studio, query: "alternate search" },
        ],
      });
    if (d.action === "handoff") {
      secondQuote = {
        ...quote,
        step: 2,
        id: "b",
        token: "b",
        price: 0.05,
        input: d.selection.input,
        studio,
        title: "Correct type",
        origin: {
          parent: "a",
          title: "First app",
          row: "0",
          bindings: [{ from: "Edited text", to: "Content" }],
        },
      };
      return ok(secondQuote);
    }
    if (d.action === "approve")
      return ok(d.token === "a" || d.token === "fresh" ? result : secondResult);
    if (d.action === "save") {
      savedSteps = d.steps;
      return ok(saved);
    }
    if (d.action === "list")
      return ok([{ ...saved, receipts: [], savedAt: Date.now() }]);
    if (d.action === "open")
      return ok({
        ref: saved,
        goal: "Process an existing file",
        index: 1,
        steps: [
          {
            quote: { ...quote, token: "", remaining: "Classify text" },
            task: "Process an existing file",
            result: { ...result, textEdits: savedSteps[0].textEdits },
          },
          {
            quote: { ...secondQuote, token: "" },
            task: "Classify text",
            result: secondResult,
          },
        ],
      });
    if (d.action === "rerun")
      return ok({
        ...quote,
        title: saved.name,
        id: "fresh",
        token: "fresh",
        price: 0.05,
        remaining: longNext,
        followUps: ["Translate the transcript", "Export speaker notes"],
      });
    return r.abort();
  });
  const click = (name) => p.getByRole("button", { name, exact: true }).click();
  await p.goto("http://127.0.0.1:" + Number(process.env.PORT || 3000));
  await p.getByLabel("Describe your task").fill("Process an existing file");
  await click("Build my app");
  await click("Run for $0");
  await p.getByLabel("Editable result").fill("Public edit");
  await p.locator(".asset-link summary").click();
  await p.getByLabel("Next operation").fill("Classify text");
  await click("Find tools");
  await p.locator(".relay-option").click();
  await p.getByText("Step 1 · text", { exact: true }).waitFor();
  await click("High");
  await click("Review fresh quote");
  await p.locator(".quote .origin").waitFor();
  assert.deepEqual(
    calls.map((c) => c.action),
    ["plan", "approve", "guide", "handoff"],
  );
  assert.equal(JSON.stringify(calls[2]).includes("Public edit"), false);
  assert.deepEqual(calls[3].selection.input.body, {
    content: "Public edit",
    quality: "high",
  });
  assert.equal(calls[3].selection.query, "alternate search");
  assert.equal(calls[3].parent, "a");
  assert.equal(calls[3].transfer.index, 0);
  await click("Previous step");
  assert.equal(
    await p.getByLabel("Editable result").inputValue(),
    "Public edit",
  );
  await p.locator(".progress button").nth(1).click();
  await click("Approve $0.05 & run");
  await p.locator('[data-step="2"] .asset-link').waitFor();
  assert.equal(calls.filter((c) => c.action === "approve").length, 2);
  assert.match(
    await p.locator('[data-step="2"] .bill').innerText(),
    /Task total \$0.05/,
  );
  const bill = p.locator('[data-step="2"] .bill');
  const before = calls.length;
  await bill.locator("summary").click();
  assert.equal(await bill.locator("dd:visible").count(), 2);
  assert.match(
    await bill.innerText(),
    /Approved max \$0\.00 · Charged \$0\.00/,
  );
  assert.match(
    await bill.innerText(),
    /Approved max \$0\.05 · Charged \$0\.05/,
  );
  assert.equal(calls.length, before);
  assert.ok(
    await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  );
  await click("Save app");
  await p.getByLabel("App name").fill(saved.name);
  await click("Save to library");
  await p.getByText("Saved · Transcript app · V1", { exact: true }).waitFor();
  assert.deepEqual(savedSteps[0].textEdits, [
    { index: 0, text: "Public edit" },
  ]);
  assert.equal(savedSteps[1].textEdits, undefined);
  assert.equal(JSON.stringify(savedSteps).includes("Source copy"), false);
  await p.evaluate(() => sessionStorage.clear());
  await p.reload();
  await click("Saved apps");
  await click("Open");
  await p.locator('[data-step="2"]').waitFor();
  await p.locator(".progress button").nth(0).click();
  const editor = p.locator('[data-step="1"]').getByLabel("Editable result");
  assert.equal(await editor.inputValue(), "Public edit");
  const afterOpen = calls.length;
  await click("Restore original text");
  assert.equal(await editor.inputValue(), "Source copy");
  assert.equal(calls.length, afterOpen);
  await click("Run again");
  await click("Review fresh quote");
  await p
    .getByRole("button", { name: "Approve $0.05 & run", exact: true })
    .waitFor();
  assert.deepEqual(calls.at(-1), {
    action: "rerun",
    ref: { appId: saved.appId, version: 1 },
    input: {},
  });
  assert.equal(calls.filter((c) => c.action === "approve").length, 2);
  await click("Approve $0.05 & run");
  const planned = p.locator(".asset-link");
  await planned
    .getByText("Planned next step: " + longNext, { exact: true })
    .waitFor();
  await click("Find tools");
  await planned.locator(".relay-option").click();
  const query = calls.at(-1).query;
  assert.ok(query.length <= 120);
  assert.match(query, /^Classify this transcript/);
  assert.match(query, /final notes\.$/);
  await click("High");
  await click("Review fresh quote");
  await p.locator(".quote .origin").waitFor();
  assert.equal(calls.at(-1).goal, longNext);
  assert.equal(calls.at(-1).selection.query, "alternate search");
  assert.equal(calls.filter((c) => c.action === "approve").length, 3);
  assert.deepEqual(errors, []);
  console.log(
    "Passed edited-text handoff, private save/reopen, restore and fresh rerun approval.",
  );
} finally {
  await browser.close();
}
