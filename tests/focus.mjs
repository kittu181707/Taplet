// Keyboard routing through the real UI; all provider requests are intercepted.
import assert from "node:assert/strict";
import { chromium } from "playwright-core";

const key = "f".repeat(64);
const studio = {
  key,
  provider: "Fixture",
  endpoint: "/transcribe",
  program: 'root = Controls([Entry("0")])',
  fields: [{ key: "source", section: "body", kind: "string" }],
  rate: "Free",
};
const option = {
  key,
  name: "Transcribe a clip",
  studio,
  parameters: [],
  price: 0,
};
const another = {
  key: "e".repeat(64),
  name: "Alternative tool",
  parameters: [],
  price: 0,
};
const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || "msedge",
});
try {
  const p = await browser.newPage({ viewport: { width: 390, height: 844 } });
  p.setDefaultTimeout(10000);
  const requests = [];
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  let release;
  let requested;
  const held = new Promise((resolve) => (release = resolve));
  const outstanding = new Promise((resolve) => (requested = resolve));
  await p.route("**/api/**", async (route) => {
    const d = route.request().postDataJSON();
    if (d.action === "browse") return route.fulfill({ json: [] });
    if (d.action === "usage") return route.fulfill({ json: { available: 0 } });
    requests.push(d.action);
    if (d.action === "plan" && !d.selection) {
      return route.fulfill({
        json: { tools: { options: [option] }, query: d.goal },
      });
    }
    if (d.action !== "guide") return route.abort();
    if (d.query === "delayed task") {
      requested();
      await held;
    }
    return route.fulfill({ json: { options: [option, another] } });
  });
  const focused = (target) => target.and(p.locator(":focus")).waitFor();
  const button = (name) => p.getByRole("button", { name, exact: true });
  const heading = (name) => p.getByRole("heading", { name, exact: true });
  const query = p.getByLabel("Tool search", { exact: true });
  const task = p.getByLabel("Describe your task");
  const optionCard = p.getByRole("button", { name: /Transcribe a clip/ });
  await p.goto("http://127.0.0.1:" + (process.env.PORT || 3000));
  assert.equal(await p.evaluate(() => document.activeElement?.tagName), "BODY");

  await button("Search tools").press("Enter");
  await focused(query);
  await p.keyboard.type("transcription", { delay: 30 });
  await focused(query);
  await p.keyboard.press("Enter");
  await focused(heading("Choose a tool"));
  await p.keyboard.press("Tab");
  await focused(query);
  await p.keyboard.press("Tab");
  await focused(button("Find tools"));
  await p.keyboard.press("Tab");
  await focused(p.getByLabel("Free tools only"));
  await p.keyboard.press("Tab");
  await focused(optionCard);
  await p.keyboard.press("Enter");
  await focused(heading("Transcribe a clip"));

  await p.keyboard.press("Tab");
  await focused(button("Change tool"));
  await p.keyboard.press("Tab");
  const source = p.getByLabel("Source", { exact: true });
  await focused(source);
  await p.keyboard.type("My clip", { delay: 30 });
  await focused(source);
  assert.equal(await source.inputValue(), "My clip");

  await button("Minimize window").press("Enter");
  const restore = button("Restore Transcribe a clip");
  await focused(restore);
  await p.keyboard.press("Enter");
  // The existing dock own focus handoff still applies; no automatic refocus.
  await focused(p.locator("[data-front] .guided.instrument"));
  assert.equal(await source.inputValue(), "My clip");

  await button("Change tool").press("Enter");
  await focused(heading("Choose a tool"));
  await p.keyboard.press("Tab");
  await focused(query);
  await query.fill("delayed task");
  await query.press("Enter");
  await outstanding;
  // Tabbing while results are in flight takes priority over the result heading.
  await p.keyboard.press("Tab");
  await focused(p.getByRole("button", { name: /^Searching/ }));
  release();
  await heading("Choose a tool").waitFor();
  await focused(button("Find tools"));

  await button("Go back").press("Enter");
  await button("Account").press("Enter");
  await button("Start a task").press("Enter");
  await focused(task);
  await button("Search tools").press("Enter");
  await focused(query);
  await query.fill("transcription");
  await query.press("Enter");
  await focused(heading("Choose a tool"));
  await button("Go back").press("Enter");

  await task.fill("Transcribe my sample clip");
  await button("Build my app").press("Enter");
  await focused(heading("Choose a tool"));
  await optionCard.press("Enter");
  await focused(heading("Transcribe a clip"));
  await p.reload();
  await task.waitFor();
  assert.equal(await p.evaluate(() => document.activeElement?.tagName), "BODY");
  assert.deepEqual(requests, ["guide", "guide", "guide", "plan"]);
  assert.deepEqual(errors, []);
  console.log(
    "Passed keyboard catalog and form focus, in-flight tabbing, dock restoration and reload.",
  );
} finally {
  await browser.close();
}
