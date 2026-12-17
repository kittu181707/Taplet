import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { QuoteReview } from "../app/quote-review";
import type { Quote } from "../lib/workspace";

const base: Quote = {
  id: "private-id",
  step: 2,
  provider: "Provider",
  endpoint: "/private-endpoint",
  source: "Denoise record",
  title: "Clean recording",
  price: 0.012345,
  usageEstimate: 0.003579,
  token: "private-token",
  input: { body: { recordingUrl: "https://sfs.monid.ai/temporary-handle" } },
  basis: "$0.012345 per minute",
  operation: "Clean this recording",
  minutes: null,
  rejected: [],
  attempts: [],
  discovery: "",
  considered: 1,
  inspected: 1,
  expires: 0,
  reason: "",
};
const render = (quote: Quote) =>
  renderToStaticMarkup(createElement(QuoteReview, { quote }));

test("authorization cap remains distinct from estimated usage and no run happens here", () => {
  const html = render(base);
  assert.match(html, /Step 2 · Review quote/);
  assert.match(html, /Approval limit<\/span><b>\$0\.012345/);
  assert.match(html, /Estimated usage \$0\.003579/);
  assert.match(html, /Provider via Monid/);
  assert.match(html, /Temporary upload/);
  assert.match(html, /Paid from the shared Monid wallet/);
  assert.doesNotMatch(html, /private-|temporary-handle|<button/);
});

test("free and unfunded quotes retain truthful, separate states", () => {
  const free = render({
    ...base,
    price: 0,
    usageEstimate: undefined,
    input: {},
  });
  assert.match(free, /Run charge<\/span><b>\$0\.00/);
  assert.match(free, /No parameters required/);
  assert.doesNotMatch(free, /Approval limit|funding/);
  const unfunded = render({
    ...base,
    token: "",
    funding: { unavailable: "Insufficient Monid credits for this step." },
  });
  assert.match(unfunded, /Approval limit/);
  assert.match(unfunded, /Insufficient Monid credits for this step\./);
  assert.doesNotMatch(unfunded, /shared Monid wallet|<button/);
});

test("the already-visible app heading is not repeated inside its own quote", () => {
  const html = render({ ...base, title: base.source });
  assert.match(html, /<strong>Provider<\/strong>/);
  assert.match(html, /Run through Monid/);
  assert.doesNotMatch(html, /Denoise record/);
  assert.match(html, /Approval limit<\/span><b>\$0\.012345/);
});
