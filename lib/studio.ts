import { textView } from "./text-workspace";
import type { ToolInput } from "./workspace";

export type Control = {
  section: keyof ToolInput;
  key: string;
  kind: "string" | "integer" | "number" | "boolean" | "object" | "array";
  optional: boolean;
  initial?: string;
  choices?: string[];
  uniqueItems?: boolean;
  above?: number;
  below?: number;
  pair?: Pick<Control, "kind" | "min" | "max" | "above" | "below" | "step">[];
  ordered?: boolean;
  dictionary?: { tag?: string; variants: Control[] };
  min?: number;
  max?: number;
  help?: string;
  format?: string;
  file?: "audio" | "image" | "video" | "document" | "file";
  many?: boolean;
  entries?: Control[];
  item?: Control;
  step?: number;
  minLength?: number;
  maxLength?: number;
  minItems?: number;
  maxItems?: number;
  accept?: string[];
  maxBytes?: number;
  maxDuration?: number;
  // Optional, verified suggestion. Never a provider default.
  reuse?: string;
  featured?: boolean;
  requested?: boolean;
  expanded?: boolean;
  measurement?: boolean;
};
export const layouts = ["canvas", "grid", "focus"] as const;
export type Layout = (typeof layouts)[number];
export type Studio = {
  designSource?: "model" | "schema";
  remaining?: string;
  layout?: Layout;
  lead?: number[];
  readOnly?: boolean;
  icon?: import("./dock-icon").IconDesign;
  key?: string;
  provider: string;
  endpoint: string;
  fields: Control[];
  rate: string;
  program: string;
  metered: boolean;
};
export type Asset = {
  kind: "audio" | "image" | "video" | "document" | "text";
  url?: string;
  text?: string;
  mime?: string;
  expires?: string;
};
export type StudioTextEdit = { index: number; text: string };
export const maxStudioTextEditLength = 32000;
export function canSaveStudioText(text: string) {
  return (
    text.length <= maxStudioTextEditLength &&
    !/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/.test(text)
  );
}
export function caption(key: string) {
  return key
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/[_-]+/g, " ")
    .replace(/^./, (c) => c.toUpperCase());
}
export function aspect(value: string) {
  const m = /^(\d{1,5})\s*[:×x/]\s*(\d{1,5})$/i.exec(value);
  if (!m || !+m[1] || !+m[2]) return;
  return +m[1] / +m[2];
}
function validOption(item: Control, value: string) {
  if (!["string", "number", "integer", "boolean"].includes(item.kind))
    return false;
  try {
    decodeControl(item, value);
    return true;
  } catch {
    return false;
  }
}
export function controlName(f: Control) {
  if (f.file) return "Attachment";
  if (f.dictionary) return "Dictionary";
  if (f.pair) return "Pair";
  if (f.entries?.length) return "Group";
  if (f.item) {
    const options = f.item.choices;
    if (
      options?.length &&
      options.length <= 16 &&
      options.every((o) => o && o.length <= 32 && validOption(f.item!, o)) &&
      new Set(options).size === options.length
    )
      return "PickList";
    return "Collection";
  }
  if (
    f.choices?.length &&
    f.choices.length <= 12 &&
    f.choices.filter(aspect).length >= 2 &&
    f.choices.every((v) => v.length <= 14)
  )
    return "Frames";
  if (f.choices?.length || f.kind === "boolean") return "Choices";
  if (f.kind === "number" || f.kind === "integer") return "Quantity";
  if (f.format === "date" || f.format === "time") return "Calendar";
  if (f.format === "color" || f.format === "hex-color") return "Swatches";
  if (
    (!f.format || f.format === "text") &&
    (f.expanded ||
      /prompt|text|script|content|description/i.test(f.key) ||
      (f.maxLength ?? 0) > 500)
  )
    return "Composer";
  return "Entry";
}
// An inferred layout can emphasize controls, never hide a required one or
// change the index that binds each value to its provider parameter.
export function composition(
  fields: Control[],
  requested?: Layout,
  lead: number[] = [],
) {
  const chosen = [
    ...new Set(
      lead.filter((n) => Number.isInteger(n) && n >= 0 && n < fields.length),
    ),
  ].slice(0, 3);
  const isEditor = (f: Control) => !!f.file || controlName(f) === "Composer";
  // Keep large editors and uploads out of narrow parameter columns even if
  // the planner proposed a compact form. Keep its order within each group.
  const order = [
    ...chosen,
    ...fields.flatMap((_, i) => (chosen.includes(i) ? [] : [i])),
  ];
  const important = (i: number) =>
    !fields[i].optional ||
    fields[i].featured ||
    !!fields[i].reuse ||
    chosen.includes(i) ||
    durationScale(fields[i].key);
  const editors = order.filter(
    (i) => isEditor(fields[i]) && (important(i) || i === order[0]),
  );
  const hero = editors.length
    ? editors
    : chosen.length
      ? chosen
      : order.slice(0, 1);
  const side: number[] = [],
    extra: number[] = [];
  for (const i of order) {
    if (hero.includes(i)) continue;
    if (important(i)) side.push(i);
    else extra.push(i);
  }
  // For a lone source/editor, surface a small set of direct adjustments.
  // Never invent a default or implicitly enable a paid option.
  if (editors.length === 1 && !side.length) {
    const useful = extra.filter((i) =>
      [
        "Choices",
        "Frames",
        "Quantity",
        "Swatches",
        "Calendar",
        "PickList",
      ].includes(controlName(fields[i])),
    );
    const frame = useful.find((i) => controlName(fields[i]) === "Frames");
    if (frame !== undefined) side.push(frame);
    for (const i of useful) {
      if (side.length >= 2) break;
      if (i !== frame) side.push(i);
    }
    for (const i of side) extra.splice(extra.indexOf(i), 1);
  }
  side.sort(
    (a, b) => Number(!!fields[b].requested) - Number(!!fields[a].requested),
  );
  const layout =
    editors.length && side.length
      ? "canvas"
      : requested && layouts.includes(requested)
        ? requested
        : hero.length + side.length >= 3
          ? "grid"
          : "focus";
  return { layout, hero, side, extra, lead: chosen.length ? chosen : hero };
}

// Only a bounded layout enum and valid field indexes enter the OpenUI
// program. Provider descriptions, links and inputs stay in React bindings.
export function surface(fields: Control[], layout?: Layout, lead?: number[]) {
  const plan = composition(fields, layout, lead);
  const parts = fields.map((f, i) => controlName(f) + '("' + i + '")');
  if (fields.some((f) => f.reuse)) parts.push("RequestFit()");
  const nodes = parts.join(", ");
  const args =
    layout || lead?.length
      ? ', "' + plan.layout + '", "' + plan.lead.join(",") + '"'
      : "";
  return "root = Controls([" + nodes + "]" + args + ")";
}
export function decodeControl(f: Control, text: string): unknown {
  if (f.many)
    return text
      .split(/\r?\n/)
      .map((v) => v.trim())
      .filter(Boolean);
  if (f.kind === "string") return text;
  const parsed = JSON.parse(text);
  if (
    f.kind === "integer"
      ? !Number.isInteger(parsed)
      : f.kind === "array"
        ? !Array.isArray(parsed)
        : f.kind === "object"
          ? parsed === null ||
            Array.isArray(parsed) ||
            typeof parsed !== "object"
          : typeof parsed !== f.kind
  )
    throw Error("Invalid field type");
  return parsed;
}
export function encodeControl(f: Control, value: unknown) {
  if (value == null) return f.initial ?? "";
  if (f.many && Array.isArray(value)) return value.join("\n");
  return typeof value === "string" ? value : JSON.stringify(value);
}

export function durationScale(key: string) {
  if (!/duration|length|seconds|minutes/i.test(key)) return;
  if (/millisecond|_ms$|Ms$/.test(key)) return 1000;
  if (/minute|_min$/i.test(key)) return 1 / 60;
  if (/hour/i.test(key)) return 1 / 3600;
  if (/sec/i.test(key)) return 1;
}
export function isTemporary(value: unknown) {
  return (
    typeof value === "string" && /^https:\/\/sfs\.monid\.ai\//i.test(value)
  );
}
export const kinds = {
  audio: "AudioPlayer",
  image: "ImagePreview",
  video: "VideoPlayer",
  document: "DocumentLink",
  text: "TextEditor",
};
// Bound the interactive view and retain the original separators and order.
// Very large or structured documents stay in the plain editor.
export function passages(text: string) {
  if (
    text.length > maxStudioTextEditLength ||
    !text.trim() ||
    /^\s*(?:[\[{]|\x60\x60\x60|<\?xml)/.test(text)
  )
    return [];
  const lines = text.split(/(?<=\n)(?=\S)/u);
  if (lines.length >= 3 && lines.every((line) => line.length <= 600))
    return lines.length <= 120 ? lines : [];
  if (typeof Intl.Segmenter !== "function" || text.length < 100) return [];
  const parts: string[] = [];
  for (const { segment } of new Intl.Segmenter(undefined, {
    granularity: "sentence",
  }).segment(text)) {
    if (parts.length === 120 || segment.length > 600) return [];
    parts.push(segment);
  }
  return parts.length >= 3 ? parts : [];
}

export type Cue = { start: number; end: number; line: string };
function timestamp(raw: string) {
  const m = /^(?:(\d{1,3}):)?([0-5]\d):([0-5]\d)[.,](\d{3})$/.exec(raw);
  return m
    ? Number(m[1] ?? 0) * 3600 +
        Number(m[2]) * 60 +
        Number(m[3]) +
        Number(m[4]) / 1000
    : NaN;
}

// Use explicit SRT / WebVTT times only. Never estimate alignment from text length.
export function timedCues(text: string): Cue[] {
  if (text.length > maxStudioTextEditLength || !text.includes("-->")) return [];
  const cues: Cue[] = [];
  for (const block of text.trim().split(/\r?\n[ \t]*\r?\n/)) {
    const lines = block.trim().split(/\r?\n/);
    if (/^(WEBVTT|NOTE)(\s|$)/.test(lines[0])) continue;
    if (!lines[0]?.includes("-->")) lines.shift();
    const [from, arrow, to] = lines.shift()?.split(/\s+/) ?? [];
    const start = timestamp(from),
      end = timestamp(to);
    const line = lines.join(" ").trim();
    if (
      arrow !== "-->" ||
      !(end > start) ||
      start < (cues.at(-1)?.start ?? 0) ||
      !line ||
      cues.length >= 300
    )
      return [];
    cues.push({ start, end, line });
  }
  return cues;
}

export const reviewKinds = {
  audio: "AudioCompare",
  video: "VideoCompare",
  image: "ImageCompare",
} as const;

export function resultSurface(files: Asset[], source?: Control["file"]) {
  return resultLayout(files, source).program;
}
export function resultLayout(files: Asset[], source?: Control["file"]) {
  const timedSource =
    (source === "audio" || source === "video") &&
    !files.some((f) => f.kind === "audio" || f.kind === "video");
  const captions = timedSource
    ? files.findIndex(
        (f) => f.kind === "text" && timedCues(f.text ?? "").length > 0,
      )
    : -1;
  const paired =
    captions >= 0 ||
    (files.length === 1 &&
      files[0].kind === "text" &&
      (source === "audio" || source === "video" || source === "image"));
  const gallery =
    files.length > 1 && files.every((f) => f.kind === "image" && f.url);
  const nodes = files.map((file, i) => {
    const kind = file.kind;
    let name = kinds[kind];
    if (i === captions) name = "CaptionStudio";
    else if (paired && files.length === 1) name = "SourceEditor";
    else if (kind === "text") {
      const text = file.text ?? "";
      name =
        textView(text)?.kind ??
        (passages(text).length ? "PassageEditor" : kinds.text);
    } else if (
      (kind === "audio" || kind === "video" || kind === "image") &&
      (source === kind || gallery)
    )
      name = reviewKinds[kind];
    return name + '("' + i + '")';
  });
  return {
    nodes,
    program: "root = Outputs([" + nodes.join(", ") + "])",
    paired,
    captions: captions >= 0,
  };
}

// Display file duration in seconds. Convert only at the provider boundary,
// without rounding fractional minutes into extra billable microdollars.
export function measurementScale(f: Control) {
  return f.kind === "number" && /(estimated|expected|input|source)/i.test(f.key)
    ? durationScale(f.key)
    : undefined;
}
export function durationInput(f: Control, seconds: number) {
  const scale = measurementScale(f);
  return scale ? seconds * scale : seconds;
}
export function inputLabel(f: Control) {
  if (measurementScale(f)) return "Duration (seconds)";
  if (f.key.toLowerCase() === "q" && f.kind === "string") return "Search query";
  return f.file ? caption(f.key).replace(/ urls?$/i, "") : caption(f.key);
}

// A result may switch between a collection and a focused item, but every
// editor must remain bound to the same original asset throughout a run.
export function outputPlan(
  files: Asset[],
  source?: Control["file"],
  draft?: string,
) {
  const base = resultLayout(files, source);
  const allowed = files.map((f, i) => {
    const standard = kinds[f.kind] + '("' + i + '")';
    return [...new Set([base.nodes[i], standard])];
  });
  const match = draft
    ?.trim()
    .match(/^root\s*=\s*Outputs\(\s*\[([^\]]+)\]\s*,\s*"(all|\d+)"\s*\)$/);
  const calls = match?.[1].split(",").map((x) => x.trim());
  const selected = match?.[2];
  const valid =
    !!calls &&
    calls.length === files.length &&
    calls.every((call, i) => allowed[i].includes(call)) &&
    (selected === "all" ||
      (String(Number(selected)) === selected && !!files[Number(selected)]));
  const nodes = valid ? calls : base.nodes;
  const initial = valid ? selected! : "all";
  return {
    ...base,
    allowed,
    valid,
    initial,
    nodes,
    captions: nodes.some((n) => n.startsWith("CaptionStudio(")),
    paired: nodes.some((n) => /^(CaptionStudio|SourceEditor)\(/.test(n)),
    program: valid
      ? "root = Outputs([" + nodes.join(", ") + '], "' + initial + '")'
      : base.program,
  };
}
