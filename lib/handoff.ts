import { durationScale, type Asset, type Control } from "./studio";
import type { ToolInput } from "./workspace";

export type Transfer = {
  index: number;
  section: keyof ToolInput;
  field: string;
};

// Reuse exactly one result. Arrays requiring multiple files and path identifiers
// need manual setup. Free-form labels, IDs and language codes aren't text bodies.
export function canReceive(source: Asset, field: Control) {
  if (
    field.section === "pathParams" ||
    field.choices?.length ||
    field.measurement
  )
    return false;
  if (source.kind === "text") {
    return (
      field.kind === "string" &&
      !field.file &&
      !field.format &&
      (field.expanded ||
        /(?:^|[_\s-])(?:text|prompt|content|body|script|input|description|markdown|transcript|source|message|query)(?:$|[_\s-])/i.test(
          field.key.replace(/([a-z])([A-Z])/g, "$1 $2"),
        )) &&
      !/(?:language|format|name|id|type|url|code|style|model|version)$/i.test(
        field.key,
      )
    );
  }
  if (
    !source.url ||
    !field.file ||
    (field.minItems ?? 1) > 1 ||
    (field.maxItems ?? 1) < 1
  )
    return false;
  if (field.file !== "file" && field.file !== source.kind) return false;
  if (!field.accept?.length) return true;
  const mime = source.mime?.trim().toLowerCase();
  // A generic attachment has no narrower file kind to check if MIME is absent.
  if (!mime) return field.file !== "file";
  return field.accept.some((t) => {
    const m = t.trim().toLowerCase();
    return m === mime || (m.endsWith("/*") && mime.startsWith(m.slice(0, -1)));
  });
}

export function needsCopy(asset: Asset) {
  if (!asset.url) return false;
  if (!asset.url.startsWith("https://") || asset.url.length > 1800) return true;
  // Keep provider credentials confined to the original download. Even opaque
  // query strings may be bearer capabilities.
  const host = URL.parse(asset.url);
  return !host || Boolean(host.search && host.hostname !== "sfs.monid.ai");
}

export type Measurements = {
  duration?: number;
  width?: number;
  height?: number;
};
export function measurements(fields: Control[], info: Measurements) {
  const input: ToolInput = {};
  for (const f of fields) {
    if (f.kind !== "number" && f.kind !== "integer") continue;
    let n;
    const scale = durationScale(f.key);
    if (
      info.duration &&
      scale &&
      (f.measurement || /(?:expected|estimated|source|input)/i.test(f.key))
    )
      n = info.duration * scale;
    if (/^(?:input|source)_width$/i.test(f.key)) n = info.width;
    if (/^(?:input|source)_height$/i.test(f.key)) n = info.height;
    if (n && Number.isFinite(n))
      (input[f.section] ??= {})[f.key] =
        f.kind === "integer" ? Math.ceil(n) : n;
  }
  return input;
}
