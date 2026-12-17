import { value, type Field } from "./layout";
import type { Row } from "./workspace";

type Direction = "ascending" | "descending";
type Order = { field: Field; direction: Direction };

function directions(field: Field): [Direction, Direction] {
  return field.kind === "number" && field.key !== "seconds"
    ? ["descending", "ascending"]
    : ["ascending", "descending"];
}

export function recordSortOptions(field: Field) {
  const labels =
    field.key === "seconds"
      ? ["shortest first", "longest first"]
      : field.kind === "date" || field.kind === "offset"
        ? ["earliest first", "latest first"]
        : field.kind === "number"
          ? ["lowest first", "highest first"]
          : field.kind === "boolean"
            ? ["no first", "yes first"]
            : ["A–Z", "Z–A"];
  return directions(field).map((direction, index) => ({
    // Existing snapshots encode the preferred direction as just the field ID.
    id: field.id + (index ? ":reverse" : ""),
    label: field.label + ": " + labels[direction === "ascending" ? 0 : 1],
    direction,
  }));
}

export function readRecordSort(fields: Field[], id: string): Order | undefined {
  const field = fields.find((f) => f.id === id || f.id + ":reverse" === id);
  if (!field) return;
  return { field, direction: directions(field)[id === field.id ? 0 : 1] };
}

export function nextRecordSort(field: Field, current: string) {
  const [first, second] = recordSortOptions(field);
  return current === first.id
    ? second.id
    : current === second.id
      ? ""
      : first.id;
}

function cell(row: Row, field: Field) {
  const v = value(row, field.key);
  if (typeof v === "string" && !v.trim()) return;
  if (field.kind === "date") {
    const time = typeof v === "string" ? Date.parse(v) : NaN;
    return Number.isFinite(time) ? time : undefined;
  }
  if (typeof v === "number" && !Number.isFinite(v)) return;
  return v;
}

export function orderRecords(rows: Row[], order?: Order) {
  if (!order) return rows;
  const { field, direction } = order;
  return rows
    .map((row) => ({ row, value: cell(row, field) }))
    .sort(({ value: a }, { value: b }) => {
      if (a === undefined || b === undefined)
        return Number(a === undefined) - Number(b === undefined);
      const difference =
        typeof a === "number" && typeof b === "number"
          ? a - b
          : typeof a === "boolean" && typeof b === "boolean"
            ? Number(a) - Number(b)
            : String(a).localeCompare(String(b), undefined, { numeric: true });
      return direction === "ascending" ? difference : -difference;
    })
    .map(({ row }) => row);
}
