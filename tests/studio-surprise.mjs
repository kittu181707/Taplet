// Run with node --import tsx tests/studio-surprise.mjs and a local server.
// The tool and its schema are test-only; no execution endpoint is reachable.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { chromium } from "playwright-core";
const require = createRequire(new URL("../package.json", import.meta.url));
const { recommend } = require("./server/discovery.ts");
const { studioTicket } = require("./server/studio.ts");
const task =
  "Render a PDF sheet of greenhouse bench labels from https://fixture.example.org/benches.csv for 2027-03-05.";
const url = "https://fixture.example.org/benches.csv";
const date = "2027-03-05";
const endpoint = {
  provider: "fictitious-greenhouse-tools",
  endpoint: "/render-bench-labels",
  method: "POST",
  displayName: "Render greenhouse bench labels",
  displayDescription:
    "Generate a PDF document of greenhouse bench labels from a CSV manifest.",
  description:
    "Generate a PDF document of greenhouse bench labels from a CSV manifest.",
  price: { type: "PER_CALL", amount: { currency: "USD", value: 0 } },
  input: {
    body: {
      type: "object",
      properties: {
        manifest_url: {
          type: "string",
          format: "uri",
          description: "CSV document URL containing the bench names.",
          allowedMimeTypes: ["text/csv"],
          maxFileSizeBytes: 6_000_000,
        },
        plant_date: { type: "string", format: "date" },
        label_gap_mm: {
          type: "number",
          minimum: 1,
          maximum: 21,
          multipleOf: 2,
        },
        surface: { type: "string", enum: ["laminated", "matte"] },
        tool_options: {
          type: "object",
          required: ["border"],
          properties: {
            border: { type: "boolean", default: true },
            extra_notch: { type: "boolean", default: true },
          },
        },
        locales: {
          type: "array",
          minItems: 1,
          maxItems: 2,
          uniqueItems: true,
          items: { type: "string", enum: ["eng", "fra", "spa"] },
        },
      },
      required: [
        "manifest_url",
        "plant_date",
        "label_gap_mm",
        "surface",
        "locales",
        "tool_options",
      ],
      additionalProperties: false,
    },
  },
};
const transport = [];
const send = async (path, data) => {
  transport.push(path);
  if (path === "discover/endpoints")
    return { items: data.readonly ? [] : [endpoint] };
  if (path === "inspect") {
    assert.equal(data.provider, endpoint.provider);
    assert.equal(data.endpoint, endpoint.endpoint);
    return endpoint;
  }
  throw Error("Fixture rejects all execution");
};
const infer = async (prompt, data, shape) =>
  shape.parse(
    "records" in data
      ? { matches: [0] }
      : {
          index: 0,
          layout: "canvas",
          lead: [0],
          featured: [],
          expanded: [],
          alternatives: [],
        },
  );
const guide = await recommend(task, 0, send, infer);
assert.equal(guide.unverified, undefined);
assert.equal(guide.choose, false);
assert.equal(guide.options.length, 1);
const app = guide.options[0].studio;
assert.ok(app.program.includes("Attachment"));
assert.ok(app.program.includes("Calendar"));
assert.ok(app.program.includes("Choices"));
assert.ok(app.program.includes("PickList"));
assert.ok(app.program.includes("Group"));

const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || "msedge",
});
try {
  const p = await browser.newPage({
    viewport: { width: 390, height: 844 },
    reducedMotion: "reduce",
  });
  p.setDefaultTimeout(9000);
  const local = "http://127.0.0.1:" + (process.env.PORT || 3000);
  const calls = [],
    errors = [],
    unexpected = [];
  p.on("pageerror", (e) => errors.push(e.message));
  await p.route("**/*", async (route) => {
    const req = route.request();
    const u = new URL(req.url());
    if (u.origin !== local) {
      // Dev builds try to load the optional OpenUI panel. Block it too.
      if (
        u.origin !== "https://cdn.jsdelivr.net" ||
        u.pathname !== "/npm/@openuidev/devtools@0/dist/devtools.browser.js"
      )
        unexpected.push(u.href);
      return route.abort();
    }
    if (!u.pathname.startsWith("/api/")) return route.continue();
    const d = req.postDataJSON();
    calls.push(d);
    if (d.action !== "plan") return route.abort();
    if (!d.selection)
      return route.fulfill({
        json: { tools: guide, query: guide.options[0].query },
      });
    const q = await studioTicket(task, d.selection, 0, send);
    return route.fulfill({ json: { ...q, token: "mock-not-executable" } });
  });
  const button = (name) => p.getByRole("button", { name, exact: true });
  await p.goto(local, { timeout: 60000 });
  await p.getByLabel("Describe your task").fill(task);
  assert.equal(await p.locator(".recents, .switcher, .studio").count(), 0);
  await button("Build my app").click();
  await p
    .getByRole("heading", { name: endpoint.displayName, exact: true })
    .waitFor();
  assert.equal(
    await p
      .locator(".studio .field-help")
      .filter({ hasText: "CSV document URL" })
      .count(),
    1,
  );
  await p.getByText("Drop a file here · up to 6 MB", { exact: true }).waitFor();
  await button(url).click();
  assert.equal(
    await p.getByLabel("Manifest url", { exact: true }).inputValue(),
    url,
  );
  await button(date).click();
  assert.equal(
    await p.getByLabel("Plant date", { exact: true }).inputValue(),
    date,
  );
  const gap = p.getByLabel("Label gap mm", { exact: true });
  const slider = p.getByRole("slider", {
    name: "Adjust Label gap mm",
    exact: true,
  });
  await p.getByText("2 to 20, in steps of 2", { exact: true }).waitFor();
  assert.equal(await gap.inputValue(), "");
  await slider.press("Home");
  assert.equal(await gap.inputValue(), "2");
  await slider.press("ArrowRight");
  assert.equal(await gap.inputValue(), "4");
  await slider.press("End");
  assert.equal(await gap.inputValue(), "20");
  await p.setViewportSize({ width: 320, height: 844 });
  assert.equal(
    await p.evaluate(() => document.documentElement.scrollWidth),
    320,
  );
  await button("Laminated").click();
  await button("Eng").click();
  await button("Fra").click();
  assert.equal(await button("Spa").isDisabled(), true);
  const border = p.getByRole("group", { name: "Border", exact: true });
  const notch = p.getByRole("group", { name: "Extra notch", exact: true });
  await p.getByText("Not set", { exact: true }).waitFor();
  for (const choices of [border, notch]) {
    for (const name of ["On", "Off"]) {
      assert.equal(
        await choices
          .getByRole("button", { name, exact: true })
          .getAttribute("aria-pressed"),
        "false",
      );
    }
  }
  await button("Review fresh quote").click();
  const warning = p.getByRole("alert").filter({ hasText: "Add Tool options." });
  await warning.waitFor();
  assert.deepEqual(
    calls.map((d) => d.action),
    ["plan"],
  );
  await border.getByRole("button", { name: "Off", exact: true }).click();
  assert.equal(await p.getByText("Not set", { exact: true }).count(), 0);
  await button("Review fresh quote").click();
  await p.getByRole("button", { name: "Run for $0", exact: true }).waitFor();
  assert.deepEqual(calls.at(-1).selection.input.body, {
    manifest_url: url,
    plant_date: date,
    label_gap_mm: 20,
    surface: "laminated",
    locales: ["eng", "fra"],
    tool_options: { border: false },
  });
  assert.deepEqual(
    calls.map((d) => d.action),
    ["plan", "plan"],
  );
  assert.deepEqual(errors, []);
  assert.deepEqual(unexpected, []);
  assert.ok(
    transport.every((path) => ["discover/endpoints", "inspect"].includes(path)),
  );
  assert.equal(
    await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    true,
  );
  console.log(
    "PASS independent synthetic catalog schema, 6 distinct typed controls, real local quote validation. No external network, upload, approval, or tool run.",
  );
} finally {
  await browser.close();
}
