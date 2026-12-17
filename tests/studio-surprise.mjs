// Run with node --import tsx tests/studio-surprise.mjs and a local server.
// The tool and its schema are test-only; no execution endpoint is reachable.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { chromium } from "playwright-core";
const require = createRequire(new URL("../package.json", import.meta.url));
const { recommend } = require("./server/discovery.ts");
const { studioTicket } = require("./server/studio.ts");
const task =
  "Render a PDF sheet of greenhouse bench labels from https://fixture.example.org/benches.csv for 2027-03-05 on laminated stock.";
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
  shape.parse({
    matches: [0],
    forms: [
      {
        index: 0,
        program:
          "root = Controls([" +
          data.records[0].fields
            .map((f) => f.control + '("' + f.index + '")')
            .join(", ") +
          '], "canvas", "0")',
        featured: [],
        expanded: [],
        reuse: [
          {
            field: data.records[0].fields.find((f) => f.key === "plant_date")
              .index,
            text: date,
          },
          {
            field: data.records[0].fields.find((f) => f.key === "surface")
              .index,
            text: "laminated",
            choice: 0,
          },
        ],
      },
    ],
  });
const guide = await recommend(task, 0, send, infer);
assert.equal(guide.unverified, undefined);
assert.equal(guide.choose, true);
assert.equal(guide.options.length, 1);
const app = guide.options[0].studio;
assert.ok(app.program.includes("Attachment"));
assert.ok(app.program.includes("Calendar"));
assert.ok(app.program.includes("Choices"));
assert.ok(app.program.includes("PickList"));
assert.ok(app.program.includes("Group"));

// Separate unseen contract: the verifier selects it, but the layout model is unavailable.
const secondTask =
  "Generate a text description from notes for a ceramics exhibit.";
const alternate = {
  provider: "unseen-ceramics-fixture",
  endpoint: "/describe-glazes",
  method: "POST",
  displayName: "Generate an exhibit description",
  displayDescription:
    "Text generation for ceramic exhibit labels with layout controls.",
  description:
    "Text generation for ceramic exhibit labels with layout controls.",
  price: endpoint.price,
  input: {
    body: {
      type: "object",
      properties: {
        notes: { type: "string", maxLength: 1200 },
        use_headings: { type: "boolean" },
        accent_hex: { type: "string", format: "color", default: "#805a43" },
        card_ratio: { type: "string", enum: ["1:1", "4:5", "16:9"] },
      },
      required: ["notes", "use_headings"],
      additionalProperties: false,
    },
  },
};
const otherGuide = await recommend(
  secondTask,
  0,
  async (path, data) => {
    transport.push(path);
    if (path === "discover/endpoints")
      return { items: data.readonly ? [] : [alternate] };
    if (path === "inspect") return alternate;
    throw Error("Fixture rejects all execution");
  },
  async (_prompt, data, shape) => {
    if ("records" in data) return shape.parse({ matches: [0] });
    throw Error("No form layout model in this fixture");
  },
);
const fallback = otherGuide.options[0].studio;
assert.equal(otherGuide.unverified, undefined);
assert.equal(fallback.layout, undefined);
assert.notEqual(fallback.program, app.program);
assert.match(app.program, /"canvas", "0"/);
assert.deepEqual(fallback.program.match(/[A-Z][a-z]+(?=\(")/g), [
  "Composer",
  "Choices",
  "Swatches",
  "Frames",
]);

const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || "msedge",
});
try {
  const p = await browser.newPage({
    viewport: { width: 390, height: 844 },
    reducedMotion: "reduce",
  });
  p.setDefaultTimeout(9000);
  const local = "http://localhost:" + (process.env.PORT || 3000);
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
    if (u.pathname === "/recent-apps" || u.pathname === "/catalog-preview")
      return route.fulfill({ json: [] });
    if (!u.pathname.startsWith("/api/")) return route.continue();
    const d = req.postDataJSON();
    calls.push(d);
    if (d.action !== "plan") return route.abort();
    if (!d.selection) {
      const tools = d.goal === secondTask ? otherGuide : guide;
      return route.fulfill({ json: { tools, query: tools.options[0].query } });
    }
    const q = await studioTicket(task, d.selection, 0, send);
    return route.fulfill({ json: { ...q, token: "mock-not-executable" } });
  });
  const button = (name) => p.getByRole("button", { name, exact: true });
  await p.goto(local, { timeout: 60000 });
  await p.getByLabel("Describe your task").fill(task);
  assert.equal(await p.locator(".recents, .switcher, .studio").count(), 0);
  await button("Build my app").click();
  await p.locator("[data-front] .match-card").click();
  await p
    .getByRole("heading", { name: endpoint.displayName, exact: true })
    .waitFor();
  await p.getByRole("heading", { name: /Add your (file|document)/ }).waitFor();
  const readiness = p.getByRole("progressbar", {
    name: "Required inputs filled",
  });
  assert.equal(await readiness.getAttribute("max"), "6");
  assert.equal(await readiness.getAttribute("value"), "0");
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
  await button("Use all 2").click();
  assert.equal(await button("Laminated").getAttribute("aria-pressed"), "true");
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
  assert.equal(await button("Laminated").getAttribute("aria-pressed"), "true");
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
  assert.equal(await readiness.getAttribute("value"), "6");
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
  await button("Taplet home").click();
  await p.getByLabel("Describe your task").fill(secondTask);
  await button("Build my app").click();
  await p.locator("[data-front] .match-card").click();
  await p.getByRole("heading", { name: alternate.displayName }).waitFor();
  const current = p.locator("[data-front] .studio-inputs");
  assert.equal(await current.locator("input[type=file]").count(), 0);
  assert.equal(await current.locator("textarea").count(), 1);
  assert.equal(await current.locator("[data-control=Attachment]").count(), 0);
  await current.locator(".extras summary").click();
  await current.getByText("Default", { exact: true }).waitFor();
  await current.getByRole("button", { name: "16:9", exact: true }).waitFor();
  assert.equal(
    await current
      .getByRole("group", { name: "Use headings" })
      .getByRole("button", { name: "On", exact: true })
      .getAttribute("aria-pressed"),
    "false",
  );
  assert.deepEqual(
    calls.map((d) => d.action),
    ["plan", "plan", "plan"],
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
    "Passed two different unseen schemas with simulated layout selection and deterministic fallback, mobile workbench readiness, and real local quote validation. No external network or tool run.",
  );
} finally {
  await browser.close();
}
