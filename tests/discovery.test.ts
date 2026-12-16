import { test } from "node:test";
import assert from "node:assert/strict";
import { z } from "zod";
import { discover, execute, candidates, guide } from "../server/engine";
import {
  validateInput,
  detail,
  checkData,
  publicScope,
} from "../server/schema";
import { project, sourceText } from "../server/contracts";
import { csv } from "../lib/workspace";

const price = { type: "PER_CALL", amount: { currency: "USD", value: 0 } };
const found = {
  provider: "unknown",
  endpoint: "/collection/{code}",
  displayName: "Collection metadata",
  price,
};
const info = {
  ...found,
  input: {
    pathParams: {
      type: "object",
      required: ["code"],
      properties: { code: { type: "string", pattern: "^[A-Z]+$" } },
    },
    queryParams: {
      type: "object",
      properties: { count: { type: "integer", minimum: 1, maximum: 5 } },
    },
    bodyType: "json",
    body: {
      type: "object",
      properties: {
        labels: {
          type: "array",
          items: { type: "string", enum: ["active", "past"] },
        },
      },
      additionalProperties: false,
    },
  },
};
const input = {
  pathParams: { code: "ABC" },
  queryParams: { count: 3 },
  body: { labels: ["active"] },
};
const task = {
  title: "Collections",
  discovery: "collection lookup",
  alternative: "metadata catalog",
  minutes: null,
};
const pick = {
  index: 0,
  input,
  reason: "returns metadata",
};
function answers(...a: unknown[]) {
  return async <T>(_: string, _data: unknown, validator: z.ZodType<T>) =>
    validator.parse(a.shift());
}
const query = async (path: string) =>
  path === "inspect" ? info : { items: [found] };
test("guided tools are matched to live schemas, rechecked, and bound to a real upstream field without inference", async () => {
  const parent = {
    id: "prior",
    source: "Lookup",
    step: 1,
    row: { id: "1", title: "ABC", byline: "" },
  };
  const list = await guide("lookup", 0, parent, query);
  const { key, parameters } = list.options[0];
  assert.deepEqual(
    parameters.map((p) => p.key),
    ["code", "count"],
  );
  const ref = list.fields!.find((f) => f.name === "title")!.ref;
  const chosen = { query: "lookup", key, input: { pathParams: { code: ref } } };
  const next = await discover(
    "fetch details",
    0,
    query,
    answers(),
    parent,
    chosen,
  );
  assert.equal(next.quote.input.pathParams?.code, "ABC");
  assert.equal(next.quote.origin?.row, "1");
  await assert.rejects(
    discover("no link", 0, query, answers(), parent, { ...chosen, input }),
    /compatible field/,
  );
  await assert.rejects(
    discover("missing", 0, query, answers(), undefined, {
      ...chosen,
      input: {},
    }),
    /required field/,
  );
  await assert.rejects(
    discover("wrong", 0, query, answers(), undefined, {
      ...chosen,
      input: { pathParams: { code: "123" } },
    }),
    /pattern/,
  );
  const changed = async (path: string) =>
    path === "inspect"
      ? { ...info, price: { ...price, amount: { currency: "USD", value: 1 } } }
      : query(path);
  await assert.rejects(
    discover("stale", Infinity, changed, answers(), parent, chosen),
    /changed/,
  );
  await assert.rejects(
    discover("injected", 0, query, answers(), parent, {
      ...chosen,
      key: "other",
    }),
    /changed/,
  );
});
test("unseen operation flows through path, query and body with the inspected types", async () => {
  const { quote, schema, goal } = await discover(
    "show ABC",
    0,
    query,
    answers(task, pick),
  );
  assert.deepEqual(quote.input, input);
  const result = await execute(
    { ...quote, schema, goal, id: "attempt" },
    async (path, payload, key) => {
      if (path === "inspect") return info;
      assert.equal(path, "run");
      assert.equal(key, "attempt");
      assert.deepEqual(payload, {
        provider: found.provider,
        endpoint: found.endpoint,
        input,
        maxCost: 0,
      });
      return {
        status: "COMPLETED",
        output: { records: [{ name: "One", active: true, total: 5 }] },
      };
    },
  );
  assert.equal(result.rows[0].fields?.active, true);
  assert.equal(result.rows[0].url, undefined);
  assert.match(csv(result.rows), /true/);
});
test("a bad first match triggers one reformulation and ignores duplicate offers", async () => {
  let searches = 0;
  const bad = {
    ...found,
    endpoint: "/other",
    displayName: "Unrelated statistics",
  };
  const output = await discover(
    "show ABC",
    0,
    async (path, data) => {
      if (path === "inspect") return { ...info, ...(data as object) };
      return { items: ++searches === 1 ? [bad] : [bad, found] };
    },
    answers(task, { ...pick, index: -1 }, pick),
  );
  assert.equal(searches, 2);
  assert.deepEqual(output.quote.attempts, [task.discovery, task.alternative]);
  assert.equal(output.quote.considered, 2);
  assert.match(output.quote.rejected.join(), /Unrelated statistics/);
});
test("clarifications and refusals need no placeholder execution fields", async () => {
  let called = false;
  const stop = async () => {
    called = true;
    throw Error("unexpected search");
  };
  await assert.rejects(
    discover(
      "show my file",
      0,
      stop,
      answers({
        title: null,
        discovery: null,
        clarification: "Attachments are unavailable.",
      }),
    ),
    /Attachments/,
  );
  assert.equal(called, false);
  await assert.rejects(
    discover(
      "find this record",
      0,
      query,
      answers(task, { missing: "identifier" }),
    ),
    /required identifier/,
  );
  await assert.rejects(
    discover("other", 0, query, answers(task, { index: -1 })),
    /No compatible tool/,
  );
});
test("presentation stays on the same artifact while real downstream lookups stay attached", async () => {
  const goal = "Find the record and make a table";
  const local = await discover(
    goal,
    0,
    query,
    answers(
      { ...task, operation: "Find the record", remaining: "Make a table" },
      { ...pick, followup: "local" },
    ),
  );
  assert.equal(local.quote.operation, goal);
  assert.equal(local.quote.remaining, undefined);
  const remote = await discover(
    "Find and load",
    0,
    query,
    answers(
      { ...task, operation: "Find the record", remaining: "Fetch the details" },
      { ...pick, followup: "lookup" },
    ),
  );
  assert.equal(remote.quote.remaining, "Fetch the details");
  assert.equal(remote.quote.operation, "Find the record");
});
test("a required missing input prompts without execution", async () => {
  await assert.rejects(
    discover("show it", 0, query, answers(task, { ...pick, input: {} })),
    /required field.*code/,
  );
});
test("one repair can recover a type mismatch", async () => {
  const x = await discover(
    "show ABC",
    0,
    query,
    answers(
      task,
      { ...pick, input: { ...input, queryParams: { count: "3" } } },
      pick,
    ),
  );
  assert.equal(x.quote.input.queryParams?.count, 3);
});
test("rejects extra parameters, forbidden paths, nested enum, range and type errors", () => {
  const d = detail.parse(info);
  for (const bad of [
    { pathParams: { code: "../x" } },
    { pathParams: { code: "lowercase" } },
    { queryParams: { count: "3" } },
    { queryParams: { count: 10 } },
    { queryParams: { extra: 4 } },
    { body: { labels: ["unused"] } },
    { body: { secret: "s" } },
  ]) {
    assert.throws(() => validateInput(d, { ...input, ...bad }));
  }
  assert.throws(() =>
    validateInput(detail.parse({ ...info, input: {} }), input),
  );
});
test("a schema change invalidates the signed input even when still valid", async () => {
  const x = await discover("show ABC", 0, query, answers(task, pick));
  const changed = structuredClone(info);
  changed.input.queryParams.properties.count.maximum = 10;
  let calls = 0;
  await assert.rejects(
    execute(
      { ...x.quote, schema: x.schema, goal: x.goal, id: "abc" },
      async () => {
        calls++;
        return changed;
      },
    ),
    /changed/,
  );
  assert.equal(calls, 1);
});
test("a fixed-price candidate needs a wallet reservation to execute", async () => {
  const paid = {
    ...info,
    price: { ...price, amount: { currency: "USD", value: 0.02 } },
  };
  const send = async (path: string) =>
    path === "inspect" ? paid : { items: [paid] };
  assert.equal((await candidates("test", 0.01, send)).inspected, 0);
  const selected = await discover("show ABC", 0.05, send, answers(task, pick));
  assert.equal(selected.quote.price, 0.02);
  await assert.rejects(
    execute(
      {
        ...selected.quote,
        schema: selected.schema,
        goal: selected.goal,
        id: "none",
      },
      async () => assert.fail(),
    ),
    /disabled/,
  );
});
test("one bad inspection does not block another eligible candidate", async () => {
  const other = { ...found, endpoint: "/offline" };
  const result = await candidates("test", 0, async (path, data) => {
    if (path !== "inspect") return { items: [other, found] };
    if ((data as typeof other).endpoint === other.endpoint)
      throw Error("offline");
    return info;
  });
  assert.equal(result.options.length, 1);
  assert.match(result.rejected[0], /unavailable/);
});
test("credentials and local URLs stay out of planner inputs", () => {
  for (const v of [
    "https://127.0.0.1/file",
    "https://user:pass@example.com",
    "https://localhost/",
    "http://foo",
    "abc@example.org",
    { api_key: "abc" },
  ])
    assert.throws(() => checkData(v));
});
test("generic records, nested values and scalar outputs require no links", () => {
  assert.equal(
    project({
      data: {
        items: [
          { name: "A", count: 0 },
          { name: "B", count: 2 },
        ],
      },
    }).rows.length,
    2,
  );
  assert.equal(
    project({ amount: 0, details: { valid: false } }).rows[0].fields?.[
      "details.valid"
    ],
    false,
  );
  assert.equal(
    project("unstructured content").rows[0].title,
    "unstructured content",
  );
  assert.equal(project({ items: [] }).rows.length, 0);
  assert.ok(project(Array.from({ length: 101 }, (_, i) => i)).notice);
});
test("an identified detail keeps its own values when a metadata array is larger", () => {
  const details = {
    slug: "item",
    specs: Array.from({ length: 6 }, (_, i) => ({ name: "size " + i })),
    title: "Chosen item",
    children: [],
    available: false,
  };
  const { rows } = project(details);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].title, details.title);
  assert.equal(rows[0].fields?.available, false);
  assert.equal(rows[0].fields?.["children.length"], 0);
  assert.equal(project({ results: details.specs, total: 6 }).rows.length, 6);
});
test("public descriptions can mention business contact fields while private lookups remain blocked", () => {
  assert.equal(
    publicScope("Place listings", "Returns name, address, phone."),
    true,
  );
  assert.equal(publicScope("Search phone numbers"), false);
  assert.equal(publicScope("List your machines"), false);
  assert.equal(publicScope("Search people"), false);
});
test("unavailable tools do not reach inspection and source downloads drop secret keys", async () => {
  const out = await candidates("test", 0, async (p) => {
    assert.equal(p, "discover/endpoints");
    return { items: [{ ...found, metrics: { status: "outage" } }] };
  });
  assert.equal(out.inspected, 0);
  assert.match(out.rejected[0], /outage/);
  assert.deepEqual(
    JSON.parse(sourceText({ data: [{ api_key: "redacted", token_count: 4 }] })),
    { data: [{ token_count: 4 }] },
  );
});
