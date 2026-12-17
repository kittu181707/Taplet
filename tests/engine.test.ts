import { test } from "node:test";
import assert from "node:assert/strict";
import { candidates, discover, sign, verify, execute } from "../server/engine";
import type { z } from "zod";
import { normalize } from "../server/contracts";
import { fingerprint, detail as spec } from "../server/schema";
import { fit, csv } from "../lib/workspace";

process.env.MONID_API_KEY = "unit-test-only";
const price = { type: "PER_CALL", amount: { value: 0, currency: "USD" } };
const target = { provider: "test", endpoint: "/a" };
const card = {
  ...target,
  price,
  displayName: "Content search",
  displayDescription: "Search public articles.",
};
const detail = {
  ...target,
  price,
  input: {
    bodyType: "json",
    body: {
      type: "object",
      required: ["query"],
      properties: { query: { type: "string", maxLength: 20 } },
    },
  },
};
const ticket = {
  ...target,
  input: { body: { query: "example" } },
  price: 0,
  rejected: [],
  attempts: ["test"],
  schema: fingerprint(spec.parse(detail)),
  id: "example",
  step: 1,
  operation: "example",
  title: "example",
  minutes: 20,
  discovery: "test",
  source: "test",
  considered: 1,
  inspected: 1,
  expires: Date.now() + 60000,
  reason: "test",
  goal: "test",
};
const output = {
  videos: [
    { title: "A", url: "https://example.com/a", durationSeconds: 420 },
    { title: "B", url: "https://example.com/b", durationSeconds: 640 },
    { title: "C", url: "https://example.com/c" },
  ],
};
const rows = normalize(output);

test("only inspect eligible public tools from read-only discovery", async () => {
  const items = [
    {
      ...card,
      endpoint: "/restricted",
      displayName: "Search profiles",
      displayDescription: "Search profiles",
    },
    { ...card, endpoint: "/metered", price: { ...price, type: "PER_UNIT" } },
    card,
  ];
  const result = await candidates("search", 0, async (path, body) => {
    if (path === "discover/endpoints") {
      assert.deepEqual(body, { q: "search", readonly: true, limit: 25 });
      return { items };
    }
    assert.equal(path, "inspect");
    return detail;
  });
  assert.equal(result.considered, 3);
  assert.equal(result.inspected, 1);
  assert.equal(result.options.length, 1);
});
test("discovery binds a time budget only from the original request", async () => {
  const send = async (path: string) => {
    if (path === "discover/endpoints") return { items: [card] };
    assert.equal(path, "inspect");
    return detail;
  };
  const infer = async <T>(
    prompt: string,
    _data: unknown,
    schema: z.ZodType<T>,
  ) =>
    schema.parse(
      prompt.startsWith("Plan public")
        ? {
            title: "Search public records",
            operation: "Fit the set into 15 minutes total",
            discovery: "article search",
            alternative: "search articles",
            minutes: 15,
          }
        : {
            index: 0,
            reason: "Matches the records requested",
            input: { body: { query: "example" } },
          },
    );
  for (const [request, expected] of [
    ["Compare the records by duration", null],
    ["Find records less than 5 minutes per item", null],
    ["Fit this set into 20 minutes total", 20],
  ] as const) {
    const result = await discover(request, 0, send, infer);
    assert.equal(result.quote.minutes, expected);
  }
});
test("expired, altered and wrong-session approvals fail", () => {
  const token = sign(ticket, "a");
  assert.deepEqual(verify(token, "a"), ticket);
  assert.throws(() => verify(token, "b"));
  assert.throws(() => verify("x" + token, "a"));
  assert.throws(() => verify(sign({ ...ticket, expires: 0 }, "a"), "a"));
});
test("rechecking excludes paid, metered, mismatched or changed inputs", async () => {
  for (const input of [
    { price: { ...price, amount: { value: 0.01, currency: "USD" } } },
    { price: { ...price, type: "PER_RESULT" } },
    { endpoint: "/b" },
    { input: null },
  ]) {
    let runs = 0;
    await assert.rejects(
      execute(ticket, async (path) => {
        if (path === "run") runs++;
        return { ...detail, ...input };
      }),
      /changed/,
    );
    assert.equal(runs, 0);
  }
});
test("zero ceiling and same approval key on every attempt, use artifact length", async () => {
  for (let i = 0; i < 2; i++) {
    const r = await execute(ticket, async (path, body, id) => {
      if (path === "inspect") return detail;
      assert.deepEqual(body, {
        ...target,
        input: { body: { query: "example" } },
        maxCost: 0,
      });
      assert.equal(id, ticket.id);
      return { status: "COMPLETED", resultCount: 1, output };
    });
    assert.equal(r.rows.length, 3);
    assert.equal(r.cost, null);
    assert.equal(r.rows[0].seconds, 420);
  }
});
test("blocked response never becomes an empty success", async () => {
  await assert.rejects(
    execute(ticket, async (path) =>
      path === "inspect" ? detail : { status: "BLOCKED" },
    ),
    /blocked/,
  );
});
test("fit skips missing duration and stays within the budget", () => {
  assert.equal(fit(rows, 20).length, 2);
  assert.deepEqual(
    fit(rows, 8).map((r) => r.title),
    ["A"],
  );
  assert.equal(fit(rows, 5).length, 0);
  assert.equal(fit(rows, null).length, 3);
});
test("untrusted links, duplicates and CSV formulas are neutralized", () => {
  assert.deepEqual(
    normalize({
      items: [
        ...output.videos,
        ...output.videos,
        { title: "bad", url: "javascript:bad" },
      ],
    }),
    rows,
  );
  assert.ok(csv([{ ...rows[0], title: '=1,"two"' }]).includes(`"'=1,""two"""`));
  assert.deepEqual(normalize({ items: [] }), []);
});
