import {
  maxSteps,
  type Origin,
  type Row,
  type ToolInput,
} from "@/lib/workspace";
import { Problem } from "./contracts";
import { checkData, values } from "./schema";

export type Parent = { id: string; step: number; source: string; row: Row };

// Never give a planner the returned values. It chooses a reference from this
// description. The server substitutes an exact typed value from the original row.
export function references(parent: Parent) {
  if (parent.step >= maxSteps)
    throw new Problem("This task has reached the step limit.");
  const { row } = parent;
  const { id, fields, ...common } = row;
  const cells = [...Object.entries(common), ...Object.entries(fields ?? {})];
  return cells.flatMap(([name, value], i) => {
    if (
      value == null ||
      value === "" ||
      typeof value === "object" ||
      name.length > 80 ||
      /password|secret|token|credential|api[_-]?key|cookie|authorization/i.test(
        name,
      )
    )
      return [];
    try {
      checkData(value);
    } catch {
      return [];
    }
    return [{ ref: "$ref" + i, name, type: typeof value, value }];
  });
}

export function context(parent: Parent) {
  const fields = references(parent).map(({ ref, name, type }) => ({
    ref,
    name,
    type,
  }));
  if (!fields.length)
    throw new Problem(
      "This record has no usable public fields. Pick a different one.",
    );
  return { source: parent.source, fields };
}

export function resolve(parent: Parent, proposed: ToolInput) {
  const fields = references(parent);
  const bindings: Origin["bindings"] = [];
  checkData(proposed);
  function visit(item: unknown, path: string): unknown {
    if (typeof item === "string" && item.includes("$ref")) {
      const source = fields.find((f) => f.ref === item);
      if (!source)
        throw new Problem(
          "Use a complete existing field reference as the input value.",
        );
      bindings.push({ from: source.name, to: path });
      return source.value;
    }
    if (Array.isArray(item))
      return item.map((x, i) => visit(x, path + "[" + i + "]"));
    if (item && typeof item === "object")
      return Object.fromEntries(
        Object.entries(item).map(([key, x]) => [
          key,
          visit(x, path ? path + "." + key : key),
        ]),
      );
    return item;
  }
  const input = values.parse(visit(proposed, ""));
  if (!bindings.length)
    throw new Problem(
      "The next operation needs a compatible field from the selected record.",
    );
  return {
    input,
    origin: {
      parent: parent.id,
      row: parent.row.id,
      title: parent.row.title,
      bindings,
    },
  };
}
