import {
  controlName,
  inputLabel,
  measurementScale,
  type Control,
} from "./studio";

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
        n > (f.above ?? -Infinity) &&
        n < (f.below ?? Infinity) &&
        n >= f.min! &&
        n <= f.max! &&
        (f.kind !== "integer" || Number.isInteger(n)),
    )
    .map(String);
}

export function regionField(f: Control) {
  return (
    f.kind === "string" &&
    !f.choices &&
    /country|region/i.test(f.key + " " + (f.help ?? "")) &&
    (/alpha[ -]?2|(?:two|2)[ -]letter/i.test(f.help ?? "") || f.maxLength === 2)
  );
}

// Mirror only supported constraints for immediate feedback. The inspected
// schema is still validated independently on the server before every run.
export function inputIssue(
  field: Control,
  value: unknown,
  path = inputLabel(field),
): string | undefined {
  if (value == null || value === "") return "Add " + path + ".";
  if (field.choices && !field.choices.includes(String(value)))
    return "Choose a valid " + path + ".";
  if (field.file) {
    const files = Array.isArray(value) ? value : [value];
    if (files.some((v) => typeof v !== "string" || !v.startsWith("https://")))
      return "Use an HTTPS link for " + path + ".";
  }
  if (field.kind === "string") {
    if (typeof value !== "string") return "Check " + path + ".";
    if (regionField(field) && !/^[a-z]{2}$/i.test(value))
      return "Use a two-letter country code.";
    const size = Array.from(value).length;
    if (size < (field.minLength ?? 0))
      return path + " needs at least " + field.minLength + " characters.";
    if (size > (field.maxLength ?? Infinity))
      return path + " accepts up to " + field.maxLength + " characters.";
    return;
  }
  if (field.kind === "boolean")
    return typeof value === "boolean" ? undefined : "Choose " + path + ".";
  if (field.kind === "number" || field.kind === "integer") {
    if (
      typeof value !== "number" ||
      !Number.isFinite(value) ||
      (field.kind === "integer" && !Number.isInteger(value))
    )
      return "Check " + path + ".";
    if (field.above != null && value <= field.above)
      return path + " must be greater than " + field.above + ".";
    if (field.below != null && value >= field.below)
      return path + " must be less than " + field.below + ".";
    if (field.min != null && value < field.min)
      return path + " must be at least " + field.min + ".";
    if (field.max != null && value > field.max)
      return path + " must be at most " + field.max + ".";
    if (
      field.step &&
      Math.abs(value / field.step - Math.round(value / field.step)) > 1e-8
    )
      return path + " needs a multiple of " + field.step + ".";
    return;
  }
  if (field.kind === "array") {
    if (!Array.isArray(value)) return "Check " + path + ".";
    if (value.length < (field.minItems ?? 0))
      return "Add at least " + field.minItems + " items to " + path + ".";
    if (value.length > (field.maxItems ?? Infinity))
      return "Use at most " + field.maxItems + " items in " + path + ".";
    if (
      field.uniqueItems &&
      new Set(value.map((v) => JSON.stringify(v))).size !== value.length
    )
      return "Remove duplicates from " + path + ".";
    if (field.pair && value.length !== 2)
      return "Enter both values for " + path + ".";
    for (const [i, v] of value.entries()) {
      const child = field.pair?.[i]
        ? {
            ...field.pair[i],
            key: field.key,
            section: field.section,
            optional: false,
          }
        : field.item;
      const label = path + " · " + (i + 1);
      if (v == null) return "Complete " + label + ".";
      const issue = child && inputIssue(child, v, label);
      if (issue) return issue;
    }
    if (field.ordered && value[0] > value[1])
      return "The minimum exceeds the maximum for " + path + ".";
    return;
  }
  if (typeof value !== "object" || Array.isArray(value))
    return "Check " + path + ".";
  const data = value as Record<string, unknown>;
  if (field.dictionary) {
    const { variants, tag } = field.dictionary;
    for (const [name, v] of Object.entries(data)) {
      const spec = variants.find(
        (option) =>
          !tag ||
          option.entries?.find((c) => c.key === tag)?.initial ===
            (v as Record<string, unknown>)?.[tag],
      );
      if (!spec) return "Check " + path + " · " + name + ".";
      const issue = inputIssue(spec, v, path + " · " + name);
      if (issue) return issue;
    }
  }
  for (const child of field.entries ?? []) {
    if (!Object.hasOwn(data, child.key) && child.optional) continue;
    const issue = inputIssue(
      child,
      data[child.key],
      path + " · " + inputLabel(child),
    );
    if (issue) return issue;
  }
}
