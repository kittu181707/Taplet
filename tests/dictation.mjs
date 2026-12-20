// Simulate speech callbacks without requesting a real microphone or making a tool call.
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || "msedge",
});
try {
  const page = await browser.newPage({ viewport: { width: 375, height: 812 } });
  const errors = [],
    calls = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route("**/recent-apps*", (r) => r.fulfill({ json: [] }));
  await page.route("**/catalog-preview", (r) => r.fulfill({ json: [] }));
  await page.route("**/api/workspace", (r) => {
    calls.push(r.request().method());
    return r.abort();
  });
  await page.addInitScript(() => {
    window.SpeechRecognition = class {
      start() {
        window.testSpeech = this;
        this.onstart();
      }
      stop() {
        this.onend();
      }
      abort() {
        this.onerror({ error: "aborted" });
        this.onend();
      }
      speak(text) {
        this.onresult({ results: [[{ transcript: text }]] });
      }
    };
  });
  await page.goto(
    process.env.LIVE_URL || "http://127.0.0.1:" + (process.env.PORT || 3000),
  );
  const input = page.getByLabel("Describe your task");
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  const start = () => click("Dictate task");
  assert.equal(await page.locator(".hero select, .hero canvas").count(), 0);
  await start();
  assert.equal(await page.locator(".signal").count(), 0);
  await click("Stop dictation");
  assert.equal(await page.locator(".signal").count(), 0);
  await input.fill("Look for");
  await start();
  assert.equal(await page.locator(".dictate .voice-wave i").count(), 5);
  assert.equal(await page.locator(".dictate svg").count(), 0);
  await page.evaluate(() => window.testSpeech.speak("a cookbook"));
  await page.waitForFunction(
    () => document.querySelector("textarea").value === "Look for a cookbook",
  );
  assert.equal(await input.isEditable(), false);
  await input.press("Enter");
  assert.equal(await page.locator(".launch").isDisabled(), true);
  await click("Stop dictation");
  assert.equal(await page.locator(".dictate .voice-wave").count(), 0);
  assert.equal(await page.locator(".dictate svg").count(), 1);
  assert.equal(await input.inputValue(), "Look for a cookbook");
  assert.equal(await input.isEditable(), true);
  await start();
  await page.evaluate(() => window.testSpeech.speak("another"));
  await page.keyboard.press("Escape");
  await page.evaluate(() => window.testSpeech.speak("ignore stale result"));
  assert.equal(await input.inputValue(), "Look for a cookbook");
  await start();
  await page.evaluate(() => {
    window.testSpeech.onerror({ error: "not-allowed" });
    window.testSpeech.onend();
  });
  await page.getByText(/Allow microphone/).waitFor();
  assert.equal(await input.inputValue(), "Look for a cookbook");
  await start();
  await page.evaluate(() => {
    window.testSpeech.speak("abc ".repeat(150));
    window.testSpeech.onend();
  });
  await page.getByText(/first 500/).waitFor();
  assert.equal((await input.inputValue()).length, 500);
  await page.evaluate(() => {
    window.SpeechRecognition = undefined;
    window.webkitSpeechRecognition = undefined;
  });
  await start();
  await page.getByText(/isn’t supported/).waitFor();
  await input.fill("Typed instead");
  assert.equal(await page.locator(".launch").isEnabled(), true);
  assert.deepEqual(calls, []);
  assert.deepEqual(errors, []);
  console.log(
    "Passed dictation transcript, manual stop, cancellation, stale events, permission denial, length and unsupported-browser fallback.",
  );
} finally {
  await browser.close();
}
