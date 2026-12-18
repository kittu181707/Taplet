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
  let calls = 0;
  const infer: Infer = async (_prompt, data, schema) => {
    calls++;
    assert.ok("records" in (data as object));
    return schema.parse({
      matches: [1, 0, 1, 2, 3, 999],
      remaining: "transcribe it",
      forms: [
        { index: 1, layout: "canvas", lead: [0, 900], price: -999 },
        { index: 0, layout: "grid", featured: [1] },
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
  assert.equal(calls, 1);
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
  assert.equal(g.choose, true);
  assert.equal(g.options.length, 1);
  assert.ok(catalogQuery(goal).length <= 120);
  assert.ok(catalogQuery(goal).endsWith("narration from text"));
  assert.deepEqual(goals, [goal, goal]);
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

test("inline OpenUI match uses public schema, narrows verified shortcuts and preserves every binding", async () => {
  const form = 'root = Controls([Entry("0")], "focus", "0")';
  const choices = await recommend(
    "Find dates in Portugal in March 2028",
    Infinity,
    catalog([]),
    async (_p, _d, s) =>
      s.parse({
        matches: [
          {
            index: 0,
            program: form,
            reuse: [
              { field: "country", text: "PT" },
              { field: 2, choice: 1 },
              { field: 1, text: "2028" },
            ],
          },
        ],
      }),
    async () => ({
      options: [
        {
          key: "abc",
          price: 0,
          name: "Dates",
          summary: "Public dates",
          parameters: [
            {
              section: "queryParams",
              key: "country",
              kind: "string",
              optional: false,
              help: "ISO two-letter country code",
            },
            {
              section: "queryParams",
              key: "year",
              kind: "integer",
              optional: true,
            },
            {
              section: "queryParams",
              key: "format",
              kind: "string",
              optional: true,
              choices: ["json", "csv"],
            },
          ],
        },
      ],
    }),
  );
  const [option] = choices.options;
  assert.equal(option.studio, undefined);
  assert.equal(option.form?.designSource, "model");
  assert.deepEqual(
    option.form?.fields.map((f) => f.reuse),
    ["PT", "2028", undefined],
  );
  assert.match(
    option.form!.program,
    /Quantity\("1"\).*Choices\("2"\).*RequestFit/,
  );
});
test("a primary layout keeps optional outputs and ignores missing or invented references", async () => {
  const { arrange, presentation, withRequest } =
    await import("../server/presentation");
  const { composition } = await import("../lib/studio");
  const fields = Array.from({ length: 29 }, (_, i) => ({
    key: "setting_" + i,
    kind: "string" as const,
    optional: i !== 0,
    section: "body" as const,
  }));
  Object.assign(fields[28], { key: "target_formats", choices: ["a", "b"] });
  const plan = (program: string) =>
    arrange(
      {
        fields,
        provider: "test",
        endpoint: "test",
        metered: false,
        rate: "Free",
        program: "",
      },
      presentation.parse({ program, featured: [1, 2] }),
    );
  const valid = plan('Controls([Entry("0")], "focus", "0")');
  assert.equal(valid.designSource, "model");
  assert.equal(composition(valid.fields, valid.layout, valid.lead).side[0], 28);
  assert.equal(valid.program.match(/(?:Entry|Choices)\(/g)?.length, 29);
  assert.equal(
    plan('Controls([Entry("0")], "focus", "2")').designSource,
    "schema",
  );
  assert.equal(
    plan('Controls([Mutation("0")], "focus", "0")').designSource,
    "schema",
  );
  const prompt = "Show me the available items";
  assert.equal(
    withRequest<import("../lib/studio").Control>([fields[1]], prompt, [
      { field: 0, text: prompt },
    ])[0].reuse,
    undefined,
  );
  const country: import("../lib/studio").Control = {
    ...fields[0],
    key: "country_code",
    maxLength: 2,
  };
  assert.equal(
    withRequest([country], "Nothing here", [{ field: 0, text: "IN" }])[0].reuse,
    undefined,
  );
});

test("one ordinal form is validated against the selected record and canonicalized", async () => {
  const fixtures = catalog([candidate("first", 0), candidate("second", 1)]);
  const choice = async (program: string) =>
    recommend("Generate audio", Infinity, fixtures, async (_p, _d, z) =>
      z.parse({ matches: [1], forms: [{ index: 0, program }] }),
    );
  const good = await choice('root = Controls([Composer(0)], "focus", "0")');
  assert.equal(good.options[0].provider, "second");
  assert.equal(good.options[0].studio?.designSource, "model");
  assert.ok(good.options[0].studio?.program.includes('Composer("0")'));
  const literal = await choice(
    'root = Controls([Composer("Generate audio")], "focus", "0")',
  );
  assert.equal(literal.options[0].studio?.designSource, "schema");
  assert.ok(!literal.options[0].studio?.program.includes("Generate audio"));
  const bad = await choice('root = Controls([Mutation(0)], "focus", "0")');
  assert.equal(bad.options[0].studio?.designSource, "schema");
});
