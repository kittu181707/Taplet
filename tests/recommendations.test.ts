import { test } from "node:test";
import assert from "node:assert/strict";
import { catalogQuery, recommend, dataGuide } from "../server/discovery";
import { studioTicket } from "../server/studio";
import type { Transport } from "../server/engine";
import type { Infer } from "../server/presentation";

function candidate(provider: string, index: number) {
  return {
    provider,
    endpoint: "/op" + index,
    displayName: "Generate Audio",
    displayDescription: "Generate audio from text",
    description: "Generate audio from text",
    method: "POST",
    metrics: { status: "healthy", runTimeMs: { p50: index * 1000 } },
    input: {
      body: {
        type: "object",
        required: ["text"],
        properties: {
          text: { type: "string" },
          pace: { type: "number", minimum: 0, maximum: 1 },
        },
      },
    },
    price: {
      type: "PER_UNIT",
      unit: "byte",
      per: 1000,
      amount: { value: 0.01, currency: "USD" },
    },
  };
}
function catalog(
  items: ReturnType<typeof candidate>[],
  query?: string,
): Transport {
  return async (path, payload) => {
    const data = payload as { endpoint?: string; q?: string };
    if (path === "discover/endpoints")
      return { items: query && query !== data.q ? [] : items };
    if (path === "inspect")
      return items.find((item) => item.endpoint === data.endpoint);
    throw Error("No execution allowed");
  };
}
test("three verified choices keep catalog rates and independent OpenUI layouts", async () => {
  const items = ["first", "first", "second", "third", "fourth"].map(candidate);
  const send = catalog(items);
  const infer: Infer = async (_prompt, data, schema) => {
    if ("records" in (data as object))
      return schema.parse({
        matches: [1, 0, 1, 2, 3, 999],
        remaining: "transcribe it",
      });
    return schema.parse({
      index: 0,
      layout: "canvas",
      lead: [0, 900],
      price: -999,
      alternatives: [
        { index: 1, layout: "grid", featured: [1] },
        { index: 2, layout: "focus" },
      ],
    });
  };
  const g = await recommend(
    "Generate audio and transcribe it",
    Infinity,
    send,
    infer,
  );
  assert.equal(g.choose, true);
  assert.deepEqual(
    g.options.map((o) => o.provider),
    ["second", "first", "third"],
  );
  assert.equal(g.options[0].studio?.rate, "$0.01 / 1000 bytes");
  assert.equal(g.options[0].medianMs, 2000);
  assert.deepEqual(g.options[0].studio?.lead, [0]);
  assert.equal(g.options[1].studio?.fields[1].featured, true);
  assert.ok(g.options.every((o) => o.studio?.remaining === "transcribe it"));
});
test("a discovery retry carries the full goal and authenticates the exact alternate search", async () => {
  const goal = "Create " + "a custom ".repeat(18) + "narration from text";
  const retry = "generate audio from text";
  const send = catalog([candidate("unseen", 1)], retry);
  const goals: string[] = [];
  const infer: Infer = async (_prompt, data, schema) => {
    const d = data as { query: string; records?: unknown[] };
    goals.push(d.query);
    return schema.parse(
      d.records
        ? d.records.length
          ? { matches: [0] }
          : { matches: [], retry }
        : { index: 0, layout: "canvas" },
    );
  };
  const g = await recommend(goal, Infinity, send, infer);
  assert.equal(g.choose, false);
  assert.equal(g.options.length, 1);
  assert.ok(catalogQuery(goal).length <= 120);
  assert.ok(catalogQuery(goal).endsWith("narration from text"));
  assert.deepEqual(goals, [goal, goal, goal]);
  const o = g.options[0];
  assert.equal(o.query, retry);
  const selection = {
    query: o.query!,
    studio: o.studio!,
    key: o.key,
    input: { body: { text: "é" } },
  };
  const ticket = await studioTicket(goal, selection, Infinity, send);
  assert.equal(ticket.discovery, retry);
  assert.equal(ticket.price, 0.00002);
  await assert.rejects(
    studioTicket(
      goal,
      { ...selection, query: "different query" },
      Infinity,
      send,
    ),
    /listing/,
  );
});
test("no matches are invented and outages retain a usable subset of inspected candidates", async () => {
  const send = catalog(["first", "second", "third", "fourth"].map(candidate));
  const q = "Generate audio from text";
  const empty = await recommend(q, Infinity, send, async (_p, _d, s) =>
    s.parse({ matches: [] }),
  );
  assert.deepEqual(empty.options, []);
  const fallback = await recommend(q, Infinity, send, async () => {
    throw Error("quota");
  });
  assert.equal(fallback.options.length, 3);
  assert.ok(fallback.choose);
  const data = dataGuide(q, {
    ...fallback,
    fields: [{ ref: "ref", name: "Name", type: "string" }],
  });
  assert.equal(data.fields?.[0].ref, "ref");
});
