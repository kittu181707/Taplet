// Exercise the production renderer with a schema created only in this test.
import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || "msedge",
});
try {
  const p = await browser.newPage({ viewport: { width: 390, height: 844 } });
  p.setDefaultTimeout(9000);
  const failures = [];
  p.on("pageerror", (e) => failures.push(e.message));
  p.on("console", (m) => {
    if (m.type() === "error" && m.text().includes("[openui]"))
      failures.push(m.text().slice(0, 160));
  });
  const requests = [];
  const studio = {
    key: "1".repeat(64),
    provider: "generic",
    endpoint: "/transform",
    program:
      'root = Controls([Attachment("0"), Entry("1"), Quantity("2"), Choices("3"), Collection("4"), Group("5"), Calendar("6"), Swatches("7"), Frames("8")], "canvas", "1,0,3")',
    layout: "canvas",
    lead: [1, 0, 3],
    rate: "$0.20 / minute",
    metered: true,
    fields: [
      {
        key: "file_url",
        file: "document",
        kind: "string",
        section: "body",
        help: "Provider accepts PDFs up to 20 MB.",
      },
      { key: "prompt", kind: "string", section: "body" },
      { key: "count", kind: "integer", section: "body", min: 1, max: 20 },
      { key: "watermark", kind: "boolean", section: "body", optional: true },
      {
        key: "keywords",
        kind: "array",
        section: "body",
        optional: true,
        item: { key: "item", kind: "string", section: "body" },
      },
      {
        key: "position",
        kind: "object",
        section: "body",
        optional: true,
        entries: [
          { key: "offset", kind: "number", section: "body", min: 0, max: 1 },
        ],
      },
      {
        key: "start",
        kind: "string",
        section: "body",
        optional: true,
        format: "date",
      },
      {
        key: "shade",
        kind: "string",
        section: "body",
        optional: true,
        format: "color",
      },
      {
        key: "aspect",
        kind: "string",
        section: "body",
        choices: ["16:9", "1:1", "4:5"],
      },
    ],
  };
  const option = {
    key: "1".repeat(64),
    name: "New Tool",
    price: 0.2,
    studio,
    parameters: [],
    summary: "Process your file",
  };
  const output = {
    receiptId: "mock",
    rows: [],
    assets: [
      { kind: "audio", url: "https://media.example.org/sample.mp3" },
      { kind: "text", text: "New text\nSecond line\nLast line" },
      { kind: "document", url: "https://media.example.org/download.pdf" },
      { kind: "image", url: "https://media.example.org/output.jpg" },
      { kind: "video", url: "https://media.example.org/output.mp4" },
    ],
    program:
      'root = Outputs([AudioPlayer("0"), PassageEditor("1"), DocumentLink("2"), ImagePreview("3"), VideoPlayer("4")], "0")',
    cost: 0.2,
    minutes: null,
    fetchedAt: Date.now(),
  };
  await p.route("https://media.example.org/**", (r) => r.abort());
  await p.route("**/api/*", async (r) => {
    if (r.request().url().endsWith("/upload")) {
      requests.push("upload");
      return r.fulfill({ json: { url: "https://sfs.monid.ai/fixture.pdf" } });
    }
    const d = r.request().postDataJSON();
    requests.push(d.action);
    if (d.action === "usage") return r.fulfill({ json: { available: 5 } });
    if (d.action === "links")
      return r.fulfill({ json: { assets: output.assets } });
    if (d.action === "approve") return r.fulfill({ json: output });
    if (!d.selection)
      return r.fulfill({
        json: { tools: { options: [option] }, query: "new operation" },
      });
    assert.deepEqual(d.selection.input.body, {
      file_url: "https://sfs.monid.ai/fixture.pdf",
      prompt: "Hello",
      count: 4,
      watermark: true,
      keywords: ["two words"],
      position: { offset: 0.4 },
      start: "2026-12-15",
      shade: "#efa202",
      aspect: "4:5",
    });
    return r.fulfill({
      json: {
        studio,
        step: 1,
        price: 0.2,
        input: d.selection.input,
        provider: "generic",
        source: option.name,
        title: option.name,
        token: "test",
        rejected: [],
        attempts: [],
        id: "id",
      },
    });
  });
  const click = (name) => p.getByRole("button", { name, exact: true }).click();
  await p.route("**/catalog-preview", (route) => route.fulfill({ json: [] }));
  await p.route("**/recent-apps*", (route) => route.fulfill({ json: [] }));
  await p.goto("http://localhost:" + (process.env.PORT || 3000), {
    timeout: 60000,
  });
  await p.getByLabel("Describe your task").fill("new operation");
  await click("Build my app");
  await p.getByRole("heading", { name: "Choose a tool" }).waitFor();
  assert.equal(await p.locator(".studio-inputs").count(), 0);
  await p.locator("[data-front] .match-card").click();
  const drop = p.locator(".file-drop small");
  await drop.waitFor();
  await p.waitForTimeout(400);
  const review = p.locator(".studio-review .primary");
  await review.scrollIntoViewIfNeeded();
  assert.ok(
    await review.evaluate((button) => {
      const bounds = button.getBoundingClientRect();
      for (
        let n = button.closest(".studio-inputs");
        n && n !== document.body;
        n = n.parentElement
      ) {
        if (
          n.scrollHeight > n.clientHeight + 1 &&
          ["auto", "scroll", "hidden"].includes(getComputedStyle(n).overflowY)
        )
          return false;
      }
      return button.contains(
        document.elementFromPoint(
          bounds.x + bounds.width / 2,
          bounds.y + bounds.height / 2,
        ),
      );
    }),
    "Tool setup must use ordinary page flow with a reachable review action",
  );
  assert.equal(await p.locator(".studio-scroll").count(), 0);
  assert.equal(await p.locator(".field-help").first().isVisible(), false);
  await p.locator(".field-hint").first().click();
  assert.equal(await p.locator(".field-help").first().isVisible(), true);
  await p.locator(".field-hint").first().click();
  assert.match(await drop.innerText(), /Drop a file here/);
  assert.doesNotMatch(await drop.innerText(), /40 MB/);
  assert.equal(
    await p
      .locator(".studio-rail .studio-field")
      .first()
      .getAttribute("data-field-index"),
    "2",
  );
  await p.locator("input[type=file]").setInputFiles({
    name: "example.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from("fixture"),
  });
  await p.getByLabel("Prompt", { exact: true }).fill("Hello");
  await p
    .locator(".studio-controls[data-layout=canvas] .studio-lead .writing")
    .waitFor();
  assert.equal(
    await p
      .locator(".studio-lead .studio-field")
      .first()
      .getAttribute("data-control"),
    "Composer",
  );
  await click("4:5");
  assert.equal(
    await p.getByRole("button", { name: "4:5" }).getAttribute("aria-pressed"),
    "true",
  );
  await p.setViewportSize({ width: 1240, height: 900 });
  assert.ok(
    await p.evaluate(
      () =>
        document.querySelector(".studio-rail").getBoundingClientRect().left >
        document.querySelector(".studio-lead").getBoundingClientRect().left,
    ),
  );
  await p.setViewportSize({ width: 390, height: 844 });
  await p.getByLabel("Count", { exact: true }).fill("4");
  await p.locator(".studio summary").click();
  await click("On");
  await click("Add item");
  await p.getByLabel("Keywords 1", { exact: true }).fill("two words");
  await click("Add item");
  await click("Remove item 2");
  await p.getByLabel("Offset", { exact: true }).fill("0.4");
  await p.getByLabel("Start", { exact: true }).fill("2026-12-15");
  await p.getByLabel("Shade", { exact: true }).fill("#efa202");
  assert.ok(
    await p.evaluate(() => document.documentElement.scrollWidth <= 390),
  );
  assert.deepEqual(requests, ["plan"]);
  await click("Minimize window");
  await click("Restore New Tool");
  assert.equal(
    await p.getByLabel("Keywords 1", { exact: true }).inputValue(),
    "two words",
  );
  assert.equal(await p.locator(".file-preview").count(), 1);
  assert.deepEqual(requests, ["plan"]);
  await click("Review fresh quote");
  await p.locator(".quote").waitFor();
  assert.deepEqual(requests, ["plan", "upload", "plan"]);
  await click("Edit inputs");
  assert.equal(
    await p.getByLabel("Prompt", { exact: true }).inputValue(),
    "Hello",
  );
  await p.locator("dialog[open] button").first().focus();
  await p.keyboard.press("Escape");
  await p.locator("dialog[open]").waitFor({ state: "hidden" });
  await click("Approve $0.20 & run");
  await p.getByRole("heading", { name: "Results", exact: true }).waitFor();
  const outputs = p.getByRole("navigation", { name: "Jump to an output" });
  assert.equal(await outputs.getByRole("button").count(), 6);
  assert.equal(await p.locator(".studio-output-slot:visible").count(), 1);
  await outputs
    .getByRole("button", { name: "2. Text", exact: true })
    .press("Enter");
  await p
    .getByRole("group", { name: "Output 2, Text", exact: true })
    .and(p.locator(":focus"))
    .waitFor();
  assert.equal(await p.locator(".studio-output-slot:visible").count(), 1);
  await click("Refresh links");
  await p.getByText("Links refreshed").waitFor();
  await outputs.getByRole("button", { name: "All", exact: true }).click();
  await p.locator(".studio-output-slot:visible").nth(4).waitFor();
  const edited = p.getByLabel("Editable result");
  await click("Pick passages");
  const passages = p.locator(".passage-list button");
  await passages.nth(2).click();
  await passages.nth(0).click();
  await click("Keep selected");
  assert.equal(await edited.inputValue(), "New text\nLast line");
  await p
    .locator(".editor-tools")
    .getByRole("button", { name: "Undo" })
    .click();
  assert.equal(await edited.inputValue(), "New text\nSecond line\nLast line");
  await edited.fill("Changed text");
  await outputs.getByRole("button", { name: "1. Audio", exact: true }).click();
  await p
    .locator(".studio-output-slot[hidden]")
    .first()
    .waitFor({ state: "attached" });
  await outputs.getByRole("button", { name: "All", exact: true }).click();
  await edited.waitFor();
  assert.equal(await edited.inputValue(), "Changed text");
  await p.getByLabel("Find in result").fill("text");
  await click("Next match");
  assert.equal(
    await edited.evaluate((el) =>
      el.value.slice(el.selectionStart, el.selectionEnd),
    ),
    "text",
  );
  await click("Restore original text");
  assert.equal(await edited.inputValue(), "New text\nSecond line\nLast line");
  await edited.fill("Changed text");
  await p.locator(".asset video").waitFor();
  assert.equal(await p.locator(".asset").count(), 5);
  assert.equal(await p.locator(".asset audio").count(), 1);
  assert.deepEqual(requests, [
    "plan",
    "upload",
    "plan",
    "approve",
    "usage",
    "links",
  ]);
  await click("Run again");
  await p.locator("dialog .file-drop").waitFor();
  await click("Close saved apps");
  assert.deepEqual(requests, [
    "plan",
    "upload",
    "plan",
    "approve",
    "usage",
    "links",
  ]);
  await click("Minimize window");
  await click("Restore New Tool");
  assert.equal(
    await p.getByLabel("Editable result").inputValue(),
    "Changed text",
  );
  assert.ok(
    await p.evaluate(() => document.documentElement.scrollWidth <= 390),
  );
  // When a structured cap exists, show it and reject oversize files in place.
  studio.fields[0].maxBytes = 1_000_000;
  studio.fields[0].help = "Provider accepts PDFs up to 1 MB.";
  await click("Minimize window");
  await p.getByLabel("Describe your task").fill("new operation");
  await click("Build my app");
  await p.locator("[data-front] .match-card").click();
  await drop.waitFor();
  assert.match(await drop.innerText(), /up to 1 MB/);
  await p.locator("input[type=file]").setInputFiles({
    name: "large.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.alloc(1_000_001),
  });
  await p
    .locator(".studio-field [role=alert]")
    .filter({ hasText: "Choose a file up to 1 MB." })
    .waitFor();
  await click("Check balance");
  await p.getByText(/\$5(\.00)? available/).waitFor();
  assert.deepEqual(requests, [
    "plan",
    "upload",
    "plan",
    "approve",
    "usage",
    "links",
    "plan",
    "usage",
  ]);
  assert.deepEqual(failures, []);
  console.log(
    "Passed schema-generated OpenUI controls, deferred upload, approval, mixed outputs and dock restoration.",
  );
} finally {
  await browser.close();
}
