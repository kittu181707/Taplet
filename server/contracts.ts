import { z } from "zod";
import type { Row } from "@/lib/workspace";

export class Problem extends Error {}
const text = z.string().trim().min(1);
export const target = z.object({ provider: text, endpoint: text });
export const card = target.extend({
  displayName: text,
  displayDescription: z.string().default(""),
  price: z.unknown(),
});
export const free = z.object({
  type: z.literal("PER_CALL"),
  amount: z.object({ value: z.literal(0), currency: z.literal("USD") }),
});
export const input = z
  .object({
    bodyType: z.literal("json"),
    body: z.object({
      type: z.literal("object"),
      properties: z.object({
        query: z.object({
          type: z.literal("string"),
          maxLength: z.number().int().positive(),
          minLength: z.number().int().optional(),
        }),
      }),
      required: z.tuple([z.literal("query")]),
    }),
  })
  .strict();

export const detail = target.extend({
  input,
  price: free,
  summary: z.string().default(""),
});
export const intent = z.object({
  title: text.max(70),
  discovery: text.max(120),
  search: text.max(180),
  minutes: z.number().int().min(1).max(720).nullable(),
});
export const choice = z.object({
  index: z.number().int(),
  reason: text.max(240),
  program: z.string().max(300),
});

// Limit this local milestone to public content searches. Discovery still supplies
// the exact provider, endpoint, inputs and price on every request.
export function publicSearch(c: z.infer<typeof card>) {
  return (
    free.safeParse(c.price).success &&
    /\bsearch\b/i.test(c.displayName) &&
    /\b(video[s]?|posts?|articles?|books?|podcasts?|news|tutorials?)\b/i.test(
      c.displayDescription,
    ) &&
    !/people|contacts?|profiles?|users?|linkedin|email|private/i.test(
      c.displayName + " " + c.displayDescription,
    )
  );
}

export function canUse(d: z.infer<typeof detail>, search: string) {
  const q = d.input.body.properties.query;
  return search.length >= (q.minLength ?? 1) && search.length <= q.maxLength;
}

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

export function normalize(output: unknown): Row[] {
  if (!output || typeof output !== "object")
    throw new Problem("No readable result came back. Try a different source.");
  const arrays: unknown[][] = Array.isArray(output)
    ? [output]
    : Object.values(output).filter(Array.isArray);
  if (!arrays.length)
    throw new Problem("This result format needs a different viewer.");
  const seen = new Set<string>();
  const rows: Row[] = [];
  for (const value of arrays.flat().slice(0, 50)) {
    if (!value || typeof value !== "object") continue;
    const item = value as Record<string, unknown>;
    const nested = (x: unknown, k: string) =>
      x && typeof x === "object"
        ? label((x as Record<string, unknown>)[k])
        : "";
    const url = link(item.url);
    const title = label(item.title) || label(item.text);
    if (!url || !title || seen.has(url)) continue;
    seen.add(url);
    rows.push({
      id: String(rows.length + 1),
      title,
      url,
      byline:
        nested(item.channel, "name") ||
        label(item.subreddit) ||
        nested(item.author, "displayName") ||
        new URL(url).hostname,
      seconds: count(item.durationSeconds) || undefined,
      views: count(item.views),
      likes: count(item.likes),
      comments: count(item.comments),
    });
  }
  if (!rows.length && arrays.some((a) => a.length))
    throw new Problem(
      "The source returned records without usable titles or links.",
    );
  return rows;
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
