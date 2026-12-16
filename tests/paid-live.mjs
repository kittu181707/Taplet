// Opt-in only. One chargeable forecast from a fresh, ordinary browser.
// Set MONID_TEST_CHARGE to the approved dollar amount before running.
import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { balance } from "../server/billing.ts";
const approved = Number(process.env.MONID_TEST_CHARGE);
assert.ok(
  approved > 0,
  "A positive live test charge must be explicitly configured.",
);
const url = process.env.LIVE_URL
  ? new URL(process.env.LIVE_URL).origin
  : "http://127.0.0.1:" + Number(process.env.PORT || 3000);
if (process.env.LIVE_URL) assert.ok(url.startsWith("https://"));
const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || "msedge",
  headless: true,
});
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
const click = (name) => page.getByRole("button", { name, exact: true }).click();
async function submit(name, action) {
  const [res] = await Promise.all([
    page.waitForResponse(
      (r) =>
        r.url().endsWith("/api/workspace") &&
        r.request().postDataJSON().action === action,
      { timeout: 210000 },
    ),
    click(name),
  ]);
  const data = await res.json();
  if (!res.ok() && !data.guided) throw Error(data.error);
  return data;
}
const capture = async (name) => {
  if (process.env.CAPTURE_BILLING)
    await page.screenshot({
      path: process.env.CAPTURE_BILLING + name + ".png",
      fullPage: true,
    });
};
try {
  await page.goto(url);
  await page
    .getByLabel("Describe your task")
    .fill(
      "Get a 3-day daily weather forecast for Lisbon, Portugal from Open-Meteo. Compare daily maximum and minimum temperatures and rain chances.",
    );
  let quote = await submit("Build my app", "plan");
  if (quote.guided) {
    console.log("Using guided search in a fresh session.");
    await page
      .getByLabel("Tool search")
      .fill("Open-Meteo daily weather forecast");
    const guide = await submit("Find tools", "guide");
    const index = guide.options.findIndex(
      (o) => o.name === "Get Weather Forecast" && o.price === approved,
    );
    assert.ok(
      index >= 0,
      "The approved tool and price must still be available.",
    );
    await page.locator(".option").nth(index).click();
    const field = (name) =>
      page
        .locator(".input-fields label")
        .filter({ hasText: name })
        .locator("input");
    await field(/place/i).fill("Lisbon");
    await field(/days/i).fill("3");
    quote = await submit("Review fresh quote", "plan");
  }
  console.log("Discovered", quote.source, quote.price, quote.input);
  assert.equal(quote.provider, "crawl4ai");
  assert.equal(quote.endpoint, "/open-meteo/forecast");
  assert.equal(quote.price, approved);
  assert.ok(quote.token);
  assert.ok(quote.funding.available >= approved);
  assert.match(quote.input.body.place, /Lisbon/i);
  await page.locator(".quote .funding").waitFor();
  await capture("quote");
  const api = (body) =>
    page.request.post(url + "/api/workspace", {
      headers: { origin: url },
      data: body,
    });
  const wrong = await api({
    action: "approve",
    token: quote.token,
    approvedPrice: 0,
  });
  assert.equal(wrong.status(), 422);
  const before = await balance();
  console.log("Before (microdollars)", before);
  let result = await submit("Approve $" + approved + " & run", "approve");
  if (result.status === "waiting") {
    await page.locator(".bill").waitFor({ timeout: 210000 });
    const restore = await api({ action: "restore", id: quote.id });
    assert.equal(restore.status(), 200);
    result = await restore.json();
  }
  // A run can settle a few seconds before the wallet read reflects it.
  let after = await balance();
  for (let i = 0; i < 8 && after.available === before.available; i++) {
    await new Promise((resolve) => setTimeout(resolve, 2000));
    after = await balance();
  }
  console.log(
    "After (microdollars)",
    after,
    "Receipt",
    result.cost,
    "USD. Records",
    result.rows?.length,
  );
  assert.equal(result.cost, approved);
  assert.equal(before.available - after.available, Math.round(approved * 1e6));
  assert.ok(result.receiptId);
  assert.ok(result.rows.length > 0);
  await page.locator(".desk aside").waitFor();
  assert.match(await page.locator(".bill").innerText(), /Charged/);
  assert.ok(
    await page.evaluate(() => document.documentElement.scrollWidth <= 390),
  );
  await capture("receipt");
  await page.reload();
  await page.locator(".bill").waitFor();
  assert.ok(
    (await page.locator(".bill").innerText()).includes(String(approved)),
  );
  console.log(
    "Passed public price, approval, debit, mobile receipt and restore",
  );
} finally {
  await browser.close();
}
