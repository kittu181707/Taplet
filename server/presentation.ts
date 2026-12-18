import { z } from "zod";
import { iconSchema } from "@/lib/dock-icon";
import {
  controlName,
  layouts,
  surface,
  measurementScale,
  type Control,
  type Studio,
} from "@/lib/studio";
import type { Guide } from "@/lib/workspace";
import { regionField, requestOptions } from "@/lib/input-options";
import { designPrompt } from "./icon-design";

const positions = z.array(z.number().int().nonnegative()).max(4).catch([]);
export const presentation = z.object({
  program: z.string().max(3200).optional().catch(undefined),
  featured: positions,
  expanded: positions,
  icon: iconSchema.optional().catch(undefined),
  layout: z.enum(layouts).optional().catch(undefined),
  lead: positions.optional(),
  remaining: z.string().trim().min(3).max(120).optional().catch(undefined),
});
// The model points to evidence and (optionally) a schema choice. Only
// verified source text or an existing option can become a tappable value.
export const reusePlan = z
  .array(
    z
      .object({
        field: z.number().int().nonnegative(),
        text: z.string().trim().min(1).max(240),
        choice: z.number().int().nonnegative().optional().nullable(),
      })
      .nullable()
      .catch(null),
  )
  .max(6)
  .transform((items) => items.filter((item) => item !== null))
  .optional()
  .catch([]);
// Region names are resolved against the platform locale database, never
// guessed from the first letters of the request.
let regions: Map<string, string> | undefined;
function regionCode(text: string, request: string) {
  if (!regions) {
    const display = new Intl.DisplayNames(["en"], {
      type: "region",
      fallback: "none",
    });
    regions = new Map();
    for (let i = 0; i < 676; i++) {
      const code = String.fromCharCode(65 + Math.floor(i / 26), 65 + (i % 26));
      const label = display.of(code);
      if (label && label !== code && code !== "ZZ") {
        regions.set(label.toLowerCase(), code);
        regions.set(code.toLowerCase(), code);
      }
    }
  }
  const code = regions.get(text.trim().toLowerCase());
  if (!code) return;
  const words = " " + request.toLowerCase().replace(/[^\p{L}]+/gu, " ") + " ";
  for (const [label, id] of regions) {
    if (
      id === code &&
      (label.length > 2
        ? words.includes(" " + label.replace(/[^\p{L}]+/gu, " ") + " ")
        : request.split(/[^A-Za-z]+/).includes(code))
    )
      return code;
  }
}
export function withRequest<T extends Control>(
  fields: T[],
  request: string,
  plan: z.infer<typeof reusePlan>,
): T[] {
  if (!plan?.length || !request) return fields;
  return fields.map((f, i) => {
    const matches = plan.filter((p) => p.field === i);
    if (
      matches.length !== 1 ||
      f.file ||
      f.many ||
      measurementScale(f) ||
      f.measurement ||
      f.kind === "array" ||
      f.kind === "object" ||
      /password|secret|credential|token|api[_-]?key/i.test(f.key)
    )
      return f;
    const { text, choice } = matches[0];
    // An optional search filter must narrow the catalog, not repeat the
    // instruction to list it. Long-form editors can still use a full prompt.
    if (
      f.optional &&
      controlName(f) === "Entry" &&
      text === request.trim() &&
      text.split(/\s+/).length > 3
    )
      return f;
    if (
      (!regionField(f) && !request.includes(text)) ||
      /https?:\/\/|[\u0000-\u001f]/i.test(text)
    )
      return f;
    let reuse = text;
    if (f.choices?.length || f.kind === "boolean") {
      const options = f.choices ?? ["true", "false"];
      if (choice != null && choice >= 8) return f;
      const option =
        choice == null
          ? options.find((v) => v.toLowerCase() === text.toLowerCase())
          : options[choice];
      if (
        !option ||
        option.length > 48 ||
        /https?:\/\/|[\u0000-\u001f]/i.test(option)
      )
        return f;
      reuse = option;
    } else if (choice != null) return f;
    else if (regionField(f)) {
      const code = regionCode(text, request);
      if (!code) return f;
      reuse = code;
    }
    if (f.kind === "number" || f.kind === "integer") {
      if (!/^-?(?:0|[1-9]\d*)(?:\.\d+)?$/.test(reuse)) return f;
      const n = Number(reuse);
      if (
        Number(text) !== n ||
        !Number.isFinite(n) ||
        (f.kind === "integer" && !Number.isSafeInteger(n)) ||
        n <= (f.above ?? -Infinity) ||
        n >= (f.below ?? Infinity) ||
        n < (f.min ?? -Infinity) ||
        n > (f.max ?? Infinity) ||
        (f.step && Math.abs(n / f.step - Math.round(n / f.step)) > 1e-8)
      )
        return f;
      if (
        !Array.from(request.matchAll(/-?\d+(?:\.\d+)?/g), (m) => m[0]).includes(
          text,
        )
      )
        return f;
    }
    if (
      f.kind === "string" &&
      (reuse.length < (f.minLength ?? 0) ||
        reuse.length > (f.maxLength ?? Infinity) ||
        (f.format &&
          f.format !== "text" &&
          !requestOptions(f, request, true).includes(reuse)))
    )
      return f;
    return { ...f, reuse };
  });
}
// Accept one inert tree. Match each call against its actual schema binding.
// Never pass arbitrary model expressions, references or tools to the runtime.
function readForm(program: string | undefined, fields: Control[]) {
  const tree = program
    ?.trim()
    .match(
      /^(?:root\s*=\s*)?Controls\(\s*\[([^\]]+)\]\s*,\s*"(canvas|grid|focus)"\s*,\s*"([\d, ]+)"\s*\)$/,
    );
  if (!tree) return;
  const lead = tree[3].split(",").map((s) => s.trim());
  if (
    lead.length > 3 ||
    new Set(lead).size !== lead.length ||
    lead.some((i) => !fields[Number(i)] || String(Number(i)) !== i)
  )
    return;
  // The model supplies the primary controls. Complete the tree in schema
  // order so hidden advanced controls and quote bindings always agree.
  const nodes = fields.map((f, i) => controlName(f) + '("' + i + '")');
  const seen = new Set<number>(),
    expanded: number[] = [];
  for (const token of tree[1].split(",")) {
    const call = token.trim().match(/^([A-Za-z]+)\(\s*"(\d+)"\s*\)$/);
    if (!call) return;
    const i = Number(call[2]),
      f = fields[i];
    if (!f || seen.has(i)) return;
    seen.add(i);
    const name = controlName(f);
    if (call[1] !== name) {
      if (
        name !== "Entry" ||
        f.kind !== "string" ||
        f.format ||
        call[1] !== "Composer"
      )
        return;
      expanded.push(i);
      nodes[i] = 'Composer("' + i + '")';
    }
  }
  if (lead.some((i) => !seen.has(Number(i)))) return;
  return {
    nodes,
    lead: lead.map(Number),
    layout: layouts.find((x) => x === tree[2])!,
    expanded,
  };
}
export function arrange(
  app: Studio,
  style?: z.infer<typeof presentation>,
  request = "",
  reuse?: z.infer<typeof reusePlan>,
): Studio {
  if (!style) return app;
  const generated = readForm(style.program, app.fields);
  const plan = generated ?? style;
  // Give directly requested settings precedence over generic suggestions.
  const terms = (s: string) =>
    s
      .replace(/([a-z])([A-Z])/g, "$1 $2")
      .toLowerCase()
      .match(/[a-z]{4,}/g)
      ?.map((t) => t.replace(/(?:ing|ed|s)$/, "")) ?? [];
  const requestTerms = new Set(terms(request));
  const requested = app.fields
    .flatMap((f, i) =>
      f.optional &&
      terms(f.key).some((t) => requestTerms.has(t)) &&
      (!/(?:^|_)(?:seed|version|model|ids?|tokens?)(?:_|$)/i.test(f.key) ||
        request.toLowerCase().includes(f.key.toLowerCase().replace(/_/g, " ")))
        ? [i]
        : [],
    )
    .slice(0, 2);
  const output = app.fields.findIndex(
    (f) =>
      f.optional &&
      /^(?:(?:output|target|export)[_-]?)?formats?$/i.test(f.key) &&
      (f.choices?.length || f.item?.choices?.length),
  );
  if (output >= 0 && !requested.includes(output)) requested.unshift(output);
  const fields = withRequest(app.fields, request, reuse).map((f, i) => ({
    ...f,
    featured:
      (f.optional && (requested.includes(i) || style.featured.includes(i))) ||
      undefined,
    requested: requested.includes(i) || undefined,
    expanded:
      (f.kind === "string" &&
        !f.format &&
        !f.choices &&
        plan.expanded.includes(i)) ||
      undefined,
  }));
  // Keep the validated component calls. Only append request reuse when
  // the bindings contain a verified suggestion from the original prompt.
  const calls = generated?.nodes;
  if (calls && fields.some((f) => f.reuse)) calls.push("RequestFit()");
  const lead = plan.lead?.filter((i) => i < fields.length).slice(0, 3);
  return {
    ...app,
    designSource: generated ? "model" : "schema",
    fields,
    remaining: style.remaining,
    icon: style.icon,
    layout: plan.layout,
    lead,
    program:
      calls && generated
        ? "root = Controls([" +
          calls.join(", ") +
          '], "' +
          generated.layout +
          '", "' +
          generated.lead.join(",") +
          '")'
        : surface(fields, plan.layout, lead),
  };
}

export const formInstructions =
  "Return forms for the matches. Each form needs index (original record index), program, featured, reuse and icon. For a tool with fields, copy its starter OpenUI Lang program, adapting the primary controls to this request. Choose only from its calls. Each call uses the exact quoted field index. Controls takes a list of one to three primary calls, layout (focus for one action, grid for compact choices, canvas for media with adjustments), and their indexes as one comma-separated string. All other inputs are added automatically. Entry may become Composer for long writing if allowComposer. Skip program for zero fields. featured is up to two optional indexes that directly serve this request, including relevant format and output settings. Prioritize tools with suitable export choices for the intended use. Avoid technical seeds and versions. reuse is up to six {field,text,choice} shortcuts. field is a numeric field index. Every shortcut MUST include text copied exactly from the request, including subjects, numbers and dates. For a matching choice include its zero-based index. Otherwise omit choice. For browse requests leave optional search terms and internal identifiers empty unless the user supplies a specific filter. Skip guesses, negations, secrets, URLs, files and defaults. Never invent values, endpoints or actions. " +
  designPrompt;

export type Infer = <T>(
  prompt: string,
  data: unknown,
  schema: z.ZodType<T>,
  budgetMs?: number,
  ranked?: (indexes: number[]) => void,
) => Promise<T>;
export function describeOptions(guide: Guide) {
  return guide.options.map(
    ({ name, summary, studio, provider, price, parameters }, index) => ({
      index,
      name,
      summary,
      provider,
      rate: studio?.rate ?? price,
      starter: (studio?.fields ?? parameters).length
        ? "root = Controls([" +
          controlName((studio?.fields ?? parameters)[0]) +
          '("0")], "focus", "0")'
        : undefined,
      required: studio
        ? undefined
        : parameters.filter((f) => !f.optional).map((f) => f.key),
      fields: ((studio?.fields ?? parameters ?? []) as Control[]).map(
        (f, i) => ({
          index: i,
          key: f.key,
          kind: f.kind,
          optional: f.optional,
          file: f.file,
          control: controlName(f),
          call: controlName(f) + '("' + i + '")',
          allowComposer:
            (controlName(f) === "Entry" && f.kind === "string" && !f.format) ||
            undefined,
          format: f.format,
          bounds:
            f.min !== undefined || f.max !== undefined
              ? [f.min, f.max]
              : undefined,
          help: f.help?.slice(
            0,
            f.optional && (studio?.fields.length ?? 0) > 12 ? 36 : 80,
          ),
          choices: (
            f.choices ??
            f.item?.choices ??
            (f.kind === "boolean" ? ["true", "false"] : undefined)
          )
            ?.slice(0, 8)
            .map((v) => v.slice(0, 48)),
        }),
      ),
    }),
  );
}
