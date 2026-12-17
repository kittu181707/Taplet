import { value, type Field } from "./layout";
import type { Row } from "./workspace";

const day = 86_400_000;
const steps = [
  1,
  5,
  10,
  50,
  100,
  250,
  500,
  1000,
  2000,
  5000,
  10_000,
  15_000,
  30_000,
  60_000,
  120_000,
  300_000,
  600_000,
  900_000,
  1_800_000,
  3_600_000,
  7_200_000,
  14_400_000,
  21_600_000,
  43_200_000,
  day,
  day * 2,
  day * 3,
  day * 7,
  day * 14,
  day * 28,
  day * 56,
  day * 91,
  day * 182,
  day * 365,
];
export type TimedRecord = { row: Row; time: number };
type Window = { start: number; end: number; items: TimedRecord[] };

export function recordTimeline(
  rows: Row[],
  field: Pick<Field, "key" | "kind">,
) {
  const isOffset = field.kind === "offset";
  let dateOnly = !isOffset;
  const items: TimedRecord[] = [];
  for (const row of rows) {
    const cell = value(row, field.key);
    const time =
      field.kind === "date" && typeof cell === "string"
        ? Date.parse(cell)
        : isOffset && typeof cell === "number" && cell >= 0
          ? cell * (/ms$/i.test(field.key) ? 1 : 1000)
          : NaN;
    if (!Number.isSafeInteger(Math.trunc(time))) continue;
    if (typeof cell === "string" && cell.length > 10) dateOnly = false;
    items.push({ row, time });
  }
  items.sort((a, b) => a.time - b.time);
  const windows: Window[] = [];
  if (items.length) {
    const earliest = items[0].time;
    const latest = items[items.length - 1].time;
    const target = Math.max(dateOnly ? day : 1, (latest - earliest) / 7);
    const size =
      steps.find((step) => target <= step) ?? Math.ceil(target / day) * day;
    const start = Math.floor(earliest / size) * size;
    const count = Math.floor((latest - start) / size) + 1;
    for (let i = 0; i < count; i++)
      windows.push({
        start: start + i * size,
        end: start + (i + 1) * size,
        items: [],
      });
    for (const item of items)
      windows[Math.floor((item.time - start) / size)].items.push(item);
  }
  return {
    windows,
    dateOnly,
    isOffset,
    total: items.length,
    missing: rows.length - items.length,
  };
}

const compactDate = new Intl.DateTimeFormat(undefined, {
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});
const date = new Intl.DateTimeFormat(undefined, {
  year: "numeric",
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});
const timestamp = new Intl.DateTimeFormat(undefined, {
  month: "short",
  day: "numeric",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
  timeZone: "UTC",
});
const timeOfDay = new Intl.DateTimeFormat(undefined, {
  month: "short",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
  timeZone: "UTC",
});
function clock(ms: number) {
  const seconds = Math.floor(ms / 1000);
  const hours = Math.floor(seconds / 3600);
  const mins = Math.floor(seconds / 60) % 60;
  const secs = String(seconds % 60).padStart(2, "0");
  const fraction = Math.floor(ms % 1000);
  return (
    (hours ? hours + ":" + String(mins).padStart(2, "0") : mins) +
    ":" +
    secs +
    (fraction ? "." + String(fraction).padStart(3, "0").replace(/0+$/, "") : "")
  );
}
export function recordTimeLabel(
  time: number,
  mode: { isOffset: boolean; dateOnly: boolean },
  compact = false,
) {
  if (mode.isOffset) return clock(time);
  if (mode.dateOnly) return (compact ? compactDate : date).format(time);
  return (compact ? timeOfDay : timestamp).format(time);
}
export function recordWindowLabel(
  range: { start: number; end: number },
  mode: { isOffset: boolean; dateOnly: boolean },
  compact = false,
) {
  const start = recordTimeLabel(range.start, mode, compact);
  const end = recordTimeLabel(
    range.end - (mode.dateOnly ? 1 : 0),
    mode,
    compact,
  );
  return start === end ? start : start + " – " + end;
}
