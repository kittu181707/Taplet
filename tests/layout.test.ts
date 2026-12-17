import { durationBudget } from "../lib/layout";
import { test } from "node:test";
import assert from "node:assert/strict";
import type { z } from "zod";
import { profile, validateView, instructions, fallback } from "../lib/layout";
import { compose, issueView, readView } from "../server/views";
import { verify } from "../server/engine";

const rows = [1, 2, 3].map((i) => ({
  id: String(i),
  title: "Never send this record " + i,
  byline: "",
  views: 10 * i,
  seconds: i * 160,
  fields: {
    startMs: 3500 * i,
    region: i === 1 ? "East" : "West",
    published: "2026-04-0" + i,
    sku: "K-" + i,
  },
}));
const p = profile(rows);
const timed =
  'root = Workspace([Filters(), TimeBudget("f1"), Results(), Shortlist()])';
const compare =
  'root = Workspace([Filters(), Bars("f2"), Compare("f1,f2"), Shortlist()])';
function stub(...programs: string[]) {
  return async <T>(_prompt: string, data: unknown, schema: z.ZodType<T>) => {
    assert.ok(!JSON.stringify(data).includes("Never send this record"));
    assert.ok(programs.length, "unexpected inference");
    return schema.parse({ program: programs.shift() });
  };
}

test("the same fields support many arrangements without a provider ID or task routing", async () => {
  const a = await compose("task A", p, 20, stub(timed));
  const b = await compose("task B", p, null, stub(compare), a.program);
  assert.equal(a.minutes, 20);
  assert.equal(b.minutes, null);
  assert.equal(a.program, timed);
  assert.equal(b.program, compare);
  assert.ok(!a.adapted && !b.adapted);
  assert.equal(
    validateView(
      'root = Workspace([Filters(), Facet("f4"), Timeline("f3"), Shortlist()])',
      p,
      null,
    ).adapted,
    false,
  );
});
test("controls are only eligible if fields support their operation", () => {
  const empty = profile([{ title: "One", byline: "", id: "1" }]);
  assert.deepEqual(
    instructions(empty).map((c) => c.name),
    ["Filters", "Results", "Editor", "Shortlist"],
  );
  assert.doesNotMatch(fallback(empty, 20).program, /TimeBudget/);
  const mixed = profile([
    { ...rows[0], fields: { published: "yesterday", num: -5 } },
    { ...rows[1], fields: { published: "2026-01-03", num: 4 } },
  ]);
  assert.ok(!instructions(mixed).some((c) => c.name === "Timeline"));
  assert.ok(!mixed.fields.find((f) => f.label === "num")?.canChart);
});
test("invalid bindings, actions, duplicate components, missing time evidence and expressions cannot run", () => {
  for (const part of [
    'Bars("f777"), Results()',
    'Editor("f2")',
    'Timeline("f2")',
    'Results(), Compare("f1")',
    'TimeBudget("f2"), Results()',
    'Facet("f1"), Results()',
    "@Run(secret), Results()",
    'Results("f1"), Filters()',
    'Editor("f0,f0")',
    'Results("https://invalid")',
    "Results(), Fetch()",
    "Results() + x",
  ]) {
    assert.throws(() =>
      validateView(
        "root = Workspace([Filters(), " + part + ", Shortlist()])",
        p,
        null,
      ),
    );
  }
  assert.throws(() => validateView(compare, p, null, 25));
  assert.throws(() => validateView(timed, p, null));
  assert.throws(() => validateView(timed + "\nsecret = @Run(1)", p, 20));
});
test("one invalid proposal receives a repair and a second invalid result falls back", async () => {
  const repaired = await compose("A", p, null, stub("bad", compare));
  assert.equal(repaired.program, compare);
  assert.ok(repaired.repaired);
  let calls = 0;
  const safe = await compose("B", p, 15, async (_, data, schema) => {
    calls++;
    return stub("bad")(_, data, schema);
  });
  assert.equal(calls, 2);
  assert.ok(safe.adapted);
  assert.equal(safe.program, timed);
});
test("model outage preserves a usable typed viewer", async () => {
  const safe = await compose("Show records", p, null, async () => {
    throw Error("offline");
  });
  assert.ok(safe.adapted);
  assert.match(safe.program, /Compare/);
  assert.match(safe.program, /Facet/);
  assert.equal(validateView(safe.program, p, null).program, safe.program);
  const dated = profile(
    rows.map((r) => ({ ...r, views: undefined, seconds: undefined })),
  );
  assert.match(fallback(dated).program, /Timeline/);
});
test("presentation tokens are scoped to the current session and cannot start a tool", () => {
  process.env.THESYS_API_KEY = "test-presentation";
  process.env.MONID_API_KEY = "test-execution";
  const token = issueView(p, "a");
  assert.deepEqual(instructions(readView(token, "a")), instructions(p));
  assert.throws(() => readView(token, "b"));
  assert.throws(() => readView("x" + token, "a"));
  assert.throws(() => verify(token, "a"));
});

test("OpenUI can bind shortlist buttons only to meaningful sortable data", async () => {
  const data = profile(
    rows.map((row, i) => ({
      ...row,
      fields: {
        delta: i - 1,
        postalCode: i + 2,
        repeated: 7,
        when: "2026-03-0" + (i + 1),
      },
    })),
  );
  const rank = instructions(data).find((x) => x.name === "QuickPicks")!;
  const names = rank.allowedFieldIds.map(
    (id) => data.fields.find((f) => f.id === id)?.label,
  );
  assert.deepEqual(names, ["seconds", "views", "delta", "when"]);
  const program =
    'root = Workspace([Filters(), QuickPicks("f3"), Results(), Shortlist()])';
  const view = await compose("rank", data, null, stub(program));
  assert.equal(view.program, program);
  assert.throws(() => validateView(program.replace("f3", "f4"), data, null));
  assert.throws(() => validateView(program.replace("f3", "f3,f6"), data, null));
  assert.match(fallback(data).program, /QuickPicks/);
});
test("visible limits come only from an explicit total, not individual durations or comparisons", () => {
  for (const [request, minutes] of [
    ["watch within 35 minutes", 35],
    ["Fit this into 2 hours", 120],
    [
      "Build a queue of tutorial videos I can watch in 2 hours and 30 minutes",
      150,
    ],
    ["Fit these into 1 hour 15 minutes", 75],
    ["Fit these into 1 hour, 15 minutes", 75],
    ["Fit these into 2 hours or 30 minutes", null],
    ["Build a 45 minute watchlist from the results", 45],
    ["I have 15 minutes to read these items", 15],
    ["Read these for no more than 15 minutes in total", 15],
    ["Each item under 5 minutes, and fit the set into 20 minutes total", 20],
    ["Compare clips by duration", null],
    ["Each clip should be under 5 minutes", null],
    ["Find short clips that fit within 10 minutes or less each", null],
    ["Find short clips that fit within 10 minutes at most per clip", null],
    ["Find short clips that fit within 10 minutes for every clip", null],
    [
      "Fit into 2 hours and 30 minutes total, but cap clips at 10 minutes or less each",
      150,
    ],
    ["Find sources that take 5 minutes per item", null],
    ["Find a 20-minute tutorial about getting fit", null],
    ["Compare values from 3 to 20 minutes", null],
    ["Fit into 20–30 minutes", null],
    ["Fit into 20 minutes or 30 minutes", null],
    ["Show comments on a video", null],
  ] as const)
    assert.equal(durationBudget(request), minutes, request);
});

test("result layout cannot inject a total, even in a rewritten operation", async () => {
  const mixed = profile([
    {
      id: "one",
      title: "Amber",
      byline: "",
      seconds: 60,
      fields: { temperature: 2, zone: "north" },
    },
    {
      id: "two",
      title: "Birch",
      byline: "",
      fields: { temperature: 5, zone: "south", observed: "2026-12-15" },
    },
    {
      id: "three",
      title: "Coral",
      byline: "",
      seconds: 110,
      fields: { temperature: 4, zone: "north" },
    },
  ]);
  const timeId = mixed.fields.find((f) => f.key === "seconds")!.id;
  const proposed = timed.replace("f1", timeId);
  const suggestion = <T>(
    _prompt: string,
    _data: unknown,
    schema: z.ZodType<T>,
  ) => Promise.resolve(schema.parse({ program: proposed, minutes: 15 }));
  for (const goal of [
    "Compare observations by duration",
    "Filter to observations under 5 minutes each",
  ]) {
    const view = await compose(goal, mixed, null, suggestion);
    assert.equal(view.minutes, null);
    assert.doesNotMatch(view.program, /TimeBudget/);
    assert.ok(view.adapted);
  }
  const rewritten = await compose(
    "Fit the set into 15 minutes total",
    mixed,
    null,
    suggestion,
    undefined,
    false,
    "planner",
  );
  assert.equal(rewritten.minutes, null);
  assert.doesNotMatch(rewritten.program, /TimeBudget/);

  const explicit = await compose(
    "Fit the set into 20 minutes total",
    mixed,
    null,
    suggestion,
  );
  assert.equal(explicit.minutes, 20);
  assert.equal(explicit.program, proposed);

  const trusted = await compose(
    "Compare the selected records",
    mixed,
    25,
    suggestion,
    undefined,
    false,
    "planner",
  );
  assert.equal(trusted.minutes, 25);
  assert.equal(trusted.program, proposed);
});

test("visual exploration is limited to supported fields and numeric pairs", async () => {
  const groups = 'root = Workspace([Filters(), Groups("f4"), Shortlist()])';
  const plot = 'root = Workspace([Filters(), Plot("f1,f2"), Shortlist()])';
  assert.equal(
    (await compose("browse", p, null, stub(groups))).program,
    groups,
  );
  assert.equal(validateView(plot, p, null).program, plot);
  assert.match(fallback(p, null, "region").program, /Groups/);
  for (const bad of [
    groups.replace("f4", "f2"),
    plot.replace("f1,f2", "f1,f1"),
    plot.replace("f1,f2", "f2,f4"),
    plot.replace("f1,f2", "f2"),
  ]) {
    assert.throws(() => validateView(bad, p, null));
  }
  const sparse = profile(
    rows.map((row, i) => ({ ...row, views: i ? row.views : undefined })),
  );
  assert.ok(!instructions(sparse).some((c) => c.name === "Plot"));
});
