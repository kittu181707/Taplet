import type { Row } from "@/lib/workspace";

export class Problem extends Error {}
function link(raw: unknown) {
  if (typeof raw !== "string" || raw.length > 1500) return;
  try {
    const url = new URL(raw);
    if (url.protocol === "https:" && !url.username && !url.password)
      return url.href;
  } catch {
    /* Unusable source */
  }
}
function count(value: unknown) {
  return typeof value === "number" && Number.isFinite(value) && value >= 0
    ? value
    : undefined;
}
function label(value: unknown) {
  return typeof value === "string" ? value.trim().slice(0, 250) : "";
}

type Cell = string | number | boolean;
const hidden =
  /^(__proto__|prototype|constructor)$|password|api[_-]?key|authorization|cookie|credential|secret|(?:access|auth|session|refresh)[_-]?token|^token$/i;
export function sourceText(output: unknown) {
  return JSON.stringify(output, (key, value) =>
    hidden.test(key) ? undefined : value,
  );
}
function flatten(
  value: unknown,
  fields: Record<string, Cell>,
  name = "",
  depth = 0,
) {
  if (depth > 4 || Object.keys(fields).length >= 35) return;
  if (
    typeof value === "string" ||
    typeof value === "number" ||
    typeof value === "boolean"
  ) {
    if (value !== "" && !hidden.test(name)) fields[name || "value"] = value;
  } else if (value && typeof value === "object") {
    for (const [key, x] of Object.entries(value).slice(0, 35)) {
      if (hidden.test(key)) continue;
      if (Array.isArray(x) && x.length > 8) continue;
      flatten(x, fields, name ? name + "." + key : key, depth + 1);
    }
  }
}

// Pick the main collection in a nested envelope, or one scalar/object.
// Preserve the original JSON separately for fields outside the compact projection.
function collection(output: unknown) {
  let best: unknown[] | undefined;
  let score = -1;
  function walk(v: unknown, depth: number) {
    if (!v || typeof v !== "object" || depth > 4) return;
    if (Array.isArray(v)) {
      const candidate =
        (v[0] && typeof v[0] === "object" ? 100 : 0) +
        Math.min(v.length, 30) -
        depth;
      if (candidate > score || !best) {
        score = candidate;
        best = v;
      }
      if (v.length === 1) walk(v[0], depth + 1);
    } else
      for (const [key, x] of Object.entries(v).slice(0, 35))
        if (!hidden.test(key)) walk(x, depth + 1);
  }
  if (Array.isArray(output)) return output;
  walk(output, 0);
  if (best && score >= 90) return best;
  if (
    best?.length === 0 &&
    output &&
    typeof output === "object" &&
    Object.keys(output).every(
      (k) =>
        Array.isArray((output as Record<string, unknown>)[k]) ||
        /^(query|limit|offset|total|count|page|status)$/i.test(k),
    )
  )
    return best;
  if (
    best &&
    output &&
    typeof output === "object" &&
    Object.keys(output).length === 1
  )
    return best;
  return [output];
}

export function project(output: unknown) {
  if (output === null || output === undefined || output === "")
    throw new Problem("The tool returned no readable data.");
  const items = collection(output);
  const rows: Row[] = [];
  const seen = new Set<string>();
  let compact = false;
  for (const item of items.slice(0, 100)) {
    const f: Record<string, Cell> = Object.create(null);
    flatten(item, f);
    const keys = Object.keys(f);
    if (!keys.length) continue;
    const url = link(f.url ?? f.link ?? f.href);
    const titleKey =
      [
        "title",
        "name",
        "label",
        "model_name",
        "text",
        "description",
        "value",
      ].find((k) => label(f[k])) ??
      keys.find((k) => typeof f[k] === "string" && k !== "url") ??
      keys[0];
    if (!url && keys.every((k) => ["url", "title"].includes(k)) && f.url)
      continue;
    const title =
      label(f[titleKey]) ||
      titleKey + " · " + String(f[titleKey]).slice(0, 100);
    const byline =
      label(f["channel.name"]) ||
      label(f.subreddit) ||
      label(f["author.displayName"]) ||
      (url ? new URL(url).hostname : "");
    if (url && seen.has(url)) continue;
    if (url) seen.add(url);
    const fields: Record<string, Cell> = {};
    for (const key of keys) {
      if (
        ["views", "likes", "comments", "durationSeconds"].includes(key) &&
        count(f[key]) !== undefined
      )
        continue;
      if (
        (key === titleKey && title === f[key]) ||
        f[key] === byline ||
        f[key] === url
      )
        continue;
      if (Object.keys(fields).length >= 18) {
        compact = true;
        break;
      }
      if (String(f[key]).length > 2000) compact = true;
      fields[key] = typeof f[key] === "string" ? f[key].slice(0, 2000) : f[key];
    }
    rows.push({
      id: String(rows.length + 1),
      title,
      url,
      byline,
      fields,
      seconds: count(f.durationSeconds) || undefined,
      views: count(f.views),
      likes: count(f.likes),
      comments: count(f.comments),
    });
  }
  if (items.length && !rows.length)
    throw new Problem("The tool returned no displayable records.");
  const notice =
    compact || items.length > rows.length
      ? "Compact preview of " +
        rows.length +
        " records. Download the source JSON for the complete response."
      : undefined;
  return { rows, notice };
}
export function normalize(output: unknown) {
  return project(output).rows;
}

// Accept only a small grammar. Never run tool actions, arbitrary text or URLs from a model.
export function bind(program: string, rows: Row[], minutes: number | null) {
  const timed = rows.some((r) => r.seconds !== undefined);
  const match =
    /^root\s*=\s*Workspace\(\[\s*((?:[A-Za-z]+\(\)\s*,?\s*)+)\]\)$/.exec(
      program.trim(),
    );
  const parts = match?.[1].split(",").map((x) => x.trim()) ?? [];
  const valid =
    parts.length === new Set(parts).size &&
    parts.every((p) =>
      [
        "Filters()",
        "TimeBudget()",
        "Results()",
        "Compare()",
        "Shortlist()",
      ].includes(p),
    ) &&
    parts.includes("Shortlist()") &&
    parts.includes("Filters()") &&
    parts.includes("Results()") !== parts.includes("Compare()");
  const controls = valid ? parts : ["Filters()", "Results()", "Shortlist()"];
  if (!timed && controls.includes("TimeBudget()"))
    controls.splice(controls.indexOf("TimeBudget()"), 1);
  if (minutes && timed && !controls.includes("TimeBudget()"))
    controls.unshift("TimeBudget()");
  return {
    program: "root = Workspace([" + controls.join(", ") + "])",
    adapted: !valid,
  };
}
