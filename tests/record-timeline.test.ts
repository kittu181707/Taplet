import assert from "node:assert/strict";
import test from "node:test";
import { recordTimeline, recordTimeLabel } from "../lib/record-timeline";
import type { Row } from "../lib/workspace";

function row(id: string, fields?: Row["fields"]): Row {
  return { id, title: id, byline: "", fields };
}

test("calendar bins show real gaps, preserve all timed records, and report missing timestamps", () => {
  const input = [
    row("later", { observed: "2026-05-12" }),
    row("first", { observed: "2026-05-01" }),
    row("undated"),
    row("second", { observed: "2026-05-01" }),
  ];
  const result = recordTimeline(input, { key: "field:observed", kind: "date" });
  assert.equal(result.total, 3);
  assert.equal(result.missing, 1);
  assert.equal(result.dateOnly, true);
  assert.ok(result.windows.length <= 8);
  assert.ok(result.windows.some((window) => window.items.length === 0));
  assert.deepEqual(
    result.windows.flatMap((window) => window.items.map(({ row }) => row.id)),
    ["first", "second", "later"],
  );
  for (const [i, window] of result.windows.entries()) {
    if (i) assert.equal(window.start, result.windows[i - 1].end);
    assert.equal(
      window.end - window.start,
      result.windows[0].end - result.windows[0].start,
    );
    assert.ok(
      window.items.every(
        ({ time }) => window.start <= time && time < window.end,
      ),
    );
  }
});

test("UTC offsets are chronological and media offsets use the bound field's real units", () => {
  const dates = [
    row("later", { observed: "2026-05-10T05:00:00Z" }),
    row("earlier", { observed: "2026-05-10T06:00:00+03:00" }),
  ];
  const calendar = recordTimeline(dates, {
    key: "field:observed",
    kind: "date",
  });
  assert.equal(calendar.dateOnly, false);
  assert.deepEqual(
    calendar.windows.flatMap((window) => window.items.map(({ row }) => row.id)),
    ["earlier", "later"],
  );
  const timed = [row("one", { startMs: 1250, offsetSeconds: 1.25 })];
  for (const key of ["field:startMs", "field:offsetSeconds"]) {
    const result = recordTimeline(timed, { key, kind: "offset" });
    assert.equal(result.windows[0].items[0].time, 1250);
    assert.equal(recordTimeLabel(1250, result), "0:01.25");
  }
});
