import { createHash, randomUUID } from "node:crypto";
import { z } from "zod";
import type { Guide, Selection, ToolInput } from "@/lib/workspace";
import { dollars } from "@/lib/workspace";
import { surface, durationScale, type Studio } from "@/lib/studio";
import {
  card,
  checkData,
  detail,
  sections,
  publicScope,
  validateInput,
  price,
} from "./schema";
import { arrange } from "./presentation";
import { controls } from "./controls";
import { Problem } from "./contracts";
import type { Ticket, Transport } from "./engine";
import { micros } from "./money";
import { offlineIcon } from "@/lib/dock-icon";

const unit = price.extend({
  type: z.literal("PER_UNIT"),
  unit: z.string().min(1),
  notes: z.array(z.string()).optional(),
  per: z.number().positive().default(1),
});
const matrix = price.extend({
  type: z.literal("PER_UNIT_MATRIX"),
  selectors: z.array(
    z.object({
      key: z.string(),
      in: z.string(),
      default: z.unknown().optional(),
    }),
  ),
  variants: z
    .array(
      z.object({
        when: z.record(z.string(), z.unknown()),
        price: z.union([unit, price]),
      }),
    )
    .min(1),
});
// Support input-dependent tiers only. Output-token tiers cannot be priced up front.
const tiered = price.extend({
  type: z.literal("TIERED"),
  tiers: z
    .array(
      z.object({
        when: z.record(
          z.string(),
          z.union([z.string(), z.boolean(), z.number()]),
        ),
        price: z.union([price, unit]),
        role: z.literal("primary").optional(),
      }),
    )
    .min(1),
});
const rates = z.union([price, unit, matrix, tiered]);
const schema = detail.extend({
  price: rates,
  method: z.string().optional(),
  categories: z.array(z.string()).default([]),
});
type Spec = z.infer<typeof schema>;
const forbidden =
  /\b(?:account|private|callback|webhook|booking|payment|purchase|order placement|send (?:an? )?(?:email|message|sms)|publish|post to|delete|modify|inbox|password|credential|clone|impersonat\w*|face swap|shell|command|script execution|execute code|exploit|vulnerability|scrap\w*|malware|weapon|adult|nsfw|undress)\b/i;
const creative =
  /\b(?:audio|video|music|image|images|speech|sound|transcription|transcribe|voice|translation|translate|ocr|pdf|document|animation|subtitle|summarization|embeddings?|rendering|upscale|denoise|text generation|file conversion|compression)\b/i;
const operation =
  /\b(?:generat\w*|convert\w*|creat\w*|isolat\w*|remov\w*|transcrib\w*|translat\w*|extract\w*|enhanc\w*|edit\w*|synthesi\w*|upscal\w*|denois\w*|reduc\w*|resiz\w*|transform\w*|clean\w*|render\w*|compress\w*|restor\w*|summari\w*|isolator|conversion|translation|transcription|ocr|\w+ to (?:speech|text|image|video|audio|markdown))\b/i;
function transformation(s: string) {
  const label = s.replace(/[_/-]/g, " ");
  return (
    creative.test(label) && operation.test(label) && !forbidden.test(label)
  );
}
function fingerprint(d: Spec) {
  return createHash("sha256")
    .update(JSON.stringify([d.provider, d.endpoint, d.input, d.price]))
    .digest("hex");
}
function selectRate(d: Spec, input: ToolInput) {
  const p = d.price;
  if (p.type === "TIERED") {
    const props = d.input.body?.properties as
      Record<string, { default?: unknown }> | undefined;
    const matches = p.tiers.filter((t) =>
      Object.entries(t.when).every(
        ([k, v]) =>
          String(input.body?.[k] ?? props?.[k]?.default) === String(v),
      ),
    );
    if (matches.length !== 1)
      throw new Problem(
        "Select all model and size settings to match exactly one price tier.",
      );
    return matches[0].price;
  }
  if (p.type !== "PER_UNIT_MATRIX") return p;
  const matches = p.variants.filter((v) =>
    Object.entries(v.when).every(([key, wanted]) => {
      const selector = p.selectors.find((s) => s.key === key);
      if (!selector) return false;
      const section = sections.find((s) => s === selector.in) ?? "body";
      const props = d.input[section]?.properties as
        Record<string, { default?: unknown; type?: string }> | undefined;
      // A matrix may use a derived toggle instead of an input property.
      // Only infer it when the inspected sibling has an unambiguous type.
      const sibling = key.replace(/_enabled$/i, "");
      const source = props?.[sibling];
      const value = input[section]?.[sibling] ?? source?.default;
      const enabled =
        sibling !== key && !props?.[key] && source?.type === "array"
          ? Array.isArray(value) && value.length > 0
          : undefined;
      const actual =
        input[section]?.[key] ??
        selector.default ??
        props?.[key]?.default ??
        enabled ??
        (props?.[key]?.type === "boolean" ? false : undefined);
      return actual !== undefined && String(actual) === String(wanted);
    }),
  );
  if (matches.length !== 1)
    throw new Problem(
      "Choose the pricing options for this tool to get a verified rate.",
    );
  return matches[0].price;
}
function rateLabel(p: z.infer<typeof price> | z.infer<typeof unit>) {
  if (p.type === "PER_UNIT" && /^characters?$/i.test(p.unit)) {
    const perThousand = (micros(p.amount.value)! * 1000) / p.per;
    if (Number.isSafeInteger(perThousand))
      return dollars(perThousand / 1e6) + " / 1,000 characters";
  }
  if (
    p.type === "PER_UNIT" &&
    p.unit === "second" &&
    (p.per === 60 || p.per === 3600)
  )
    return dollars(p.amount.value) + (p.per === 60 ? " / minute" : " / hour");
  return (
    dollars(p.amount.value) +
    (p.type === "PER_CALL"
      ? " per run"
      : " / " +
        (p.per === 1 ? "" : p.per + " ") +
        p.unit +
        (p.per === 1 ? "" : "s"))
  );
}
function units(rate: z.infer<typeof unit>, input: ToolInput) {
  const pairs = sections.flatMap((s) => Object.entries(input[s] ?? {}));
  const name = rate.unit.toLowerCase().replace(/s$/, "");
  if (name === "credit") {
    const notes = rate.notes?.join(" ") ?? "";
    const image = notes.match(
      /(\d+) credits? per (\d+) megapixels? of (?:input|output), rounded up/i,
    );
    const w = input.body?.source_width,
      h = input.body?.source_height;
    if (
      image &&
      typeof w === "number" &&
      typeof h === "number" &&
      !Object.keys(input.body ?? {}).some((k) =>
        /scale|target|output_width|output_height/i.test(k),
      )
    )
      return Number(image[1]) * Math.ceil((w * h) / (Number(image[2]) * 1e6));
    const base = notes.match(/(\d+) credits? per call/i);
    const hold = notes.match(/(\w+): true holds (\d+) credits?/i);
    if (base && hold) return Number(input.body?.[hold[1]] ? hold[2] : base[1]);
  }
  if (["second", "minute", "hour"].includes(name)) {
    const durations = pairs.flatMap(([key, v]) => {
      const scale = durationScale(key);
      return scale && typeof v === "number" ? [v / scale] : [];
    });
    if (durations.length === 1)
      return (
        durations[0] / (name === "second" ? 1 : name === "minute" ? 60 : 3600)
      );
  }
  if (name === "character" || name === "byte") {
    const words = pairs.filter(
      ([k, v]) =>
        /^(text|prompt|content|input|script)$/i.test(k) &&
        typeof v === "string",
    );
    if (words.length === 1) {
      const text = String(words[0][1]);
      return name === "byte"
        ? Buffer.byteLength(text, "utf8")
        : Array.from(text).length;
    }
  }
  const amount = pairs.find(
    ([k, v]) =>
      typeof v === "number" &&
      [
        name + "s",
        "num_" + name + "s",
        "number_of_" + name + "s",
        name + "_count",
        "expected_" + name + "s",
      ].includes(k.toLowerCase()),
  );
  if (amount) return Number(amount[1]);
  if (name === "image" && pairs.some(([k]) => /prompt|image_url/i.test(k)))
    return Number(input.body?.n ?? input.body?.count ?? 1);
  throw new Problem(
    "Monid needs a measurable " +
      name +
      " quantity. Add the duration or quantity, or choose another tool.",
  );
}
export function quoteRate(d: Spec, input: ToolInput) {
  const p = selectRate(d, input);
  if (p.type === "PER_CALL")
    return { price: p.amount.value, basis: rateLabel(p) };
  const n = units(p, input);
  if (!Number.isFinite(n) || n <= 0)
    throw new Problem("Provide a positive usage quantity.");
  const cost = Math.ceil((micros(p.amount.value)! * n) / p.per - 1e-9) / 1e6;
  if (micros(cost) === null || !cost)
    throw new Problem("This price could not be verified.");
  // When only the browser knows the duration, Monid may require the
  // whole published unit as maxCost before it can inspect the file.
  const measured =
    Object.hasOwn(input.body ?? {}, "estimated_duration_seconds") &&
    !Object.hasOwn(
      d.input.body?.properties ?? {},
      "estimated_duration_seconds",
    ) &&
    /^(?:second|minute|hour)s?$/i.test(p.unit);
  const ceiling = measured ? Math.max(cost, p.amount.value) : cost;
  return {
    price: ceiling,
    usageEstimate: ceiling > cost ? cost : undefined,
    basis:
      rateLabel(p) +
      " · " +
      Number(n.toFixed(4)) +
      " " +
      p.unit +
      (n === 1 ? "" : "s"),
  };
}
function studio(d: Spec): Studio {
  const fields = controls(d);
  const p = d.price;
  const prices =
    p.type === "TIERED"
      ? p.tiers.map((t) => t.price)
      : p.type === "PER_UNIT_MATRIX"
        ? p.variants.map((v) => v.price)
        : [p];
  const possible = prices.filter(
    (p) =>
      p.type === "PER_CALL" ||
      /^(?:seconds?|minutes?|hours?|characters?|images?)$/i.test(p.unit) ||
      (/^bytes?$/i.test(p.unit) &&
        fields.some(
          (f) =>
            f.kind === "string" &&
            !f.optional &&
            /^(text|prompt|content|input|script)$/i.test(f.key),
        )) ||
      (p.unit === "credit" &&
        p.notes?.some((n) =>
          /credits? per (?:call|\d+ megapixels?)/i.test(n),
        )) ||
      fields.some(
        (f) =>
          f.key.toLowerCase().includes(p.unit.toLowerCase()) &&
          ["integer", "number"].includes(f.kind),
      ),
  );
  if (!possible.length)
    throw new Problem("This usage basis cannot be estimated safely.");
  // A measured duration used only to estimate the charge never goes to the provider.
  if (
    prices.some(
      (p) =>
        p.type === "PER_UNIT" && /^(?:second|minute|hour)s?$/i.test(p.unit),
    )
  ) {
    if (
      !fields.some((f) => durationScale(f.key)) &&
      fields.some(
        (f) =>
          f.file === "audio" ||
          f.file === "video" ||
          (f.file === "file" &&
            f.accept?.some((mime) => /^(?:audio|video)\//i.test(mime))),
      )
    )
      fields.push({
        section: "body",
        key: "estimated_duration_seconds",
        kind: "number",
        min: 0,
        optional: false,
        measurement: true,
      });
    for (const f of fields)
      if (durationScale(f.key) && /expected|estimated/i.test(f.key))
        f.optional = false;
    if (!fields.some((f) => durationScale(f.key)))
      throw new Problem("This tool has no measurable duration.");
  }
  fields.sort((a, b) => Number(a.optional) - Number(b.optional));
  const varied = new Set(possible.map(rateLabel)).size > 1;
  const cheapest = possible.slice().sort((a, b) => {
    if (a.type === "PER_UNIT" && b.type === "PER_UNIT" && a.unit === b.unit)
      return a.amount.value / a.per - b.amount.value / b.per;
    return a.amount.value - b.amount.value;
  })[0];
  return {
    provider: d.provider,
    endpoint: d.endpoint,
    readOnly: !transformation(description(d)),
    fields,
    key: fingerprint(d),
    program: surface(fields),
    metered: p.type !== "PER_CALL",
    rate: (varied ? "From " : "") + rateLabel(cheapest),
  };
}
function description(d: Spec) {
  return [d.endpoint, d.description || d.summary, ...d.categories]
    .join(" ")
    .replace(/[_/-]/g, " ");
}
function readSpec(
  raw: unknown,
  target: { provider: string; endpoint: string },
) {
  const d = schema.safeParse(raw).data;
  if (
    !d ||
    d.provider === "sfs" ||
    d.provider !== target.provider ||
    d.endpoint !== target.endpoint ||
    !["GET", "POST"].includes(d.method ?? "POST") ||
    forbidden.test(description(d))
  )
    throw new Problem(
      "This tool is unavailable or needs a different type of access.",
    );
  return d;
}
const listingSchema = z.object({ items: z.array(z.unknown()) });
const identity = (c: { provider: string; endpoint: string }) =>
  JSON.stringify([c.provider, c.endpoint]);
async function publicMatches(q: string, send: Transport) {
  const response = listingSchema.parse(
    await send("discover/endpoints", { q, readonly: true, limit: 25 }),
  );
  return new Set(
    response.items.flatMap((raw) => {
      const c = card.safeParse(raw).data;
      return c &&
        c.metrics?.status !== "outage" &&
        publicScope(c.displayName, c.displayDescription) &&
        !forbidden.test(c.displayName + " " + c.displayDescription)
        ? [identity(c)]
        : [];
    }),
  );
}
// Catalog previews are search suggestions only. Never use a listing as a
// quote, approval or a substitute for live inspection.
const previewCard = card.extend({
  categories: z.array(z.string()),
  price: rates,
});
export async function browseCatalog(send: Transport) {
  const pages = await Promise.allSettled(
    [true, false].map(async (readonly) => {
      const data = listingSchema.parse(
        await send("discover/endpoints", {
          q: "*",
          limit: 50,
          ...(readonly ? { readonly: true } : {}),
        }),
      );
      return data.items.flatMap((raw) => {
        const c = previewCard.safeParse(raw).data;
        if (
          !c ||
          c.provider === "sfs" ||
          c.metrics?.status === "outage" ||
          c.displayName.startsWith("/") ||
          c.displayName.length > 100
        )
          return [];
        const label = c.displayName + " " + c.displayDescription;
        if (
          forbidden.test(label) ||
          !(readonly
            ? publicScope(c.displayName, c.displayDescription)
            : transformation(label))
        )
          return [];
        const category = c.categories.find(
          (v) =>
            v.toLowerCase() !== c.provider.toLowerCase() &&
            /^[a-z0-9 -]{2,40}$/i.test(v),
        );
        if (!category) return [];
        return [
          {
            name: c.displayName,
            provider: c.provider,
            category: category
              .replaceAll("-", " ")
              .replace(/\b(\d)d\b/gi, "$1D")
              .replace(/^./, (v) => v.toUpperCase()),
            healthy: ["healthy", "stable"].includes(c.metrics?.status ?? ""),
          },
        ];
      });
    }),
  );
  const items = pages
    .flatMap((p) => (p.status === "fulfilled" ? p.value : []))
    .sort((a, b) => Number(b.healthy) - Number(a.healthy));
  const groups = new Map<
    string,
    { name: string; provider: string; category: string }[]
  >();
  const names = new Set<string>();
  for (const { name, provider, category } of items) {
    if (names.has(name.toLowerCase())) continue;
    names.add(name.toLowerCase());
    const group = groups.get(category) ?? [];
    group.push({ name, provider, category });
    groups.set(category, group);
  }
  const rows = [...groups.values()]
    .sort((a, b) => Math.min(b.length, 3) - Math.min(a.length, 3))
    .slice(0, 10);
  // Round robin so a large provider cannot fill the first row.
  return [0, 1, 2, 3].flatMap((i) =>
    rows.flatMap((row) => (row[i] ? [row[i]] : [])),
  );
}
// Broader utilities must have read-only catalog evidence. A client cannot
// turn an arbitrary POST into an eligible endpoint with a made-up title.
async function verifyScope(d: Spec, q: string, send: Transport) {
  if (transformation(description(d))) return;
  if (
    !publicScope(d.summary, d.description) ||
    !(await publicMatches(q, send)).has(identity(d))
  )
    throw new Problem("This operation needs a different type of access.");
}
const words = (s: string) =>
  new Set(
    s
      .toLowerCase()
      .match(/[\p{L}\p{N}]{3,}/gu)
      ?.map((w) => w.replace(/(?:ing|ed|s)$/, ""))
      .filter(
        (w) =>
          !/^(?:the|for|from|with|and|please|want|into|can|this|that|your|using|make|generate|create|convert|turn|find|get|file|tool|app|need|use)$/.test(
            w,
          ),
      ),
  );
// Monid scores semantic similarity. Break ties with evidence from the actual
// operation, and avoid opening an unrelated tool solely on a shared verb.
export function relevance(q: string, title: string, summary: string) {
  const a = words(q),
    b = words(title),
    c = words(summary);
  return [...a].reduce((n, w) => n + (b.has(w) ? 2 : c.has(w) ? 1 : 0), 0);
}
export async function findStudios(
  query: string,
  budget: number,
  send: Transport,
  auto = false,
): Promise<Guide> {
  checkData(query);
  const publicListing = publicMatches(query, send).catch(
    () => new Set<string>(),
  );
  const data = listingSchema.parse(
    await send("discover/endpoints", { q: query, limit: 12 }),
  );
  const seen = new Set<string>();
  const picks = data.items
    .flatMap((raw, index) => {
      const c = card
        .extend({ categories: z.array(z.string()).default([]) })
        .safeParse(raw).data;
      if (
        !c ||
        c.provider === "sfs" ||
        c.metrics?.status === "outage" ||
        seen.has(identity(c))
      )
        return [];
      const name = [c.displayName, c.displayDescription, ...c.categories]
        .join(" ")
        .replace(/[_/-]/g, " ");
      const rate = rates.safeParse(c.price).data;
      if (
        !rate ||
        forbidden.test(name) ||
        (budget === 0 && (rate.type !== "PER_CALL" || rate.amount.value))
      )
        return [];
      const transforms = transformation(name);
      const overlap = relevance(query, c.displayName, c.displayDescription);
      const rank = (c.score ?? 1 - index * 0.05) + Math.min(4, overlap) * 0.07;
      seen.add(identity(c));
      return [{ c, transforms, index, overlap, rank }];
    })
    .sort((a, b) => b.rank - a.rank);
  // Transformations already eligible for inspection needn't wait for
  // the independent read-only list. Preserve its scope check for every lookup.
  const early = new Map<string, Promise<unknown>>();
  const inspect = (c: { provider: string; endpoint: string }) =>
    send("inspect", { provider: c.provider, endpoint: c.endpoint });
  for (const { c, transforms } of picks.slice(0, 7)) {
    if (transforms)
      early.set(
        identity(c),
        inspect(c).catch(() => null),
      );
  }
  const reads = await publicListing;
  const results = await Promise.all(
    picks
      .filter(({ c, transforms }) => transforms || reads.has(identity(c)))
      .slice(0, 7)
      .map(async ({ c, overlap, index, rank }) => {
        const readonly = reads.has(identity(c));
        try {
          const d = readSpec(await (early.get(identity(c)) ?? inspect(c)), c);
          const transform = transformation(description(d));
          if (
            !transform &&
            (!readonly || !publicScope(d.summary, d.description))
          )
            return;
          if (
            budget === 0 &&
            (d.price.type !== "PER_CALL" || d.price.amount.value)
          )
            return;
          const app = studio(d);
          const rich = app.fields.some((f) => f.file || f.item || f.entries);
          // Simple lookups stay in the data planner, including multi-step requests.
          if (
            !transform &&
            !rich &&
            d.price.type === "PER_CALL" &&
            !operation.test(d.summary + " " + d.description) &&
            !/\b(?:encode|decode|calculate|parse|format|validate|classify|analy[sz]e|compute)\b/i.test(
              d.summary + " " + d.description,
            )
          )
            return;
          const match = overlap + relevance(query, d.summary, d.description);
          return {
            option: {
              key: fingerprint(d),
              query,
              provider: c.provider,
              medianMs: c.metrics?.runTimeMs?.p50,
              name: c.displayName,
              summary: (d.description || d.summary).slice(0, 180),
              price: d.price.amount.value,
              parameters: [],
              studio: app,
            },
            match,
            index,
            rank: rank + Math.min(match, 5) * 0.04 - index * 0.035,
          };
        } catch {
          return;
        }
      }),
  );
  const valid = results
    .filter((v) => v !== undefined)
    .sort((a, b) => b.rank - a.rank);
  if (
    auto &&
    (!valid.length ||
      !valid[0].match ||
      (valid[0].index > 0 && valid[0].rank < (picks[0]?.rank ?? 0) - 0.08))
  )
    return { options: [] };
  return {
    options: valid
      .filter((v) => !auto || (v.match && v.rank >= valid[0].rank - 0.3))
      .slice(0, auto ? 3 : 7)
      .map((v) => v.option),
  };
}
export function providerInput(input: ToolInput, app?: Studio): ToolInput {
  if (!app?.fields.some((f) => f.measurement)) return input;
  const clean = structuredClone(input);
  for (const f of app.fields)
    if (f.measurement) delete clean[f.section]?.[f.key];
  return clean;
}
function validateStudio(d: Spec, app: Studio, input: ToolInput) {
  checkData(input);
  for (const section of sections) {
    for (const key of Object.keys(input[section] ?? {})) {
      const f = app.fields.find((f) => f.key === key && f.section === section);
      if (!f) throw new Problem("Unexpected field " + key);
      if (f.measurement && typeof input[section]![key] !== "number")
        throw new Problem("Enter a measured duration.");
      if (f.file) {
        const value = input[section]![key];
        for (const v of Array.isArray(value) ? value : [value])
          if (typeof v !== "string" || !v.startsWith("https://"))
            throw new Problem("Only HTTPS files are supported.");
      }
    }
  }
  validateInput(d, providerInput(input, app));
}
export async function studioTicket(
  goal: string,
  selection: Selection,
  budget: number,
  send: Transport,
): Promise<Ticket> {
  checkData(goal);
  checkData(selection.query);
  const t = selection.studio!;
  const [raw, listings] = await Promise.all([
    send("inspect", { provider: t.provider, endpoint: t.endpoint }),
    send("discover/endpoints", { q: selection.query, limit: 12 }),
  ]);
  const d = readSpec(raw, t);
  await verifyScope(d, selection.query, send);
  if (fingerprint(d) !== selection.key)
    throw new Problem("Tool details changed. Search again before running.");
  const app = arrange(studio(d), t.presentation);
  if (app.remaining) checkData(app.remaining);
  const { input } = selection;
  validateStudio(d, app, input);
  const amount = quoteRate(d, input);
  if (amount.price > budget)
    throw new Problem("This tool requires a paid run.");
  // Use the authenticated catalog for the display name, never a client label.
  const listing = z.object({ items: z.array(z.unknown()) }).parse(listings);
  const c = listing.items
    .map((v) => card.safeParse(v).data)
    .find(
      (v) =>
        v?.provider === d.provider &&
        v.endpoint === d.endpoint &&
        v.metrics?.status !== "outage",
    );
  if (!c || forbidden.test(c.displayName + " " + c.displayDescription))
    throw new Problem("The listing changed. Search again.");
  return {
    id: randomUUID(),
    step: 1,
    operation: goal,
    remaining: app.remaining,
    goal,
    title: c.displayName,
    minutes: null,
    discovery: selection.query,
    attempts: [selection.query],
    considered: listing.items.length,
    inspected: 1,
    rejected: [],
    provider: d.provider,
    endpoint: d.endpoint,
    source: c.displayName,
    input,
    ...amount,
    studio: app,
    icon: app.icon ?? offlineIcon(c.displayName),
    schema: fingerprint(d),
    reason: d.description.slice(0, 220),
    expires: Date.now() + 300000,
  };
}
export async function refreshStudio(
  ticket: Ticket,
  send: Transport,
  repricing = false,
) {
  const { provider, endpoint } = ticket;
  const d = readSpec(await send("inspect", { provider, endpoint }), ticket);
  await verifyScope(d, ticket.discovery, send);
  if (
    ticket.studio?.readOnly !== undefined &&
    ticket.studio.readOnly === transformation(description(d))
  )
    throw new Problem("The type of access changed. Build a new app.");
  if (fingerprint(d) !== ticket.schema)
    throw new Problem("The tool or pricing changed. Build a new app.");
  validateStudio(d, studio(d), ticket.input);
  const amount = quoteRate(d, ticket.input);
  if (!repricing && amount.price !== ticket.price)
    throw new Problem("Refresh the price before continuing.");
  return { usageEstimate: undefined, ...amount, offer: undefined };
}
