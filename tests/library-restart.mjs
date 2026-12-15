// Opt-in live check. Run against a built checkout. Starts and restarts its own
// loopback process, without stopping or modifying the user's active server.
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:net";
import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";
const socket = createServer();
socket.listen(0, "127.0.0.1");
await once(socket, "listening");
const port = socket.address().port;
socket.close();
await once(socket, "close");
const url = "http://127.0.0.1:" + port;
let server;
async function start() {
  server = spawn(
    process.execPath,
    [
      "node_modules/next/dist/bin/next",
      "start",
      "--hostname",
      "127.0.0.1",
      "--port",
      String(port),
    ],
    { stdio: "ignore", windowsHide: true },
  );
  for (let i = 0; i < 100; i++) {
    if (server.exitCode !== null) throw Error("Preview server exited");
    if (
      await fetch(url)
        .then((r) => r.ok)
        .catch(() => false)
    )
      return;
    await delay(150);
  }
  throw Error("Preview server unavailable");
}
async function stop() {
  if (!server || server.exitCode !== null) return;
  const end = once(server, "exit");
  server.kill();
  await end;
}
const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || "msedge",
  headless: true,
});
const ctx = await browser.newContext();
const page = await ctx.newPage();
page.setDefaultTimeout(12000);
const button = (name, p = page) => p.getByRole("button", { name, exact: true });
const actions = [];
ctx.on("request", (r) => {
  if (r.url().endsWith("/api/workspace")) actions.push(r.postDataJSON().action);
});
async function send(name, p = page) {
  const action = {
    "Saved apps": "list",
    Open: "open",
    "Review fresh quote": "rerun",
    "Build my app": "plan",
    "Find next tool": "next",
    "Run for $0": "approve",
    "Save to library": "save",
    "Delete permanently": "delete",
  }[name];
  const [res] = await Promise.all([
    p.waitForResponse(
      (r) =>
        r.url().endsWith("/api/workspace") &&
        r.request().postDataJSON().action === action,
      { timeout: 180000 },
    ),
    button(name, p).click(),
  ]);
  const data = await res.json();
  if (!res.ok()) throw Error(data.error);
  return data;
}
const open = async (p) => {
  await p.goto(url);
  await send("Saved apps", p);
  return send("Open", p);
};
const reprice = async (p) => {
  await button("Run again", p).click();
  await p
    .locator(".input-fields input[type=text]")
    .first()
    .fill("camping tents");
  return send("Review fresh quote", p);
};
try {
  await start();
  await page.goto(url);
  await page
    .locator("form textarea")
    .fill(
      "Find product categories for yoga mats, then look up the full details and subcategories for a category I select by its slug.",
    );
  const initial = await send("Build my app");
  assert.equal(initial.price, 0);
  assert.ok(initial.remaining);
  const one = await send("Run for $0");
  assert.ok(one.rows.length);
  const detail = await send("Find next tool");
  assert.equal(detail.price, 0);
  const two = await send("Run for $0");
  console.log(initial.source, one.rows.length, detail.source, two.rows.length);
  assert.equal(two.cost, 0);
  assert.equal(one.cost, 0);
  await button("Save app").click();
  await page.getByLabel("App name").fill("My catalog");
  const saved = await send("Save to library");
  await button("Start another task").click();
  await page.locator("form textarea").waitFor();
  await stop();
  await start();
  const reopened = await open(page);
  assert.equal(reopened.ref.appId, saved.appId);
  assert.deepEqual(actions.slice(-2), ["list", "open"]);
  assert.deepEqual(
    reopened.steps.map((s) => s.result.rows),
    [one.rows, two.rows],
  );
  console.log("Restored both original steps after server restart");
  const other = await ctx.newPage();
  await open(other);
  const [a, b] = await Promise.all([reprice(page), reprice(other)]);
  assert.equal(a.id, b.id);
  assert.equal(a.price, 0);
  assert.equal(b.price, 0);
  const [r1, r2] = await Promise.all([
    send("Run for $0"),
    send("Run for $0", other),
  ]);
  const next = r1.rows ? r1 : r2;
  assert.ok(next.rows?.length);
  assert.equal(next.cost, 0);
  assert.notDeepEqual(next.rows, one.rows);
  assert.equal(next.saved.version, 2);
  console.log(
    "Both tabs shared a fresh quote",
    next.rows.length,
    "fresh records",
  );
  const follow = await send("Find next tool");
  assert.equal(follow.origin.parent, a.id);
  assert.notDeepEqual(follow.input, detail.input);
  assert.equal(follow.price, 0);
  const final = await send("Run for $0");
  assert.equal(final.cost, 0);
  assert.equal(final.saved.version, 3);
  const history = await send("Saved apps");
  assert.deepEqual(
    history.map((h) => h.version),
    [3, 2, 1],
  );
  assert.equal(history[0].receipts.length, 2);
  await button("Delete My catalog").click();
  await send("Delete permanently");
  console.log(
    "Passed changed inputs, fresh second-step binding, shared two-tab approval and preserved version history.",
  );
} finally {
  await browser.close();
  await stop();
}
