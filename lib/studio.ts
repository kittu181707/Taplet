import type { ToolInput } from "./workspace";

export type Control = {
  section: keyof ToolInput;
  key: string;
  kind: "string" | "integer" | "number" | "boolean" | "object" | "array";
  optional: boolean;
  initial?: string;
  choices?: string[];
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
  featured?: boolean;
  expanded?: boolean;
  measurement?: boolean;
};
export type Studio = {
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
export function caption(key: string) {
  return key
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/[_-]+/g, " ")
    .replace(/^./, (c) => c.toUpperCase());
}
export function controlName(f: Control) {
  if (f.file) return "Attachment";
  if (f.entries?.length) return "Group";
  if (f.item) return "Collection";
  if (f.choices?.length || f.kind === "boolean") return "Choices";
  if (f.kind === "number" || f.kind === "integer") return "Quantity";
  if (f.format === "date" || f.format === "time") return "Calendar";
  if (f.format === "color" || f.format === "hex-color") return "Swatches";
  if (
    f.expanded ||
    /prompt|text|script|content|description/i.test(f.key) ||
    ((f.maxLength ?? 0) > 500 && f.format !== "uri")
  )
    return "Composer";
  return "Entry";
}
// The OpenUI program only contains component identifiers and field indexes.
// Provider strings, file links and user input stay in typed React bindings.
export function surface(fields: Control[]) {
  return (
    "root = Controls([" +
    fields.map((f, i) => controlName(f) + '("' + i + '")').join(", ") +
    "])"
  );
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
export function resultSurface(files: Asset[]) {
  return (
    "root = Outputs([" +
    files.map((a, i) => kinds[a.kind] + '("' + i + '")').join(", ") +
    "])"
  );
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
  return f.file ? caption(f.key).replace(/ urls?$/i, "") : caption(f.key);
}
