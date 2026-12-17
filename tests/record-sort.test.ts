import test from "node:test";
import assert from "node:assert/strict";
import { profile } from "../lib/layout";
import type { Row } from "../lib/workspace";
import {
  nextRecordSort,
  orderRecords,
  readRecordSort,
  recordSortOptions,
} from "../lib/record-sort";

const rows: Row[] = [
  {
    id: "one",
    title: "North",
    byline: "",
    fields: {
      estimatedFee: 12,
      observed: "2026-12-12T08:00:00+04:00",
      statusLabel: "Phase 2",
      archived: false,
    },
  },
  {
    id: "two",
    title: "East",
    byline: "",
    fields: {
      estimatedFee: 0,
      observed: "2026-12-12T06:00:00Z",
      statusLabel: "Phase 11",
      archived: true,
    },
  },
  {
    id: "three",
    title: "West",
    byline: "",
    fields: { statusLabel: "", archived: false },
  },
  {
    id: "four",
    title: "South",
    byline: "",
    fields: { estimatedFee: 0, statusLabel: "Phase 1" },
  },
];
const fields = profile(rows).fields;
const field = (key: string) => fields.find((f) => f.key === "field:" + key)!;
const ordered = (id: string) =>
  orderRecords(rows, readRecordSort(fields, id)).map((row) => row.id);

test("arbitrary numeric fields can sort both directions without changing source or dropping missing rows", () => {
  const f = field("estimatedFee");
  const a = nextRecordSort(f, "");
  const b = nextRecordSort(f, a);
  assert.equal(a, f.id);
  assert.equal(b, f.id + ":reverse");
  assert.deepEqual(ordered(a), ["one", "two", "four", "three"]);
  assert.deepEqual(ordered(b), ["two", "four", "one", "three"]);
  assert.equal(nextRecordSort(f, b), "");
  assert.deepEqual(ordered(""), ["one", "two", "three", "four"]);
  assert.deepEqual(ordered("f99:reverse"), ordered(""));
  assert.deepEqual(
    recordSortOptions(f).map(({ label }) => label),
    ["estimated Fee: highest first", "estimated Fee: lowest first"],
  );
});

test("date offsets, natural text and booleans sort by their typed values", () => {
  const time = field("observed");
  assert.deepEqual(ordered(time.id), ["one", "two", "three", "four"]);
  assert.deepEqual(ordered(time.id + ":reverse"), [
    "two",
    "one",
    "three",
    "four",
  ]);
  const label = field("statusLabel");
  assert.deepEqual(ordered(label.id), ["four", "one", "two", "three"]);
  assert.deepEqual(ordered(label.id + ":reverse"), [
    "two",
    "one",
    "four",
    "three",
  ]);
  const toggle = field("archived");
  assert.deepEqual(ordered(toggle.id + ":reverse"), [
    "two",
    "one",
    "three",
    "four",
  ]);
});
