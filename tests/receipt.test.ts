import assert from "node:assert/strict";
import test from "node:test";
import { createElement, type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { JobReceipt } from "../app/job-receipt";

type Line = ComponentProps<typeof JobReceipt>["steps"][number];
function line(step: number, price: number, cost?: number | null) {
  return {
    phase: "done" as const,
    quote: {
      step,
      price,
      source: "Tool " + step,
      provider: "Provider " + step,
    },
    result: { cost, receiptId: "private-id", sourceJSON: "private-input" },
  };
}
const words = (html: string) => html.replace(/<[^>]*>/g, "");
function render(...steps: Line[]) {
  return renderToStaticMarkup(createElement(JobReceipt, { steps }));
}

test("single steps stay compact; a reported zero is different from an unknown cost", () => {
  assert.equal(render(line(1, 0, 0)), "");
  const paid = render(line(1, 0.02, 0));
  assert.doesNotMatch(paid, /<details/);
  assert.match(paid, /Charged \$0\.00/);
  assert.match(render(line(1, 0.02)), /Charge unconfirmed/);
});

test("chain itemizes actual Monid charges and limits without exposing raw data", () => {
  const html = render(
    line(1, 0.02, 0.01),
    line(2, 0.001, 0.000117),
    line(3, 0, 0),
  );
  assert.match(html, /Task total \$0\.010117/);
  assert.match(html, /Monid receipt · 3 steps/);
  assert.match(html, /<svg[^>]*class="[^"]*\breceipt-icon\b/);
  assert.doesNotMatch(html, /receipt-note/);
  assert.match(
    words(html),
    /Tool 1.*Provider 1.*Approved max \$0\.02 · Charged \$0\.01/,
  );
  assert.match(
    words(html),
    /Tool 2.*Provider 2.*Approved max \$0\.001 · Charged \$0\.000117/,
  );
  assert.match(
    words(html),
    /Tool 3.*Provider 3.*Approved max \$0\.00 · Charged \$0\.00/,
  );
  assert.doesNotMatch(html, /private-|<details[^>]* open/);
});

test("missing or invalid actuals never turn into a free call or a partial total", () => {
  const a = line(1, 0.02, 0.01);
  for (const cost of [null, undefined, NaN, Infinity, -1, 0.0000001, 1e40]) {
    const html = render(a, line(2, 0.01, cost));
    assert.match(html, /Total pending/);
    assert.match(html, /Charge unconfirmed/);
    assert.match(html, /A completed step has no confirmed charge\./);
    assert.doesNotMatch(html, /Task total|Charged \$0\.00/);
  }
  assert.match(
    render(a, { ...line(2, 0.01), result: undefined }),
    /Total pending/,
  );
});

test("review is not a charge; waiting and failed paid steps prevent a final total", () => {
  const done = [line(1, 0.01, 0.01), line(2, 0, 0)];
  const next = line(3, 0.04);
  const review = render(...done, { ...next, phase: "review" });
  assert.match(review, /Task total \$0\.01/);
  assert.doesNotMatch(review, /Tool 3|Provider 3|\$0\.04/);
  for (const [phase, reason] of [
    ["waiting", /Waiting for the result of step 3\./],
    ["failed", /Step 3 failed\. Its charge is unconfirmed\./],
  ] as const) {
    const html = render(...done, { ...next, phase });
    assert.match(html, /Total pending/);
    assert.match(html, reason);
    assert.doesNotMatch(html, /Task total|Tool 3/);
  }
});

test("pending and reported states are distinct even for the same chain", () => {
  const first = line(1, 0.003, 0.002879);
  assert.match(render(first), /data-charge="reported"/);
  assert.match(render(first, line(2, 0.003)), /data-charge="pending"/);
  assert.match(
    render(first, line(2, 0.003, 0.000117)),
    /Task total \$0\.002996/,
  );
});
