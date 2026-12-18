import { createHash } from "node:crypto";
import { iconSchema } from "@/lib/dock-icon";
import { z } from "zod";
import Ajv2020 from "ajv/dist/2020";
import Ajv from "ajv";
import addFormats from "ajv-formats";
import type { ToolInput, ParamHint } from "@/lib/workspace";
import { micros } from "./money";
import { Problem } from "./contracts";

const id = z.string().trim().min(1).max(200);
export const target = z.object({ provider: id, endpoint: id });
export const price = z.object({
  type: z.literal("PER_CALL"),
  amount: z.object({
    currency: z.literal("USD"),
    value: z
      .number()
      .nonnegative()
      .finite()
      .refine((n) => micros(n) !== null),
    unit: z.literal("DOLLAR").optional(),
  }),
});
export const card = target.extend({
  metrics: z
    .object({
      status: z.string().optional(),
      runTimeMs: z.object({ p50: z.number().optional() }).nullish(),
    })
    .nullish()
    .catch(undefined),
  displayName: id,
  displayDescription: z.string().default(""),
  price: z.unknown(),
  score: z.number().optional(),
});
const record = z.record(z.string(), z.unknown());
export const sections = ["pathParams", "queryParams", "body"] as const;
const inputSchema = z
  .object({
    pathParams: record.optional(),
    queryParams: record.optional(),
    body: record.optional(),
    bodyType: z.literal("json").optional(),
  })
  .strict();
export const detail = target.extend({
  input: inputSchema,
  price,
  summary: z.string().default(""),
  description: z.string().default(""),
  offer: z
    .object({ label: z.string(), limits: z.string().max(1200) })
    .nullish()
    .catch(undefined),
  tags: z.array(z.string()).optional().catch(undefined),
});
export type Detail = z.infer<typeof detail>;
export const values = z
  .object({
    pathParams: record.optional(),
    queryParams: record.optional(),
    body: record.optional(),
  })
  .strict();
// A clarification ends discovery. It never needs invented tool names,
// search queries or inputs just to pass the execution schema.
const question = z.string().trim().min(1).max(500);
export const intent = z.union([
  z.object({ clarification: question }),
  z.object({
    icon: iconSchema.optional().catch(undefined),
    operation: z.string().trim().min(3).max(500).nullish(),
    remaining: z.string().trim().min(3).max(500).nullish(),
    title: z.string().min(1).max(90),
    discovery: z.string().min(2).max(120),
    alternative: z.string().min(2).max(120),
    minutes: z.number().int().min(1).max(720).nullable(),
    clarification: z.literal("").nullish(),
  }),
]);
export const choice = z.union([
  z.object({ missing: question }),
  z.object({ index: z.literal(-1) }),
  z.object({
    index: z.number().int(),
    reason: z.string().min(1).max(400),
    followup: z.enum(["local", "lookup"]).nullish(),
    input: values.nullish(),
    missing: z.literal("").nullish(),
  }),
]);

export function fingerprint(d: Detail) {
  return createHash("sha256").update(JSON.stringify(d.input)).digest("hex");
}

// Read-only discovery also returns tools that read a workspace's own data.
// Exclude private scopes, identifiers, credentials and execution capabilities.
export function publicScope(label: string, description = "") {
  const restricted =
    /\b(?:inbox(?:es)?|messages?|people|person|private|password|secret[s]?|credentials?|recordings?|sessions?|uploads?|bookings?|ssh|shell|execute|command)\b|run code|payment card|your (?:own |existing )?(?:files|account|machines|workspace|calls|watches|numbers|assets|history|documents|orders|data|hosted|trips)/i;
  return (
    !restricted.test(label + " " + description) &&
    !/\b(?:your|owned|profiles?|contacts?|emails?|phone|accounts?|guest|user|individual)\b/i.test(
      label,
    )
  );
}
export const unsafeKey =
  /^(__proto__|prototype|constructor)$|password|authorization|api[_-]?key|credential|access[_-]?token|cookie|secret|webhook/i;
export function checkData(value: unknown, depth = 0): void {
  if (depth > 8) throw new Problem("The proposed input is too deeply nested.");
  if (typeof value === "string") {
    if (value.length > 32000)
      throw new Problem("Use at most 32,000 characters per input.");
    if (
      /(?:Bearer\s+\S{8}|\b\w+_live_\w{9}|\bsk-\w{10}|[\w.+-]+@[\w.-]+\.\w+|\b(?:file|ftp|data|javascript):|http:\/\/)/i.test(
        value,
      )
    )
      throw new Problem(
        "Use only public information and HTTPS links. Remove credentials or personal details.",
      );
    for (const match of value.matchAll(/https:\/\/[^\s]+/gi)) {
      const u = URL.parse(match[0]);
      if (
        !u ||
        u.username ||
        u.password ||
        u.port ||
        !u.hostname.includes(".") ||
        /(?:\.local|\.internal|\.localhost|\.\d+|\.)$/i.test(u.hostname) ||
        [...u.searchParams.keys()].some(
          (k) => unsafeKey.test(k) || /token|signature/i.test(k),
        )
      )
        throw new Problem(
          "Only public HTTPS links without credentials are supported.",
        );
    }
  }
  if (value && typeof value === "object") {
    for (const [key, item] of Object.entries(value)) {
      if (unsafeKey.test(key))
        throw new Problem("This tool requires a restricted input.");
      checkData(item, depth + 1);
    }
  }
}

export function validateInput(d: Pick<Detail, "input">, input: ToolInput) {
  checkData(input);
  if (Buffer.byteLength(JSON.stringify(input)) > 64000)
    throw new Problem("Please shorten the proposed inputs.");
  for (const section of sections) {
    const definition = d.input[section];
    const data = input[section] ?? {};
    if (!definition) {
      if (input[section] !== undefined)
        throw new Problem(
          "Unexpected input section " + section + ". Refine the request.",
        );
      continue;
    }
    const properties = definition.properties;
    if (
      definition.type !== "object" ||
      !properties ||
      typeof properties !== "object" ||
      Array.isArray(properties)
    )
      throw new Problem("This tool has no verifiable input specification.");
    for (const key of Object.keys(data)) {
      if (!Object.hasOwn(properties, key))
        throw new Problem(
          "Unexpected field " + section + "." + key + ". Refine the request.",
        );
      if (
        section === "pathParams" &&
        (!["number", "string"].includes(typeof data[key]) ||
          /[\\/?#%]|\.\./.test(String(data[key])))
      )
        throw new Problem(
          "Provide a simple public identifier for " + key + ".",
        );
    }
    // No remote schema loading, format coercion, defaults, or unknown properties.
    try {
      const schema = JSON.stringify(definition);
      if (
        schema.length > 32000 ||
        /"\$(?:ref|dynamicRef|async)"\s*:/.test(schema)
      )
        throw Error();
      const Validator = String(definition.$schema).includes("draft-07")
        ? Ajv
        : Ajv2020;
      const ajv = addFormats(
        new Validator({
          strictSchema: true,
          strictTypes: false,
          ownProperties: true,
          validateFormats: true,
        }),
      );
      // Provider file annotations describe media constraints, not JSON types.
      // They are also checked when the uploaded metadata is available.
      ajv.addFormat("color", /^#[0-9a-f]{6}$/i);
      ajv.addFormat("hex-color", /^#[0-9a-f]{6}$/i);
      ajv.addVocabulary([
        "maxDurationSeconds",
        "maxSizeBytes",
        "allowedMimeTypes",
        "maxFileSizeBytes",
      ]);
      const valid = ajv.compile(definition);
      if (!valid(data)) {
        const error = valid.errors?.[0];
        const key = error?.params?.missingProperty;
        if (key)
          throw new Problem(
            "Add the required field “" + key + "” to your task and try again.",
          );
        throw new Problem(
          "Check " +
            section +
            (error?.instancePath || "") +
            " in your task. It " +
            (error?.message || "does not match the required format") +
            ".",
        );
      }
    } catch (error) {
      if (error instanceof Problem) throw error;
      throw new Problem("This tool uses an unsupported input schema.");
    }
  }
}

// Compact, inert control hints for editing saved inputs. Only the freshly
// inspected server-side schema can authorize the submitted values.
export function parameters(input: Detail["input"]) {
  const hints: ParamHint[] = [];
  for (const section of sections) {
    const schema = input[section];
    if (!schema) continue;
    for (const [key, v] of Object.entries(schema.properties ?? {})) {
      if (unsafeKey.test(key) || key.length > 80) continue;
      const field = z
        .object({
          type: z.enum(["string", "boolean", "integer", "number"]),
          description: z.string().optional(),
          minLength: z.number().optional(),
          maxLength: z.number().optional(),
          format: z.string().optional(),
          minimum: z.number().optional(),
          maximum: z.number().optional(),
          enum: z
            .array(z.string().max(100))
            .max(20)
            .optional()
            .catch(undefined),
        })
        .safeParse(v).data;
      if (!field) continue;
      const hint: ParamHint = {
        section,
        key,
        kind: field.type,
        help: field.description?.slice(0, 100),
        minLength: field.minLength,
        maxLength: field.maxLength,
        ...(field.format ? { format: field.format } : {}),
        optional:
          !Array.isArray(schema.required) || !schema.required.includes(key),
        min: field.minimum,
        max: field.maximum,
        choices: field.enum,
      };
      if (Buffer.byteLength(JSON.stringify([...hints, hint])) > 2200) {
        for (const h of [...hints, hint]) delete h.help;
        if (Buffer.byteLength(JSON.stringify([...hints, hint])) > 2200)
          continue;
      }
      hints.push(hint);
    }
  }
  return hints;
}
// Preserve the complete schema for validation. Send only compact hints to the model.
export function describe(input: Detail["input"]) {
  return Object.fromEntries(
    sections.flatMap((key) => {
      const schema = input[key];
      if (!schema) return [];
      const props = Object.entries(schema.properties ?? {}).map(([name, x]) => {
        const { description, examples, ...rest } = (x ?? {}) as Record<
          string,
          unknown
        >;
        return [
          name,
          { ...rest, description: String(description ?? "").slice(0, 145) },
        ];
      });
      return [
        [
          key,
          {
            required: schema.required ?? [],
            properties: Object.fromEntries(props),
          },
        ],
      ];
    }),
  );
}
