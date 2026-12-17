import type { Row } from "./workspace";

export type Field = {
  id: string;
  key: string;
  label: string;
  kind: "number" | "boolean" | "text" | "date" | "offset";
  coverage: number;
  distinct: number;
  canGroup: boolean;
  canEdit: boolean;
  canChart: boolean;
  canRank: boolean;
};
export type Profile = { count: number; fields: Field[] };
export type View = {
  icon?: import("./dock-icon").IconDesign;
  program: string;
  minutes: number | null;
  adapted: boolean;
  repaired: boolean;
};
const builtins = ["seconds", "views", "likes", "comments"] as const;

export function value(row: Row, key: string) {
  if (
    key === "title" ||
    key === "byline" ||
    key === "seconds" ||
    key === "views" ||
    key === "likes" ||
    key === "comments"
  )
    return row[key];
  const name = key.slice(6);
  return row.fields && Object.hasOwn(row.fields, name)
    ? row.fields[name]
    : undefined;
}

export function profile(rows: Row[]): Profile {
  const keys = [
    "title",
    "byline",
    ...builtins,
    ...new Set(
      rows.flatMap((r) => Object.keys(r.fields ?? {}).map((k) => "field:" + k)),
    ),
  ];
  const fields: Field[] = [];
  for (const key of keys) {
    const cells = rows
      .map((r) => value(r, key))
      .filter((c) => c !== undefined && c !== "");
    if (!cells.length) continue;
    const name = key.replace(/^field:/, "");
    const label = name
      .replace(/([a-z])([A-Z])/g, "$1 $2")
      .replace(/[._-]+/g, " ")
      .trim()
      .slice(0, 64);
    const numeric = cells.every(
      (c) => typeof c === "number" && Number.isFinite(c),
    );
    const distinct = new Set(cells).size;
    const date = cells.every(
      (c) =>
        typeof c === "string" &&
        /^\d{4}-\d\d-\d\d(?:T\d\d:\d\d.*)?$/.test(c) &&
        Number.isFinite(Date.parse(c)) &&
        new Date(c.slice(0, 10)).toISOString().slice(0, 10) === c.slice(0, 10),
    );
    const offset =
      numeric &&
      /^(start|offset|starttime)[_ -]?(ms|seconds)$/i.test(name) &&
      cells.every((c) => Number(c) >= 0);
    const kind = offset
      ? "offset"
      : date
        ? "date"
        : numeric
          ? "number"
          : cells.every((c) => typeof c === "boolean")
            ? "boolean"
            : "text";
    const technical =
      /(^|[ .])(id|url|href|slug|key|link|code|uuid|thumbnail)( |$)/i.test(
        label,
      ) || cells.some((c) => typeof c === "string" && /^https?:/i.test(c));
    fields.push({
      key,
      label,
      id: "f" + fields.length,
      kind,
      coverage: cells.length,
      distinct,
      canGroup:
        !technical &&
        distinct > 1 &&
        distinct <= 12 &&
        cells.every((c) => String(c).length <= 40) &&
        (kind === "boolean" || (distinct < cells.length && kind === "text")),
      canEdit:
        !technical &&
        kind === "text" &&
        cells.every((c) => typeof c === "string"),
      canRank: !technical && distinct > 1 && (numeric || date),
      canChart:
        !technical &&
        kind === "number" &&
        cells.length > 1 &&
        cells.every((c) => Number(c) >= 0),
    });
    if (fields.length === 32) break;
  }
  return { count: rows.length, fields };
}

// Shared component signatures keep the model instructions and validator in sync.
export const primaryViews = [
  "Results",
  "Compare",
  "Timeline",
  "Editor",
  "Groups",
  "Plot",
] as const;
export const catalog = {
  Filters: "Search and sort loaded records",
  QuickPicks:
    "Shortlist by highest or lowest values, dates or a user-adjustable cutoff for numeric and date comparisons",
  Facet: "Filter by one repeated category or boolean field",
  TimeBudget: "Fit selected durations into the requested minutes",
  Bars: "Rank rows by one nonnegative numeric field with proportional bars",
  Groups:
    "Browse expandable groups by one category, see counts and shortlist all items in a group",
  Plot: "Explore a relationship or trade-off between two distinct numeric measures, with selectable points and regions",
  Results: "Browse records with optional supporting fields",
  Compare: "Compare chosen columns across records",
  Timeline: "Explore rows in chronological order using one timestamp or offset",
  Editor: "Edit a working copy of text columns before export",
  Shortlist: "Choose, reorder and export rows",
} as const;
export type Block = keyof typeof catalog;
type Rule = { keys: string[]; min: number; max: number };
export function rules(p: Profile) {
  const ids = (predicate: (f: Field) => boolean) =>
    p.fields.filter(predicate).map((f) => f.id);
  const cols = ids((f) => f.key !== "title");
  const rule = (keys: string[] = [], min = 0, max = min): Rule => ({
    keys,
    min,
    max,
  });
  return {
    Filters: rule(),
    QuickPicks: rule(
      ids((f) => f.canRank),
      1,
    ),
    Facet: rule(
      ids((f) => f.canGroup),
      1,
    ),
    TimeBudget: rule(
      ids((f) => f.key === "seconds"),
      1,
    ),
    Bars: rule(
      ids((f) => f.canChart),
      1,
    ),
    Groups: rule(
      ids((f) => f.canGroup),
      1,
    ),
    Plot: rule(
      ids(
        (f) =>
          p.count >= 3 &&
          f.kind === "number" &&
          f.canRank &&
          f.coverage === p.count,
      ),
      2,
    ),
    Results: rule(cols, 0, 3),
    Compare: rule(cols, 1, 5),
    Timeline: rule(
      ids((f) => f.kind === "date" || f.kind === "offset"),
      1,
    ),
    Editor: rule(
      ids((f) => f.canEdit),
      1,
      3,
    ),
    Shortlist: rule(),
  } satisfies Record<Block, Rule>;
}

export function instructions(p: Profile) {
  return Object.entries(rules(p)).flatMap(([name, r]) => {
    if (r.keys.length < r.min) return [];
    return [
      {
        name,
        purpose: catalog[name as Block],
        allowedFieldIds: r.keys,
        min: r.min,
        max: r.max,
      },
    ];
  });
}

// Match labels as whole phrases. No task vocabulary, provider names or row
// values are needed when inference is unavailable.
export function relevantFields(p: Profile, goal: string) {
  const normalize = (v: string) =>
    " " +
    v
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, " ")
      .trim() +
    " ";
  const query = normalize(goal);
  return p.fields
    .flatMap((f) => {
      const label = normalize(f.label);
      const index = label.length > 2 ? query.indexOf(label) : -1;
      return index < 0 ? [] : [{ id: f.id, index, length: label.length }];
    })
    .sort((a, b) => a.index - b.index || b.length - a.length)
    .map((f) => f.id);
}
export function fallback(
  p: Profile,
  minutes: number | null = null,
  goal = "",
): View {
  const available = rules(p);
  const timed = minutes && available.TimeBudget.keys[0];
  const mentioned = relevantFields(p, goal);
  const score = (f: Field) =>
    mentioned.includes(f.id) ? mentioned.length - mentioned.indexOf(f.id) : 0;
  const fields = [...p.fields].sort(
    (a, b) => score(b) - score(a) || b.coverage - a.coverage,
  );
  const details = fields.filter(
    (f) =>
      available.Results.keys.includes(f.id) &&
      f.key !== "seconds" &&
      f.key !== "byline",
  );
  const cols = fields
    .filter(
      (f) =>
        available.Compare.keys.includes(f.id) &&
        (score(f) > 0 || (f.kind === "number" && f.canRank)),
    )
    .slice(0, 4)
    .map((f) => f.id);
  const date = fields.find((f) => available.Timeline.keys.includes(f.id));
  const facet = fields.find((f) => f.canGroup)?.id;
  const rank = fields.find((f) => f.canRank)?.id;
  const detailIds = details.slice(0, 3).map((f) => f.id);
  const grouped =
    !timed &&
    facet &&
    mentioned[0] === facet &&
    !cols.some((id) => id !== facet && mentioned.includes(id));
  const view = grouped
    ? 'Groups("' + facet + '")'
    : timed
      ? "Results()"
      : date && (cols.length < 2 || (score(date) > 0 && cols[0] === date.id))
        ? 'Timeline("' + date.id + '")'
        : cols.length >= 2
          ? 'Compare("' + cols.join(",") + '")'
          : detailIds.length
            ? 'Results("' + detailIds.join(",") + '")'
            : "Results()";
  return {
    program:
      "root = Workspace([Filters(), " +
      (timed ? 'TimeBudget("' + timed + '"), ' : "") +
      (!timed && !grouped && facet ? 'Facet("' + facet + '"), ' : "") +
      (!timed && rank ? 'QuickPicks("' + rank + '"), ' : "") +
      view +
      ", Shortlist()])",
    adapted: true,
    repaired: false,
    minutes: timed ? minutes : null,
  };
}

// Parse only the emitted subset and rebuild it from checked tokens. No actions,
// literal data, URLs, expressions or executable code can pass this boundary.
export function validateView(
  source: string,
  p: Profile,
  minutes: number | null,
  requiredMinutes: number | null = null,
): View {
  const limits = rules(p);
  const content = /^root\s*=\s*Workspace\(\s*\[([^\[\]]+)\]\s*\)$/.exec(
    source.trim(),
  )?.[1];
  if (!content || source.length > 650)
    throw Error("Use a single Workspace root with a flat array of controls.");
  const token =
    /\s*([A-Za-z]+)\(\s*(?:"(f\d+(?:\s*,\s*f\d+)*)")?\s*\)\s*(,|$)/gy;
  const parts: string[] = [],
    names: Block[] = [];
  while (token.lastIndex < content.length) {
    const m = token.exec(content);
    if (!m || !Object.hasOwn(limits, m[1]))
      throw Error("Use only the advertised controls and quoted field IDs.");
    const name = m[1] as Block;
    const ids = m[2]?.split(/\s*,\s*/) ?? [];
    const { keys, min, max } = limits[name];
    if (
      names.includes(name) ||
      ids.length < min ||
      ids.length > max ||
      ids.some((id) => !keys.includes(id)) ||
      new Set(ids).size !== ids.length
    )
      throw Error(
        "Invalid arguments or repeated control for " +
          name +
          ". Use its available field IDs.",
      );
    names.push(name);
    parts.push(
      name + "(" + (ids.length ? JSON.stringify(ids.join(",")) : "") + ")",
    );
  }
  if (!primaryViews.some((n) => n === names.at(-2)))
    throw Error("Place optional controls before the primary view.");
  if (
    names[0] !== "Filters" ||
    names.at(-1) !== "Shortlist" ||
    names.filter((n) => primaryViews.some((v) => v === n)).length !== 1
  )
    throw Error(
      "Start with Filters, use one primary view, end with Shortlist.",
    );
  if (
    requiredMinutes &&
    limits.TimeBudget.keys.length &&
    !names.includes("TimeBudget")
  )
    throw Error("Include TimeBudget for the supplied duration limit.");
  const budget = names.includes("TimeBudget")
    ? (requiredMinutes ?? minutes)
    : null;
  if (
    names.includes("TimeBudget") &&
    (!budget || !Number.isInteger(budget) || budget < 1 || budget > 720)
  )
    throw Error("TimeBudget needs a real time constraint in minutes.");
  return {
    program: "root = Workspace([" + parts.join(", ") + "])",
    minutes: budget,
    adapted: false,
    repaired: false,
  };
}

// Only an explicit aggregate limit in the original user request can set a
// budget. A duration field, a range or an individual item limit is not one.
export function durationBudget(text: string): number | null {
  const totals = [];
  for (const match of text.matchAll(
    /\b(\d+(?:\.\d+)?)\s*[- ]?\s*(?:(hours?|hrs?)\b(?:[\s,]+(?:and\s+)?(\d+(?:\.\d+)?)\s*[- ]?\s*(?:minutes?|mins?)\b)?|(?:minutes?|mins?)\b)/gi,
  )) {
    const [span, count, hours, extraMinutes] = match;
    const before =
      text
        .slice(0, match.index)
        .split(/[;.!?\n]/)
        .at(-1) ?? "";
    const after = text.slice(match.index + span.length);
    const following = after.replace(
      /^\s*(?:(?:or less|at most|maximum|max|long|in length)\b[\s,]*)+/i,
      "",
    );
    const scope = before.split(/,|\b(?:and|but|then)\b/i).at(-1) ?? "";
    if (
      /\d(?:\s*(?:minutes?|mins?|hours?|hrs?))?\s*(?:[-–—]|to|or)\s*$/i.test(
        before,
      ) ||
      /^\s*(?:[-–—]|to|or)\s*\d/i.test(after) ||
      /\b(?:each|every|per|apiece)\b/i.test(scope) ||
      /^\s*(?:each|per|apiece|for\s+(?:each|every))\b/i.test(following)
    )
      continue;
    const aggregate =
      /\b(?:total|combined|overall)(?:\s+(?:time|duration|budget|limit))?\s*(?:(?:of|is|within|under|up to|at most)\s*)?[:=]?\s*$/i.test(
        before,
      ) ||
      /\b(?:time|duration|playback)\s+(?:limit|budget)\s*(?:of|is|:|=)?\s*$/i.test(
        before,
      ) ||
      /^\s*(?:in total|total|combined|altogether|overall|watchlist|playlist|queue)\b/i.test(
        following,
      ) ||
      /\b(?:watchlist|playlist|queue)\s+(?:of|within|under|up to)\s*$/i.test(
        before,
      ) ||
      /\b(?:fit|squeeze)\b.{0,90}\b(?:in|into|within|under)\s*(?:(?:exactly|at most|no more than)\s+)?$/i.test(
        before,
      ) ||
      /\b(?:watch|listen|read|play|finish|complete)\b.{0,90}\b(?:in|within)\s*(?:(?:exactly|at most|no more than)\s+)?$/i.test(
        before,
      ) ||
      (/\bhave\s+(?:(?:just|only)\s+)?$/i.test(before) &&
        /^\s*(?:to|for)\s+(?:watch|listen|read|play|finish|complete)\b/i.test(
          after,
        ));
    if (aggregate) {
      const minutes =
        Number(count) * (hours ? 60 : 1) + Number(extraMinutes ?? 0);
      if (Number.isInteger(minutes) && minutes > 0 && minutes <= 720)
        totals.push(minutes);
    }
  }
  return totals.length === 1 ? totals[0] : null;
}
