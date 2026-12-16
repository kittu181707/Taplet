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
  measurement?: boolean;
};
export type Studio = {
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
  if (f.choices?.length || f.kind === "boolean") return "Choices";
  if (f.kind === "number" || f.kind === "integer") return "Quantity";
  return "Entry";
}
export function surface(fields: Control[]) {
  return (
    "root = Controls([" +
    fields.map((f, i) => controlName(f) + '("' + i + '")').join(", ") +
    "])"
  );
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
