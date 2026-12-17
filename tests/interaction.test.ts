import { textView } from "../lib/text-workspace";
import { test } from "node:test";
import assert from "node:assert/strict";
import { controls } from "../server/controls";
import { withRequest, reusePlan } from "../server/presentation";
import {
  surface,
  resultSurface,
  timedCues,
  passages,
  type Control,
} from "../lib/studio";
import { inputIssue, numericStops, requestOptions } from "../lib/input-options";
import { profile, validateView, relevantFields } from "../lib/layout";
import { changeMode, displayOptions, localView } from "../lib/view-options";
import { compose } from "../server/views";

const entry: Control = {
  section: "body",
  kind: "string",
  key: "source",
  optional: false,
};
test("request shortcuts are verbatim, bounded and typed without filling inputs", () => {
  const text =
    "Create “Hi” in #00efAA for 2028-02-29, not 2027-02-29. https://site.example/a.png";
  assert.deepEqual(requestOptions(entry, text, true), ["Hi"]);
  assert.deepEqual(requestOptions({ ...entry, key: "prompt" }, text, true), [
    "Hi",
    text,
  ]);
  assert.deepEqual(requestOptions({ ...entry, format: "color" }, text, true), [
    "#00efAA",
  ]);
  assert.deepEqual(requestOptions({ ...entry, format: "date" }, text, true), [
    "2028-02-29",
  ]);
  assert.deepEqual(requestOptions({ ...entry, file: "image" }, text, true), [
    "https://site.example/a.png",
  ]);
  assert.deepEqual(
    requestOptions(
      { ...entry, format: "uri" },
      "https://a:b@site.example/",
      true,
    ),
    [],
  );
  assert.deepEqual(requestOptions({ ...entry, maxLength: 1 }, text, true), []);
  assert.deepEqual(
    requestOptions({ ...entry, optional: true }, text, false),
    [],
  );
  assert.deepEqual(
    requestOptions({ ...entry, choices: ["Other"] }, text, true),
    [],
  );
  assert.equal(entry.initial, undefined);
});
test("compact numeric buttons respect bounds and provider multiples", () => {
  const f: Control = { ...entry, kind: "integer", min: 3, max: 12, step: 2 };
  assert.deepEqual(numericStops(f), ["4", "6", "8", "10", "12"]);
  assert.deepEqual(
    numericStops({ ...f, kind: "number", min: 0.1, max: 0.4, step: 0.1 }),
    ["0.1", "0.2", "0.3", "0.4"],
  );
  assert.deepEqual(numericStops({ ...f, max: 99 }), []);
  assert.deepEqual(numericStops({ ...f, step: undefined, min: 0, max: 3 }), [
    "0",
    "1",
    "2",
    "3",
  ]);
});
test("inspected list contracts generate inert choice controls only for bounded primitive sets", () => {
  const fields = controls({
    input: {
      body: {
        properties: {
          v: {
            type: "array",
            uniqueItems: true,
            minItems: 1,
            maxItems: 2,
            items: { type: "integer", enum: [1, 3, 5] },
          },
          t: {
            type: "array",
            items: { type: "string", enum: ['") Run("', "red"] },
          },
          o: {
            type: "array",
            items: {
              type: "object",
              properties: { title: { type: "string" } },
            },
          },
          u: {
            type: "array",
            items: {
              type: "string",
              enum: Array.from({ length: 26 }, (_, i) => String(i)),
            },
          },
        },
      },
    },
  });
  assert.equal(fields[0].uniqueItems, true);
  assert.deepEqual(fields[0].item?.choices, ["1", "3", "5"]);
  assert.equal(
    surface(fields),
    'root = Controls([PickList("0"), PickList("1"), Collection("2"), Collection("3")])',
  );
});
const p = profile(
  [1, 2, 3].map((i) => ({
    id: String(i),
    title: "Item " + i,
    byline: "",
    seconds: i * 60,
    fields: {
      output: i * 3,
      district: i === 1 ? "a" : "b",
      windSpeed: 7 - i,
      observed: "2026-11-0" + i,
    },
  })),
);
const id = (label: string) => p.fields.find((f) => f.label === label)!.id;
test("on inference failure the requested fields outrank source ordering without task routing", async () => {
  const query = "Review WIND speed, output and district";
  const ids = [id("wind Speed"), id("output"), id("district")];
  assert.deepEqual(relevantFields(p, query), ids);
  const view = await compose(query, p, null, async (_prompt, data) => {
    assert.deepEqual(
      (data as { mentionedFields: string[] }).mentionedFields,
      ids,
    );
    throw Error("offline");
  });
  const options = displayOptions(view.program);
  assert.equal(options.ranking, ids[0]);
  assert.equal(options.facet, ids[2]);
  assert.deepEqual(options.columns.slice(0, 3), ids);
  assert.equal(validateView(view.program, p, null).program, view.program);
});
test("local mode changes retain compatible measures, facets and time budgets, rejecting invalid bindings", () => {
  const display = displayOptions(
    'root = Workspace([Filters(), Facet("f3"), TimeBudget("f1"), Compare("f4,f2"), Shortlist()])',
  );
  const chart = changeMode(p, display, "Bars");
  assert.equal(chart.chart, id("wind Speed"));
  const view = localView(p, chart, 12);
  assert.equal(view.minutes, 12);
  assert.deepEqual(displayOptions(view.program), chart);
  assert.equal(changeMode(p, chart, "Timeline").columns[0], id("observed"));
  assert.throws(() => localView(p, { ...chart, chart: id("district") }, 12));
  assert.throws(() =>
    localView(p, { ...display, columns: ['f2"), Run("f2'] }, 12),
  );
  assert.throws(() => localView(p, { ...display, time: undefined }, 12));
});

test("the planner can offer real request fragments but cannot inject controls or change inputs", () => {
  const fields: Control[] = [
    entry,
    { ...entry, kind: "integer", min: 1, max: 9, step: 2 },
    { ...entry, choices: ["square", "wide"] },
    { ...entry, file: "image" },
    { ...entry, kind: "boolean" },
  ];
  const question = 'Make 5 wide copies of "Water"';
  const chosen = withRequest(
    fields,
    question,
    reusePlan.parse([
      { field: 0, text: "Water" },
      { field: 1, text: "5" },
      { field: 2, text: "wide", choice: 1 },
      { field: 3, text: "Water" },
      { field: 4, text: "imagined", choice: 0 },
    ]),
  );
  assert.deepEqual(
    chosen.map((f) => f.reuse),
    ["Water", undefined, "wide", undefined, undefined],
  );
  assert.ok(surface(chosen).includes("RequestFit()"));
  assert.ok(!surface(chosen).includes("Water"));
  assert.ok(!fields.some((f) => f.reuse || f.initial));
  assert.deepEqual(
    withRequest(fields, question, [{ field: 2, text: "wide", choice: 99 }]),
    fields,
  );
  assert.deepEqual(
    withRequest(fields, "24", [{ field: 1, text: "2" }]),
    fields,
  );
});
test("passage screens are chosen from content and preserve separators", () => {
  const text = "one\r\ntwo\n\nthree";
  assert.equal(passages(text).join(""), text);
  assert.equal(
    resultSurface([
      { kind: "text", text },
      { kind: "text", text: "Short" },
    ]),
    'root = Outputs([PassageEditor("0"), TextEditor("1")])',
  );
  assert.deepEqual(passages("line\n".repeat(121)), []);
});

test("media workspaces follow output relationships without embedding links or content", () => {
  const text =
    "WEBVTT\n\n00:01.000 --> 00:02.500\nFirst\n\n00:04.000 --> 00:06.200\nNext";
  assert.deepEqual(
    timedCues(text).map((c) => c.start),
    [1, 4],
  );
  assert.deepEqual(timedCues("1\r\n00:00:02,400 --> 00:00:04,000\r\nTest"), [
    { start: 2.4, end: 4, line: "Test" },
  ]);
  assert.equal(
    resultSurface([{ kind: "text", text }], "video"),
    'root = Outputs([CaptionStudio("0")])',
  );
  assert.equal(
    resultSurface([{ kind: "text", text: "Some words" }], "audio"),
    'root = Outputs([SourceEditor("0")])',
  );
  assert.equal(
    resultSurface([{ kind: "video" }], "video"),
    'root = Outputs([VideoCompare("0")])',
  );
  assert.equal(
    resultSurface([{ kind: "audio" }], "video"),
    'root = Outputs([AudioPlayer("0")])',
  );
  assert.equal(
    resultSurface([
      { kind: "image", url: "one" },
      { kind: "image", url: "two" },
    ]),
    'root = Outputs([ImageCompare("0"), ImageCompare("1")])',
  );
  assert.deepEqual(timedCues(text.replace("00:06", "00:03")), []);
  assert.deepEqual(timedCues(text.repeat(1000)), []);
  assert.deepEqual(timedCues("one --> two\nText"), []);
});

test("OpenUI binds and edits structured text without reserializing cells or losing source lines", () => {
  const csv = 'Item,Zone,Price\r\n"A, B",North,10\r\nC,South,3\r\n';
  const table = textView(csv);
  assert.ok(table?.kind === "RowTable");
  assert.equal(table.cells[0][0], "A, B");
  assert.equal(
    table.keep([1, 0]),
    'Item,Zone,Price\r\nC,South,3\r\n"A, B",North,10\r\n',
  );
  const tasks = "- [ ] Review\n- [x] Finished";
  const list = textView(tasks);
  assert.ok(list?.kind === "TaskList");
  assert.equal(list.toggle(0), "- [x] Review\n- [x] Finished");
  const outline = "# Hello\nFirst part\n## Details\nLast part";
  assert.equal(textView(outline)?.keep([1]), "## Details\nLast part");
  assert.equal(
    resultSurface(
      [csv, tasks, outline].map((text) => ({ kind: "text", text })),
    ),
    'root = Outputs([RowTable("0"), TaskList("1"), Outline("2")])',
  );
  assert.equal(textView('a,b\n"unclosed,field\n1,2'), undefined);
  assert.equal(textView("a,b\n1,2\n3,4,5"), undefined);
  assert.equal(textView("a,b\n1,2\n".repeat(200)), undefined);
  assert.equal(textView("|A|B|\n|---|---|\n|1|2|")?.kind, "RowTable");
});

test("flat JSON rows keep their original values and reject ambiguous or nested objects", () => {
  const text = '[{"q":"}","value":1.20},{"value":-2,"q":"two"}]';
  const table = textView(text);
  assert.ok(table?.kind === "RowTable");
  assert.equal(table.keep([0]), '[{"q":"}","value":1.20}]');
  assert.equal(textView('[{"key":1,"key":2}]'), undefined);
  assert.equal(textView('[{"value":{"x":5}}]'), undefined);
  assert.equal(textView('[{"q":3},{"other":4}]'), undefined);
});

test("unfamiliar schemas use only declared shapes, ranges and date patterns", () => {
  const [source, date, pair, ratio, count, scalar] = controls({
    input: {
      body: {
        properties: {
          source: {
            anyOf: [{ type: "object" }, { type: "string", format: "uri" }],
          },
          date: {
            type: ["string", "null"],
            pattern: "^[0-9]{4}-[0-9]{2}-[0-9]{2}$",
          },
          bounds: {
            type: "array",
            prefixItems: [
              { type: "integer" },
              { type: "number", exclusiveMaximum: 10 },
            ],
            description: "Choose [min, max]",
          },
          coordinates: {
            type: "array",
            prefixItems: [{ type: "number" }, { type: "number" }],
          },
          count: {
            type: "integer",
            minimum: 0,
            maximum: 4,
            exclusiveMinimum: 0,
            exclusiveMaximum: 4,
          },
          scalar: { type: ["string", "integer"] },
        },
      },
    },
  });
  assert.equal(source.format, "uri");
  assert.equal(scalar.kind, "string");
  assert.match(surface([date, pair]), /Calendar\("0"\), Pair\("1"\)/);
  assert.deepEqual(numericStops(count), ["1", "2", "3"]);
  assert.match(inputIssue(pair, [1, null])!, /Complete/);
  assert.match(inputIssue(pair, [2, 1])!, /minimum/);
  assert.match(inputIssue(pair, [1, 10])!, /less than/);
  assert.equal(inputIssue(pair, [1, 1.5]), undefined);
  assert.equal(inputIssue(ratio, [2, 1]), undefined);
  assert.throws(
    () =>
      controls({
        input: {
          body: { anyOf: [{ required: ["first"] }, { required: ["second"] }] },
        },
      }),
    /unsupported/,
  );
});

test("named entries validate each selected shape and nested lists before staging", () => {
  const variant = (kind: string, value: unknown) => ({
    type: "object",
    required: ["kind", "value"],
    properties: { kind: { const: kind }, value },
  });
  const [map] = controls({
    input: {
      body: {
        properties: {
          entries: {
            type: "object",
            additionalProperties: {
              oneOf: [
                variant("plain", { type: "string", minLength: 2 }),
                variant("list", {
                  type: "array",
                  uniqueItems: true,
                  items: { type: "integer", enum: [1, 2] },
                }),
              ],
            },
          },
        },
      },
    },
  });
  assert.match(surface([map]), /Dictionary\("0"\)/);
  assert.equal(
    inputIssue(map, {
      a: { kind: "plain", value: "ok" },
      b: { kind: "list", value: [1, 2] },
    }),
    undefined,
  );
  assert.match(inputIssue(map, { a: { kind: "plain" } })!, /Add/);
  assert.match(
    inputIssue(map, { a: { kind: "list", value: [2, 2] } })!,
    /duplicates/,
  );
  assert.match(inputIssue(map, { a: { kind: "list", value: [3] } })!, /valid/);
  assert.match(inputIssue(map, { a: { kind: "other" } })!, /Check/);
});
