import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { offlineIcon } from "../lib/dock-icon";
import { journal } from "../server/runs";
import { guest, transaction } from "../server/store";
import {
  openApp,
  deleteApp,
  rerun,
  saveApp,
  listApps,
  recentApps,
  saveRequest,
  bindDraft,
} from "../server/library";
import { detail, fingerprint, parameters } from "../server/schema";
import { verify, type Ticket, type Transport } from "../server/engine";
import { listings, matches, publicOffer } from "../server/offers";
import { readView } from "../server/views";
process.env.MONID_API_KEY = "test-key";
process.env.THESYS_API_KEY = "test-view";
const spec = detail.parse({
  provider: "catalog",
  endpoint: "/inventories",
  price: { type: "PER_CALL", amount: { currency: "USD", value: 0 } },
  input: {
    pathParams: {
      type: "object",
      properties: { region: { type: "string" } },
      required: ["region"],
    },
    queryParams: {
      type: "object",
      properties: { year: { type: "integer", minimum: 1900 } },
      required: ["year"],
    },
    body: {
      type: "object",
      properties: { open: { type: "boolean" } },
      required: ["open"],
    },
  },
});
test("rerun controls use discovered parameter types and omit credential fields", () => {
  const controls = parameters({
    ...spec.input,
    body: {
      type: "object",
      properties: {
        variant: { type: "string", enum: ["simple", "extended"] },
        published: { type: "boolean" },
        api_key: { type: "string" },
      },
    },
  });
  assert.equal(controls.find((c) => c.key === "year")?.kind, "integer");
  assert.equal(controls.find((c) => c.key === "year")?.min, 1900);
  assert.equal(controls.find((c) => c.key === "region")?.optional, false);
  assert.deepEqual(controls.find((c) => c.key === "variant")?.choices, [
    "simple",
    "extended",
  ]);
  assert.equal(controls.find((c) => c.key === "published")?.optional, true);
  assert.ok(!controls.some((c) => c.key === "api_key"));
});
const program = "root = Workspace([Filters(), Results(), Shortlist()])";
const input = {
  pathParams: { region: "west" },
  queryParams: { year: 2025 },
  body: { open: true },
};
const changed = {
  pathParams: { region: "east" },
  queryParams: { year: 2026 },
  body: { open: false },
};
function setup(t: TestContext, textResult = false) {
  const dir = mkdtempSync(join(tmpdir(), "burn-versions-"));
  t.after(() => rmSync(dir, { force: true, recursive: true }));
  const { owner, cookie } = guest(undefined, dir);
  const ticket: Ticket = {
    id: randomUUID(),
    title: "Inventory",
    icon: {
      subject: "📦",
      base: "#6057de",
      accent: "#ffca49",
      finish: "paper",
      shape: "ticket",
      motion: "pop",
    },
    goal: "Find inventory",
    operation: "Find inventory",
    step: 1,
    attempts: ["inventory"],
    source: "Inventory lookup",
    discovery: "inventory",
    minutes: null,
    input,
    endpoint: spec.endpoint,
    provider: spec.provider,
    price: 0,
    schema: fingerprint(spec),
    rejected: [],
    reason: "Matches",
    inspected: 1,
    considered: 1,
    expires: Date.now() + 300000,
  };
  const calls: string[] = [];
  const send: Transport = async (path, body, key) => {
    if (path === "inspect") return spec;
    assert.equal(path, "run");
    assert.equal((body as { maxCost: number }).maxCost, 0);
    calls.push(key!);
    return {
      status: "COMPLETED",
      output: {
        items: [
          {
            title: (body as { input: typeof input }).input.pathParams.region,
            stock: 50,
          },
        ],
      },
    };
  };
  const process = () =>
    journal({
      directory: dir,
      send,
      render: async (artifact) => ({
        ...artifact,
        ...(textResult
          ? {
              assets: [
                { kind: "text", text: "Original transcript" },
                {
                  kind: "audio",
                  url: "https://output.example.test/result.wav?sig=fixture",
                },
              ],
              rows: [],
              sourceJSON: '{"transcript":"Original transcript"}',
            }
          : {}),
        program,
        minutes: null,
        adapted: false,
        repaired: false,
        viewToken: "expired",
      }),
    });
  const start = async () => {
    await process().run(owner, ticket.id, ticket);
    return saveApp(
      owner,
      {
        action: "save",
        name: "Inventories",
        index: 0,
        steps: [{ id: ticket.id, program }],
      },
      dir,
    );
  };
  return { dir, owner, cookie, ticket, calls, send, process, start };
}
test("saved apps without a supplied icon keep the window monogram after renaming", async (t) => {
  const { dir, owner, ticket, start, send } = setup(t);
  delete ticket.icon;
  const ref = await start();
  const [app] = await listApps(owner, dir);
  assert.notEqual(app.name, ticket.title);
  assert.deepEqual(app.icon, offlineIcon(ticket.title));
  const next = await rerun(owner, ref, changed, send, dir);
  assert.deepEqual(next.icon, app.icon);
});
test("reruns re-ground legacy time budgets without rewriting saved results", async (t) => {
  const timed =
    'root = Workspace([Filters(), TimeBudget("f1"), Results(), Shortlist()])';
  for (const [goal, expected] of [
    ["Compare stock by duration", null],
    ["Fit all records into 25 minutes total", 25],
  ] as const) {
    const { dir, owner, ticket, send } = setup(t);
    Object.assign(ticket, {
      goal,
      operation: "Fit these records into 15 minutes total",
      minutes: 15,
    });
    const transport: Transport = async (path, body, key) =>
      path === "run"
        ? {
            status: "COMPLETED",
            output: {
              items: [{ title: "Inventory", durationSeconds: 60, stock: 50 }],
            },
          }
        : send(path, body, key);
    let renders = 0;
    const runs = journal({
      directory: dir,
      send: transport,
      render: async (artifact, _goal, minutes) => {
        renders++;
        return {
          ...artifact,
          program: minutes === null ? program : timed,
          minutes,
          viewToken: "stub",
          repaired: false,
          adapted: false,
        };
      },
    });
    await runs.run(owner, ticket.id, ticket);
    const ref = await saveApp(
      owner,
      {
        action: "save",
        name: "Inventory",
        index: 0,
        steps: [{ id: ticket.id, program: timed }],
      },
      dir,
    );
    const next = await rerun(owner, ref, changed, transport, dir);
    assert.equal(next.minutes, expected);
    const replay = await runs.run(owner, next.id, verify(next.token!, owner));
    assert.ok(!("status" in replay));
    assert.equal(replay.minutes, expected);
    assert.equal(replay.program, expected === null ? program : timed);
    assert.equal(renders, 1, "reuse the layout without another model call");
    assert.equal((await openApp(owner, ref, dir)).steps[0].result.minutes, 15);
  }
});

test("signed guest, saved results and restored view permissions survive reopening the database", async (t) => {
  const { dir, owner, cookie, ticket, calls, start } = setup(t);
  const ref = await start();
  transaction(dir, (db) => db.exec("UPDATE runs SET expires=1"));
  assert.equal(guest(cookie, dir).owner, owner);
  const other = guest("x" + cookie, dir).owner;
  assert.notEqual(other, owner);
  assert.deepEqual(await listApps(other, dir), []);
  assert.deepEqual(await recentApps(other, dir), []);
  await assert.rejects(openApp(other, ref, dir));
  await assert.rejects(deleteApp(other, ref, dir));
  assert.deepEqual((await listApps(owner, dir))[0].icon, ticket.icon);
  const step = (await openApp(owner, ref, dir)).steps[0];
  assert.equal(step.quote.token, "");
  assert.deepEqual(step.quote.icon, ticket.icon);
  assert.equal(step.result.rows[0].title, "west");
  assert.equal(readView(step.result.viewToken, owner).count, 1);
  assert.throws(() => readView(step.result.viewToken, other));
  assert.deepEqual(calls, [ticket.id]);
});
test("two concurrent tabs and independent workers share an approval, preserve earlier versions, and allow future reruns", async (t) => {
  const { dir, owner, ticket, send, calls, start, process } = setup(t);
  const ref = await start();
  const [a, b] = await Promise.all([
    rerun(owner, ref, changed, send, dir),
    rerun(owner, ref, changed, send, dir),
  ]);
  assert.equal(a.id, b.id);
  assert.deepEqual(a.icon, ticket.icon);
  assert.deepEqual(calls, [ticket.id]);
  const first = process().run(owner, a.id, verify(a.token, owner));
  const second = await process().run(owner, b.id, verify(b.token, owner));
  assert.deepEqual(second, { status: "waiting", id: b.id });
  await first;
  await process().run(owner, b.id, verify(b.token, owner));
  assert.equal(calls.length, 2);
  const [latest, original] = await listApps(owner, dir);
  assert.equal(latest.version, 2);
  assert.deepEqual(await recentApps(owner, dir), [
    {
      appId: latest.appId,
      name: latest.name,
      version: latest.version,
      icon: latest.icon,
    },
  ]);
  assert.deepEqual(latest.receipts[0].input, changed);
  assert.deepEqual(original.receipts[0].input, input);
  assert.equal(
    (await openApp(owner, latest, dir)).steps[0].result.rows[0].title,
    "east",
  );
  assert.equal(
    (await openApp(owner, ref, dir)).steps[0].result.rows[0].title,
    "west",
  );
  const third = await rerun(owner, latest, changed, send, dir);
  assert.notEqual(third.id, b.id);
  await process().run(owner, third.id, verify(third.token, owner));
  assert.equal(calls.length, 3);
  await assert.rejects(deleteApp(owner, ref, dir));
  await deleteApp(owner, (await listApps(owner, dir))[0], dir);
  assert.deepEqual(await listApps(owner, dir), []);
  await assert.rejects(process().completed(owner, ticket.id));
  await assert.rejects(process().completed(owner, b.id));
});
test("saved inputs and scope are checked again before approval or execution", async (t) => {
  const { dir, owner, calls, send, start, process } = setup(t);
  const ref = await start();
  for (const d of [
    { ...spec, input: {} },
    {
      ...spec,
      price: { ...spec.price, amount: { currency: "USD", value: 2 } },
    },
  ]) {
    await assert.rejects(
      rerun(owner, ref, input, async () => d, dir),
      /changed/,
    );
  }
  await assert.rejects(
    rerun(owner, ref, { ...input, body: { open: "true" } }, send, dir),
  );
  await assert.rejects(
    rerun(
      owner,
      ref,
      { ...input, pathParams: { region: "../west" } },
      send,
      dir,
    ),
  );
  const a = await rerun(owner, ref, input, send, dir);
  const b = await rerun(owner, ref, changed, send, dir);
  await process().run(owner, b.id, verify(b.token, owner));
  await assert.rejects(
    process().run(owner, a.id, verify(a.token, owner)),
    /changed/,
  );
  assert.equal(calls.length, 2);
});
test("edited views and multi-step history stay isolated from original execution inputs", async (t) => {
  const { dir, owner, ticket, process, start } = setup(t);
  const ref = await start();
  const desk = {
    ids: [],
    limit: null,
    sort: "",
    group: "",
    filter: "west",
    onlyPicked: false,
    edits: [{ id: "1", key: "title", text: "local name" }],
  };
  const request = saveRequest.parse({
    action: "save",
    name: "Inventory list",
    index: 0,
    steps: [{ id: ticket.id, program, desk }],
    ref: { appId: ref.appId, version: 1 },
  });
  await assert.rejects(
    saveApp(
      owner,
      { ...request, steps: [{ id: ticket.id, program: "root = Custom()" }] },
      dir,
    ),
  );
  await assert.rejects(
    saveApp(
      owner,
      {
        ...request,
        steps: [{ id: ticket.id, program, desk: { ...desk, ids: ["99"] } }],
      },
      dir,
    ),
  );
  const v2 = await saveApp(owner, request, dir);
  assert.deepEqual((await openApp(owner, v2, dir)).steps[0].result.desk, desk);
  assert.equal(
    (await openApp(owner, ref, dir)).steps[0].result.desk,
    undefined,
  );
  assert.equal(
    (await process().parent(owner, ticket.id, "1")).row.title,
    "west",
  );
  const next = await bindDraft(
    owner,
    {
      ...ticket,
      id: randomUUID(),
      step: 2,
      goal: "Look up details",
      operation: "Look up details",
      library: { base: 2, from: 2, appId: ref.appId },
      origin: {
        parent: ticket.id,
        row: "1",
        title: "west",
        bindings: [{ from: "title", to: "pathParams.region" }],
      },
    },
    dir,
  );
  await process().run(owner, next.id, verify(next.token, owner));
  const reopened = await openApp(owner, (await listApps(owner, dir))[0], dir);
  assert.equal(reopened.steps.length, 2);
  assert.equal(reopened.steps[0].quote.remaining, "Look up details");
  assert.deepEqual(reopened.steps[0].result.desk, desk);
});
test("studio text edits reopen as private view state, without changing provider artifacts or reruns", async (t) => {
  const { dir, owner, ticket, process, calls, send, start } = setup(t, true);
  const first = await start();
  const textEdits = [
    { index: 0, text: "Corrected transcript\n<script>literal</script>" },
  ];
  const request = {
    action: "save",
    name: "Transcript",
    index: 0,
    ref: first,
    steps: [{ id: ticket.id, program, textEdits }],
  };
  const ref = { appId: first.appId, version: first.version };
  const save = saveRequest.parse({ ...request, ref });
  const rejectedShape = (edits: unknown) =>
    saveRequest.safeParse({
      ...save,
      steps: [{ ...save.steps[0], textEdits: edits }],
    }).success;
  assert.equal(rejectedShape([{ index: 0, text: "x".repeat(32001) }]), false);
  assert.equal(rejectedShape([{ index: 0, text: "\u0000hidden" }]), false);
  assert.equal(rejectedShape([{ index: 20, text: "wrong slot" }]), false);
  assert.equal(
    rejectedShape([{ ...textEdits[0], url: "https://signed.example.test/" }]),
    false,
  );
  for (const edits of [
    [...textEdits, ...textEdits],
    [{ index: 1, text: "Audio is not text" }],
    [{ index: 3, text: "No such asset" }],
  ]) {
    const forged = saveRequest.parse({
      ...save,
      steps: [{ ...save.steps[0], textEdits: edits }],
    });
    await assert.rejects(saveApp(owner, forged, dir), /no longer match/);
  }
  const other = guest(undefined, dir).owner;
  await assert.rejects(saveApp(other, save, dir));
  const version2 = await saveApp(owner, save, dir);
  await assert.rejects(openApp(other, version2, dir));
  const [original, edited] = await Promise.all([
    openApp(owner, first, dir),
    openApp(owner, version2, dir),
  ]);
  assert.equal(original.steps[0].result.textEdits, undefined);
  const result = edited.steps[0].result;
  assert.deepEqual(result.textEdits, textEdits);
  assert.deepEqual(result.assets, original.steps[0].result.assets);
  assert.equal(result.assets?.[0].text, "Original transcript");
  assert.equal(result.sourceJSON, '{"transcript":"Original transcript"}');
  assert.equal(result.cost, original.steps[0].result.cost);
  assert.deepEqual((await listApps(owner, dir))[0].receipts[0].input, input);
  assert.deepEqual(calls, [ticket.id]);

  const next = await bindDraft(
    owner,
    {
      ...ticket,
      id: randomUUID(),
      step: 2,
      goal: "Classify the transcript",
      operation: "Classify the transcript",
      remaining: undefined,
      library: { base: 2, from: 2, appId: first.appId },
      origin: {
        parent: ticket.id,
        row: "0",
        title: "Transcript",
        bindings: [{ from: "Edited text", to: "Content" }],
      },
    },
    dir,
  );
  await process().run(owner, next.id, verify(next.token, owner));
  const current = (await listApps(owner, dir))[0];
  assert.deepEqual(
    (await openApp(owner, current, dir)).steps[0].result.textEdits,
    textEdits,
  );
  const rerunQuote = await rerun(owner, current, changed, send, dir);
  assert.deepEqual(rerunQuote.input, changed);
  assert.equal(rerunQuote.remaining, "Classify the transcript");
  assert.equal(rerunQuote.price, 0);
  assert.equal("textEdits" in rerunQuote, false);
  assert.deepEqual(calls, [ticket.id, next.id]);
  await process().run(owner, rerunQuote.id, verify(rerunQuote.token, owner));
  const fresh = (await listApps(owner, dir))[0];
  assert.equal(
    (await openApp(owner, fresh, dir)).steps[0].result.textEdits,
    undefined,
  );
  assert.deepEqual(
    (await openApp(owner, current, dir)).steps[0].result.textEdits,
    textEdits,
  );
});
test("a saved five-step app reruns with full ordered next operations, not a truncated catalog query", async (t) => {
  const { dir, owner, ticket, process, calls, send, start } = setup(t);
  let ref = await start();
  let parent = ticket.id;
  const goals = ["acacia", "bracken", "cattail", "dogwood"].map(
    (label) =>
      "Classify the " +
      label +
      " observations and preserve each original category while excluding unconfirmed records and carrying the source annotations through to the final summary.",
  );
  assert.ok(goals.join(" Then ").length > 500);
  for (const [i, goal] of goals.entries()) {
    const prepared = await bindDraft(
      owner,
      {
        ...ticket,
        id: randomUUID(),
        step: i + 2,
        goal,
        operation: goal,
        library: { base: ref.version, from: ref.version, appId: ref.appId },
        origin: {
          parent,
          row: "1",
          title: "Dynamic source " + (i + 1),
          bindings: [{ from: "Title", to: "Region" }],
        },
      },
      dir,
    );
    await process().run(owner, prepared.id, verify(prepared.token, owner));
    parent = prepared.id;
    ref = (await listApps(owner, dir))[0];
  }
  const before = calls.length;
  const rerunQuote = await rerun(owner, ref, changed, send, dir);
  assert.equal(rerunQuote.remaining, goals[0]);
  assert.deepEqual(rerunQuote.followUps, goals.slice(1));
  assert.deepEqual(verify(rerunQuote.token, owner).followUps, goals.slice(1));
  assert.deepEqual(rerunQuote.input, changed);
  assert.equal(calls.length, before);
  await process().run(owner, rerunQuote.id, verify(rerunQuote.token, owner));
  const current = (await listApps(owner, dir))[0];
  const reopened = await openApp(owner, current, dir);
  assert.equal(reopened.steps.length, 1);
  assert.equal(reopened.steps[0].quote.remaining, goals[0]);
  assert.deepEqual(reopened.steps[0].quote.followUps, goals.slice(1));
  const again = await rerun(owner, current, changed, send, dir);
  assert.equal(again.remaining, goals[0]);
  assert.deepEqual(again.followUps, goals.slice(1));
  assert.equal((await openApp(owner, ref, dir)).steps.length, 5);
});
test("new published catalog entries are ranked by metadata and restricted to public reads", () => {
  const items = listings(
    "<span>Directory lookup<code>/free/directory/search · industry</code></span><span>Weather<code>/free/weather/search</code></span>",
  );
  const [first] = matches("industry search", items);
  assert.equal(first.endpoint, "/free/directory/search");
  assert.ok(publicOffer(first));
  assert.equal(
    publicOffer({ ...first, endpoint: "/free/directory/delete" }),
    false,
  );
  assert.equal(publicOffer({ ...first, provider: "unverified" }), false);
  assert.equal(matches("unrelated search", items).length, 0);
});
