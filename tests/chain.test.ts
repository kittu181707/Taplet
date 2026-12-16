import { maxSteps } from "../lib/workspace";
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { context, resolve } from "../server/bindings";
import {
  discover,
  decode,
  type Ticket,
  type Transport,
} from "../server/engine";
import { detail, fingerprint } from "../server/schema";
import { journal } from "../server/runs";

const parent = {
  step: 1,
  id: "original",
  source: "Custom lookup",
  row: {
    id: "1",
    title: "Keep me private",
    byline: "",
    fields: {
      code: 35771,
      archived: false,
      secret: "hidden",
      link: "http://localhost",
    },
  },
};
const refs = context(parent).fields;
const code = refs.find((r) => r.name === "code")!.ref;
const flag = refs.find((r) => r.name === "archived")!.ref;
const target = { provider: "catalog", endpoint: "/lookup" };
const spec = detail.parse({
  ...target,
  price: { type: "PER_CALL", amount: { value: 0, currency: "USD" } },
  input: {
    queryParams: {
      type: "object",
      required: ["lookup"],
      properties: { lookup: { type: "integer" } },
    },
  },
});
const ticket: Ticket = {
  ...target,
  source: "Lookup",
  title: "Collection details",
  id: "step",
  step: 2,
  operation: "Compare sizes",
  goal: "Compare sizes",
  schema: fingerprint(spec),
  input: { queryParams: { lookup: 35771 } },
  price: 0,
  minutes: null,
  discovery: "test",
  rejected: [],
  attempts: [],
  inspected: 1,
  considered: 1,
  expires: Date.now() + 60000,
  reason: "test",
};
const success = {
  status: "COMPLETED",
  runId: "run_1",
  output: { items: [{ title: "Example", size: 3 }] },
};
test("only metadata for safe public fields reaches discovery, typed nested references resolve exactly", () => {
  assert.deepEqual(
    refs.map((r) => r.name),
    ["title", "code", "archived"],
  );
  const { input, origin } = resolve(parent, {
    body: { points: [code], filter: { disabled: flag } },
  });
  assert.deepEqual(input, {
    body: { points: [35771], filter: { disabled: false } },
  });
  assert.deepEqual(origin.bindings, [
    { from: "code", to: "body.points[0]" },
    { from: "archived", to: "body.filter.disabled" },
  ]);
  for (const invalid of ["$ref999", "copy " + code, "guessed-id"])
    assert.throws(() => resolve(parent, { body: { x: invalid } }), /field/);
  assert.throws(() => context({ ...parent, step: maxSteps }), /limit/);
});

test("inspected schema rejects an incompatible handoff and repairs using the actual selected row", async () => {
  const send: Transport = async (path) =>
    path === "inspect"
      ? spec
      : { items: [{ ...spec, displayName: "Public collection lookup" }] };
  let choices = 0;
  const { quote } = await discover(
    "Use the selected code to compare sizes",
    0,
    send,
    async (_, data, schema) => {
      const prompt = JSON.stringify(data);
      assert.doesNotMatch(prompt, /35771|Keep me private|hidden/);
      return schema.parse(
        prompt.includes('"candidates"')
          ? {
              index: 0,
              reason: "Compatible",
              input: { queryParams: { lookup: choices++ ? code : flag } },
            }
          : {
              title: "Details",
              operation: "Compare sizes",
              discovery: "collection lookup",
              alternative: "search collections",
              minutes: null,
            },
      );
    },
    parent,
  );
  assert.equal(choices, 2);
  assert.equal(quote.step, 2);
  assert.equal(quote.origin?.parent, parent.id);
  assert.deepEqual(quote.input, ticket.input);
});

test("rejects unrelated responses, blocked operations, errors and timeouts", () => {
  for (const [change, reason] of [
    [{ runId: "wrong" }, /different/],
    [{ provider: "wrong" }, /different/],
    [{ status: "TIMED_OUT" }, /timed out/],
    [{ status: "BLOCKED" }, /blocked/],
    [{ status: "STOPPED" }, /stopped/],
    [{ providerResponse: { httpStatus: 404 } }, /HTTP 404/],
  ] as const) {
    assert.throws(
      () => decode({ ...success, ...change }, ticket, "run_1"),
      reason,
    );
  }
});

test("duplicates share a run, polling survives a restart, completed results stay session-bound", async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "burn-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const paths: string[] = [];
  let renders = 0,
    polls = 0;
  const open = () =>
    journal({
      directory,
      send: async (path, body, key) => {
        paths.push(path);
        if (path === "inspect") return spec;
        if (path === "run") {
          assert.equal(key, ticket.id);
          return { status: "RUNNING", runId: "run_1" };
        }
        assert.equal(path, "runs/run_1");
        assert.equal(body, undefined);
        if (!polls++) throw new Error("Connection reset");
        return success;
      },
      render: async (artifact, goal) => {
        renders++;
        assert.equal(goal, ticket.operation);
        return {
          ...artifact,
          minutes: null,
          viewToken: "stub",
          program: "generated",
          repaired: false,
          adapted: false,
        };
      },
    });
  const first = open();
  const start = () => first.run("a", ticket.id, ticket);
  const [a, b] = await Promise.all([start(), start()]);
  assert.deepEqual(a, { status: "waiting", id: ticket.id });
  assert.deepEqual(a, b);
  await assert.rejects(first.completed("a", ticket.id));
  const second = open();
  await assert.rejects(second.run("b", ticket.id));
  await assert.rejects(second.run("a", ticket.id), /retry the same run/);
  const result = await second.run("a", ticket.id);
  assert.deepEqual(
    await open().run("a", ticket.id, ticket),
    JSON.parse(JSON.stringify(result)),
  );
  assert.equal((await second.parent("a", ticket.id, "1")).row.title, "Example");
  await assert.rejects(second.parent("b", ticket.id, "1"));
  await assert.rejects(second.parent("a", ticket.id, "2"));
  assert.deepEqual(paths, ["inspect", "run", "runs/run_1", "runs/run_1"]);
  assert.equal(renders, 1);
});

test("HTTP 200 with a blocked outcome is terminal, never rendered or reissued", async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "burn-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  let attempts = 0;
  const runs = journal({
    directory,
    send: async (path) => {
      if (path === "inspect") return spec;
      attempts++;
      return { status: "BLOCKED" };
    },
    render: async () => assert.fail(),
  });
  for (let i = 0; i < 2; i++)
    await assert.rejects(runs.run("a", ticket.id, ticket), /blocked/);
  assert.equal(attempts, 1);
  await assert.rejects(runs.completed("a", ticket.id));
});
