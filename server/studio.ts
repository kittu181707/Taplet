import { createHash, randomUUID } from "node:crypto";
import { z } from "zod";
import type { Guide, Selection, ToolInput } from "@/lib/workspace";
import { dollars } from "@/lib/workspace";
import {
  surface,
  durationScale,
  type Studio,
  type Control,
} from "@/lib/studio";
import {
  card,
  checkData,
  detail,
  sections,
  unsafeKey,
  validateInput,
  price,
} from "./schema";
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
const field = z.object({
  type: z.enum(["string", "boolean", "integer", "number", "object", "array"]),
  format: z.string().optional(),
  description: z.string().default(""),
  minimum: z.number().optional(),
  maximum: z.number().optional(),
  enum: z.array(z.union([z.string(), z.number()])).optional(),
  default: z.unknown().optional(),
  items: z
    .object({ type: z.string().optional(), format: z.string().optional() })
    .optional(),
});
const forbidden =
  /\b(?:account|private|callback|webhook|booking|payment|purchase|order placement|send (?:an? )?(?:email|message|sms)|publish|post to|delete|modify|inbox|password|credential|clone|impersonat\w*|face swap|shell|command|script execution|execute code|exploit|vulnerability|scrap\w*|malware|weapon|adult|nsfw|undress)\b/i;
const creative =
  /\b(?:audio|video|music|image|images|speech|sound|transcription|transcribe|voice|translation|translate|ocr|pdf|document|animation|subtitle|summarization|embeddings?|rendering|upscale|denoise|text generation|file conversion|compression)\b/i;
const operation =
  /\b(?:generat\w*|convert\w*|creat\w*|isolat\w*|remov\w*|transcrib\w*|translat\w*|extract\w*|enhanc\w*|edit\w*|synthesi\w*|upscal\w*|denois\w*|reduc\w*|resiz\w*|transform\w*|clean\w*|render\w*|compress\w*|restor\w*|summari\w*|to|ocr)\b/i;
function compatible(s: string) {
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
function controls(d: Spec) {
  const fields: Control[] = [];
  for (const section of sections) {
    const spec = d.input[section];
    if (!spec) continue;
    const required = Array.isArray(spec.required) ? spec.required : [];
    for (const [key, value] of Object.entries(spec.properties ?? {})) {
      const f = field.safeParse(value).data;
      if (
        !f ||
        unsafeKey.test(key) ||
        /webhook|callback|redirect|token$|user_id|workspace_id/i.test(key) ||
        key.length > 90
      )
        continue;
      const kind = f.type;
      const many = kind === "array" && f.items?.type === "string";
      const desc = key.replace(/_/g, " ") + " " + f.description;
      const url =
        (kind === "string" || many) &&
        (f.format === "uri" ||
          f.items?.format === "uri" ||
          /url|https?:/i.test(desc));
      const file = url
        ? /audio|speech|sound|recording/i.test(desc)
          ? "audio"
          : /image|png|jpeg|photo/i.test(desc)
            ? "image"
            : /video|movie|mp4/i.test(desc)
              ? "video"
              : /pdf|document/i.test(desc)
                ? "document"
                : /file/i.test(desc)
                  ? "file"
                  : undefined
        : undefined;
      const initial =
        f.default == null
          ? undefined
          : typeof f.default === "string"
            ? f.default
            : JSON.stringify(f.default);
      fields.push({
        section,
        key,
        kind,
        optional: !required.includes(key),
        file,
        many: many || undefined,
        initial,
        choices: f.enum?.map(String),
        min: f.minimum,
        max: f.maximum,
        format: f.format,
        help: f.description.slice(0, 170),
      });
    }
    if (
      required.some(
        (k) => !fields.some((f) => f.section === section && f.key === k),
      )
    )
      throw new Problem("This tool needs a restricted input.");
  }
  if (!fields.length || Buffer.byteLength(JSON.stringify(fields)) > 10500)
    throw new Problem("This tool has an unsupported control schema.");
  return fields.sort((a, b) => Number(a.optional) - Number(b.optional));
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
      const actual =
        input[section]?.[key] ??
        selector.default ??
        props?.[key]?.default ??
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
  if (name === "character") {
    const words = pairs.filter(
      ([k, v]) =>
        /^(text|prompt|content|input|script)$/i.test(k) &&
        typeof v === "string",
    );
    if (words.length === 1) return Array.from(String(words[0][1])).length;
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
  return {
    price: cost,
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
      fields.some((f) => f.file === "audio" || f.file === "video")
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
  const varied = new Set(prices.map(rateLabel)).size > 1;
  return {
    provider: d.provider,
    endpoint: d.endpoint,
    fields,
    key: fingerprint(d),
    program: surface(fields),
    metered: p.type !== "PER_CALL",
    rate:
      (varied ? "From " : "") +
      rateLabel(
        prices.slice().sort((a, b) => a.amount.value - b.amount.value)[0],
      ),
  };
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
    !compatible(
      [d.endpoint, d.description || d.summary, d.categories.join(" ")].join(
        " ",
      ),
    )
  )
    throw new Problem(
      "This tool is unavailable or needs a different type of access.",
    );
  return d;
}
export async function findStudios(
  query: string,
  budget: number,
  send: Transport,
  auto = false,
): Promise<Guide> {
  checkData(query);
  const data = z
    .object({ items: z.array(z.unknown()) })
    .parse(await send("discover/endpoints", { q: query, limit: 12 }));
  const picks = data.items.flatMap((raw, i) => {
    const c = card
      .extend({ categories: z.array(z.string()).default([]) })
      .safeParse(raw).data;
    if (
      !c ||
      c.metrics?.status === "outage" ||
      !rates.safeParse(c.price).success ||
      !compatible(
        [c.displayName, c.displayDescription, ...c.categories].join(" "),
      ) ||
      (auto && i > 0)
    )
      return [];
    return [c];
  });
  const results = await Promise.all(
    picks.slice(0, 4).map(async (c) => {
      try {
        const d = readSpec(
          await send("inspect", { provider: c.provider, endpoint: c.endpoint }),
          c,
        );
        if (
          budget === 0 &&
          (d.price.type !== "PER_CALL" || d.price.amount.value)
        )
          return;
        return {
          key: fingerprint(d),
          name: c.displayName,
          summary: d.description.slice(0, 180),
          price: d.price.amount.value,
          parameters: [],
          studio: studio(d),
        };
      } catch {
        return;
      }
    }),
  );
  return { options: results.filter((v) => v !== undefined) };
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
  const d = readSpec(
    await send("inspect", { provider: t.provider, endpoint: t.endpoint }),
    t,
  );
  if (fingerprint(d) !== selection.key)
    throw new Problem("Tool details changed. Search again before running.");
  const app = studio(d);
  const { input } = selection;
  validateStudio(d, app, input);
  const amount = quoteRate(d, input);
  if (amount.price > budget)
    throw new Problem("This tool requires a paid run.");
  // Use the authenticated catalog for the display name, never a client label.
  const listing = z
    .object({ items: z.array(z.unknown()) })
    .parse(await send("discover/endpoints", { q: selection.query, limit: 12 }));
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
    icon: offlineIcon(c.displayName),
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
  if (fingerprint(d) !== ticket.schema)
    throw new Problem("The tool or pricing changed. Build a new app.");
  validateStudio(d, studio(d), ticket.input);
  const amount = quoteRate(d, ticket.input);
  if (!repricing && amount.price !== ticket.price)
    throw new Problem("Refresh the price before continuing.");
  return { ...amount, offer: undefined };
}
