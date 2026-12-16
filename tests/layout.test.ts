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
test("explicit playback totals override inferred counts without treating ranges as budgets", () => {
  assert.equal(durationBudget("watch within 35 minutes", 5), 35);
  assert.equal(durationBudget("show comments on a video", 3), null);
  assert.equal(durationBudget("Fit this into 2 hours", null), 120);
  assert.equal(
    durationBudget("compare values from 3 to 20 minutes", null),
    null,
  );
  assert.equal(durationBudget("each video lasts 5 minutes", null), null);
});
