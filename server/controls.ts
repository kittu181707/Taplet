import { z } from "zod";
import { encodeControl, type Control } from "@/lib/studio";
import { sections, unsafeKey, type Detail } from "./schema";
import { Problem } from "./contracts";

const primitive = z.union([z.string(), z.number(), z.boolean()]);
const kind = z.enum([
  "string",
  "boolean",
  "integer",
  "number",
  "object",
  "array",
]);
const field = z.object({
  type: kind,
  format: z.string().optional(),
  description: z.string().default(""),
  minimum: z.number().optional(),
  exclusiveMinimum: z.number().optional(),
  exclusiveMaximum: z.number().optional(),
  pattern: z.string().optional(),
  prefixItems: z.array(z.unknown()).optional(),
  additionalProperties: z.unknown().optional(),
  maximum: z.number().optional(),
  multipleOf: z.number().positive().optional(),
  maxLength: z.number().optional(),
  minLength: z.number().optional(),
  maxItems: z.number().optional(),
  minItems: z.number().optional(),
  uniqueItems: z.boolean().optional(),
  enum: z.array(primitive).optional(),
  default: z.unknown().optional(),
  const: primitive.optional(),
  items: z.unknown().optional(),
  properties: z.record(z.string(), z.unknown()).optional(),
  required: z.array(z.string()).default([]),
  allowedMimeTypes: z.array(z.string()).optional(),
  maxFileSizeBytes: z.number().optional(),
  maxSizeBytes: z.number().optional(),
  maxDurationSeconds: z.number().optional(),
});
const plain = z.record(z.string(), z.unknown());
function normalized(
  raw: unknown,
  level = 0,
): z.infer<typeof field> | undefined {
  if (level > 5) return;
  const base = plain.safeParse(raw).data;
  if (!base) return;
  const alternatives = base.anyOf ?? base.oneOf;
  if (Array.isArray(alternatives)) {
    const choices = alternatives.filter((v) => v?.type !== "null");
    if (choices.length === 1) {
      delete base.anyOf;
      delete base.oneOf;
      return normalized({ ...base, ...choices[0] }, level + 1);
    } else if (
      choices.length &&
      choices.every((v) => primitive.safeParse(v?.const).success)
    )
      base.enum = choices.map((v) => v.const);
    else if (!base.type) {
      // Prefer the verifiable text representation. Never send a file token or
      // infer an arbitrary object shape when the schema also permits text.
      const strings = choices.filter(
        (v) => v?.type === "string" && v.const === undefined,
      );
      const branch =
        strings.find((v) => v.format === "uri") ??
        (strings.length === 1 ? strings[0] : undefined);
      if (branch) Object.assign(base, branch);
    }
  }
  if (Array.isArray(base.type)) {
    const types = base.type.filter((x) => x !== "null");
    if (types.length === 1) base.type = types[0];
    else if (
      types.includes("string") &&
      types.every((t) => ["string", "boolean", "integer", "number"].includes(t))
    )
      base.type = "string";
  }
  if (base.const !== undefined) base.enum = [base.const];
  if (!base.type && Array.isArray(base.enum) && base.enum.length)
    base.type = typeof base.enum[0];
  if (!base.type && base.properties) base.type = "object";
  return field.safeParse(base).data;
}
function mimeFamily(mime: string): NonNullable<Control["file"]> {
  const type = mime.trim().toLowerCase();
  if (type.startsWith("audio/")) return "audio";
  if (type.startsWith("image/")) return "image";
  if (type.startsWith("video/")) return "video";
  if (
    type.startsWith("text/") ||
    /^application\/(?:pdf|msword|rtf|vnd\.(?:ms-|openxmlformats-|oasis\.opendocument\.))/.test(
      type,
    )
  )
    return "document";
  return "file";
}
function control(
  section: Control["section"],
  key: string,
  raw: unknown,
  optional: boolean,
  depth = 0,
): Control | undefined {
  if (
    depth > 4 ||
    !key ||
    unsafeKey.test(key) ||
    /webhook|callback|redirect|token$|user_id|workspace_id/i.test(key) ||
    key.length > 90
  )
    return;
  const f = normalized(raw);
  if (!f) return;
  const item = f.type === "array" ? normalized(f.items) : undefined;
  const accept = f.allowedMimeTypes ?? item?.allowedMimeTypes;
  const families = [...new Set(accept?.map(mimeFamily))];
  const description = [
    key.replace(/[_-]/g, " "),
    f.description,
    item?.description,
    ...(accept ?? []),
  ].join(" ");
  const uri =
    (f.type === "string" || item?.type === "string") &&
    (f.format === "uri" ||
      item?.format === "uri" ||
      /\b(?:urls?|https?:)/i.test(description));
  const file =
    uri && depth === 0
      ? families.length > 1
        ? "file"
        : (families[0] ??
          (/audio|speech|sound|recording/i.test(description)
            ? "audio"
            : /image|png|jpeg|photo/i.test(description)
              ? "image"
              : /video|movie|mp4/i.test(description)
                ? "video"
                : /pdf|document/i.test(description)
                  ? "document"
                  : /file/i.test(description)
                    ? "file"
                    : undefined))
      : undefined;
  const c: Control = {
    section,
    key,
    kind: f.type,
    optional,
    file,
    choices: f.enum?.map(String),
    min: f.minimum,
    above: f.exclusiveMinimum,
    below: f.exclusiveMaximum,
    max: f.maximum,
    step: f.multipleOf,
    format:
      f.format ??
      (uri
        ? "uri"
        : f.type === "string" &&
            (f.pattern === "^\\d{4}-\\d{2}-\\d{2}$" ||
              f.pattern === "^[0-9]{4}-[0-9]{2}-[0-9]{2}$")
          ? "date"
          : undefined),
    help: f.description.slice(0, 150) || undefined,
    minLength: f.minLength,
    maxLength: f.maxLength,
    minItems: f.minItems,
    maxItems: f.maxItems,
  };
  if (file) {
    c.many = !!item || undefined;
    c.accept = accept;
    c.maxBytes = f.maxFileSizeBytes ?? f.maxSizeBytes ?? item?.maxSizeBytes;
    c.maxDuration = f.maxDurationSeconds ?? item?.maxDurationSeconds;
  } else if (
    f.type === "array" &&
    f.prefixItems?.length === 2 &&
    !item &&
    (f.maxItems ?? 2) >= 2 &&
    (f.minItems ?? 0) <= 2
  ) {
    const parts = f.prefixItems.map((x) => normalized(x));
    if (
      parts.every(
        (p) => p && (p.type === "number" || p.type === "integer") && !p.enum,
      )
    ) {
      const range = /\[\s*min(?:imum)?\s*,\s*max(?:imum)?\s*\]/i.test(
        f.description,
      );
      c.pair = parts.map((p, i) => ({
        kind: p!.type as "number" | "integer",
        min: p!.minimum,
        max: p!.maximum,
        above: p!.exclusiveMinimum,
        below: p!.exclusiveMaximum,
        step: p!.multipleOf,
      }));
      c.ordered = range || undefined;
    }
  } else if (f.type === "array" && item) {
    if (f.uniqueItems) c.uniqueItems = true;
    c.item = control(section, "item", f.items, false, depth + 1);
    if (!c.item) return;
  } else if (f.type === "object" && f.properties) {
    c.entries = Object.entries(f.properties).flatMap(
      ([k, v]) =>
        control(section, k, v, !f.required.includes(k), depth + 1) ?? [],
    );
    if (
      f.required.some((k) => !c.entries!.some((e) => e.key === k)) ||
      !c.entries.length
    )
      return;
  }
  if (f.type === "object" && !f.properties && depth < 4) {
    const map = plain.safeParse(f.additionalProperties).data;
    if (map) {
      const choices = map.oneOf;
      if (Array.isArray(choices) && choices.length > 1 && choices.length <= 6) {
        const variants = choices.map((choice) =>
          control(section, "entry", choice, false, depth + 1),
        );
        const tag = variants[0]?.entries?.find(
          (field) =>
            !field.optional &&
            variants.every((v) =>
              v?.entries?.some(
                (child) =>
                  child.key === field.key &&
                  !child.optional &&
                  child.choices?.length === 1 &&
                  child.kind === "string" &&
                  child.initial === child.choices[0],
              ),
            ),
        );
        if (tag) {
          const types = variants.map(
            (v) => v!.entries!.find((child) => child.key === tag.key)!.initial!,
          );
          if (new Set(types).size === types.length)
            c.dictionary = { tag: tag.key, variants: variants as Control[] };
        }
      } else {
        const child = control(section, "entry", map, false, depth + 1);
        if (child && child.kind === "string")
          c.dictionary = { variants: [child] };
      }
    }
  }
  c.initial = encodeControl(c, f.const ?? f.default) || undefined;
  return c;
}
export function controls(d: Pick<Detail, "input">) {
  const fields: Control[] = [];
  for (const section of sections) {
    const spec = d.input[section];
    if (!spec) continue;
    const required = Array.isArray(spec.required) ? spec.required : [];
    for (const [key, value] of Object.entries(spec.properties ?? {})) {
      const c = control(section, key, value, !required.includes(key));
      if (c) fields.push(c);
    }
    if (
      required.some(
        (k) => !fields.some((f) => f.section === section && f.key === k),
      )
    )
      throw new Problem("This tool needs a restricted or unsupported input.");
  }
  if (!fields.length || Buffer.byteLength(JSON.stringify(fields)) > 10500)
    throw new Problem("This tool has an unsupported control schema.");
  return fields.sort((a, b) => Number(a.optional) - Number(b.optional));
}
