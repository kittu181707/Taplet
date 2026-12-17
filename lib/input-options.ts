import { controlName, measurementScale, type Control } from "./studio";

// Suggestions are local, verbatim and opt-in. Never send them with the
// provider schema or interpolate request text into the OpenUI program.
export function requestOptions(f: Control, request: string, primary: boolean) {
  const text = request.trim();
  if (!text || (f.kind !== "string" && !f.file) || f.choices) return [];
  let matches: string[];
  switch (f.file ? "uri" : f.format) {
    case "uri":
      matches = Array.from(text.matchAll(/https:\/\/[^\s<>"“”]+/gi), ([url]) =>
        url.replace(/[.,;!?]+$/, ""),
      ).filter((url) => {
        try {
          const link = new URL(url);
          return !link.username && !link.password;
        } catch {
          return false;
        }
      });
      break;
    case "date":
      matches = (text.match(/\b\d{4}-\d\d-\d\d\b/g) ?? []).filter(
        (date) =>
          Number.isFinite(Date.parse(date)) &&
          new Date(date).toISOString().startsWith(date),
      );
      break;
    case "color":
    case "hex-color":
      matches = text.match(/#[a-f0-9]{6}\b/gi) ?? [];
      break;
    case "time":
      matches = text.match(/\b(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?\b/g) ?? [];
      break;
    case undefined:
    case "text":
      if (!primary && f.optional) return [];
      matches = Array.from(
        text.matchAll(/"([^"]+)"|“([^”]+)”|「([^」]+)」/gu),
        (m) => (m[1] ?? m[2] ?? m[3]).trim(),
      );
      if (primary && controlName(f) === "Composer") matches.push(text);
      break;
    default:
      return [];
  }
  return [...new Set(matches)]
    .filter(
      (v) =>
        v &&
        v.length >= (f.minLength ?? 0) &&
        v.length <= (f.maxLength ?? Infinity),
    )
    .slice(0, 4);
}

// JSON Schema multipleOf is measured from zero, not from the minimum.
export function numericStops(f: Control) {
  if (
    measurementScale(f) ||
    f.min === undefined ||
    f.max === undefined ||
    f.max <= f.min
  )
    return [];
  const step = f.step ?? (f.kind === "integer" ? 1 : undefined);
  if (!step || !Number.isFinite(step) || step <= 0) return [];
  const start = Math.ceil(f.min / step - 1e-10);
  const end = Math.floor(f.max / step + 1e-10);
  if (
    !Number.isSafeInteger(start) ||
    !Number.isSafeInteger(end) ||
    start >= end ||
    end - start >= 6
  )
    return [];
  return Array.from({ length: end - start + 1 }, (_, i) =>
    Number(((start + i) * step).toPrecision(13)),
  )
    .filter(
      (n) =>
        n >= f.min! &&
        n <= f.max! &&
        (f.kind !== "integer" || Number.isInteger(n)),
    )
    .map(String);
}
