// Recognize structure only when every non-empty line belongs to it.
// Keep the original lines for edits, including quoting and separators.
export type Sheet = {
  kind: "RowTable";
  headings: string[];
  cells: string[][];
  keep: (indexes: number[]) => string;
};
type Lines = {
  kind: "TaskList" | "Outline";
  items: { title: string; body: string; done?: boolean }[];
  toggle: (index: number) => string;
  keep: (indexes: number[]) => string;
};
export type TextView = Sheet | Lines;

function splitCells(line: string, delimiter: string) {
  const cells: string[] = [];
  let quoted = false,
    field = "",
    closed = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quoted) {
      if (ch !== '"') field += ch;
      else if (line[i + 1] === '"') {
        field += '"';
        i++;
      } else {
        quoted = false;
        closed = true;
      }
    } else if (ch === delimiter) {
      cells.push(field.trim());
      field = "";
      closed = false;
    } else if (ch === '"' && delimiter !== "|") {
      if (closed || field) return;
      quoted = true;
    } else if (closed && ch.trim()) return;
    else field += ch;
  }
  if (quoted) return;
  cells.push(field.trim());
  return cells;
}

// Preserve each source object verbatim, including numeric literals and escapes.
function objectSheet(text: string): Sheet | undefined {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return;
  }
  if (!Array.isArray(data) || !data.length || data.length > 300) return;
  if (
    !data.every(
      (row) =>
        row !== null &&
        typeof row === "object" &&
        !Array.isArray(row) &&
        Object.values(row).every(
          (x) =>
            x === null ||
            typeof x === "boolean" ||
            typeof x === "string" ||
            (typeof x === "number" &&
              Number.isFinite(x) &&
              Math.abs(x) <= Number.MAX_SAFE_INTEGER),
        ),
    )
  )
    return;
  const headings = Object.keys(data[0]);
  if (
    !headings.length ||
    headings.length > 16 ||
    headings.some((h) => !h.trim() || h.length > 64) ||
    data.some(
      (row) =>
        Object.keys(row).length !== headings.length ||
        headings.some((h) => !Object.hasOwn(row, h)),
    )
  )
    return;
  const objects: string[] = [];
  let quoted = false,
    start = 0,
    keys = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted && ch === "\\") {
      i++;
      continue;
    }
    if (ch === '"') quoted = !quoted;
    if (quoted) continue;
    if (ch === "{") {
      start = i;
      keys = 0;
    }
    if (ch === ":") keys++;
    if (ch === "}") {
      if (keys !== headings.length) return;
      objects.push(text.slice(start, i + 1));
    }
  }
  if (objects.length !== data.length) return;
  return {
    kind: "RowTable",
    headings,
    cells: data.map((row) => headings.map((h) => JSON.stringify(row[h]))),
    keep: (ids) => "[" + ids.map((i) => objects[i]).join(",") + "]",
  };
}

export function textView(text: string): TextView | undefined {
  if (
    text.length > 32000 ||
    !text.trim() ||
    text.includes("\x00") ||
    /^\s*(?:\x60{3}|~~~)/m.test(text)
  )
    return;
  if (text.trimStart().startsWith("[")) return objectSheet(text);
  const newline = text.includes("\r\n") ? "\r\n" : "\n";
  const ending = text.endsWith(newline) ? newline : "";
  const raw = ending ? text.slice(0, -ending.length) : text;
  const lines = raw.split(newline);
  if (
    lines.length > 320 ||
    lines.length < 2 ||
    lines.some((line) => /[\r\n]/.test(line))
  )
    return;
  const join = (rows: string[]) => rows.join(newline) + ending;
  const headings = lines.flatMap((line, i) =>
    /^#{1,6}\s+\S/.test(line) ? [i] : [],
  );
  if (headings.length >= 2 && headings[0] === 0 && headings.length <= 80) {
    const sections = headings.map((start, i) =>
      lines.slice(start, headings[i + 1]),
    );
    return {
      kind: "Outline",
      items: sections.map(([title, ...body]) => ({
        title: title.replace(/^#+\s+/, ""),
        body: body.join(newline).trim(),
      })),
      keep: (ids) => join(ids.flatMap((i) => sections[i])),
      toggle: () => text,
    };
  }
  const tasks = lines.map((line) =>
    /^(\s*(?:[-*+]|\d+[.)])\s+)(?:\[([ xX])\]\s+)?(\S.*)$/.exec(line),
  );
  if (tasks.length <= 150 && tasks.every((t) => t !== null)) {
    const items = tasks.map((t) => ({
      title: t[3],
      body: "",
      done: t[2] == null ? undefined : t[2] !== " ",
    }));
    return {
      kind: "TaskList",
      items,
      toggle: (index) =>
        join(
          lines.map((line, i) =>
            index === i
              ? line.replace(
                  /^(\s*(?:[-*+]|\d+[.)])\s+)\[[ xX]\]/,
                  "$1[" + (items[i].done ? " " : "x") + "]",
                )
              : line,
          ),
        ),
      keep: (ids) => join(ids.map((i) => lines[i])),
    };
  }
  if (lines.some((line) => !line.trim() || line.length > 3000)) return;
  const markdown = lines[0].includes("|") && /^[\s|:-]+$/.test(lines[1]);
  const delimiter = markdown ? "|" : lines[0].includes("\t") ? "\t" : ",";
  if (
    !lines[0].includes(delimiter) ||
    (markdown && lines.some((line) => line.includes("\\|")))
  )
    return;
  const matrix = lines.map((line) =>
    splitCells(
      markdown ? line.trim().replace(/^\||\|$/g, "") : line,
      delimiter,
    ),
  );
  const columns = matrix[0];
  if (
    !columns ||
    columns.length < 2 ||
    columns.length > 16 ||
    new Set(columns).size !== columns.length ||
    columns.some((c) => !c || c.length > 64) ||
    !columns.some((c) => /\p{L}/u.test(c)) ||
    !matrix.every(
      (row): row is string[] =>
        row !== undefined && row.length === columns.length,
    )
  )
    return;
  const offset = markdown ? 2 : 1;
  if (markdown && !matrix[1].every((c) => /^:?-{3,}:?$/.test(c))) return;
  if (matrix.length < offset + 1 || (!markdown && matrix.length < 3)) return;
  // Be conservative about prose with incidental commas.
  if (
    delimiter === "," &&
    columns.some((c) => /[.!?]$/.test(c) || c.split(/\s+/).length > 5)
  )
    return;
  return {
    kind: "RowTable",
    headings: columns,
    cells: matrix.slice(offset),
    keep: (ids) =>
      join([...lines.slice(0, offset), ...ids.map((i) => lines[i + offset])]),
  };
}
