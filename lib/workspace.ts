export function previewField(key: string, value: unknown) {
  return (
    typeof value === "string" &&
    /^https:\/\//i.test(value) &&
    !/\.(?:mp4|webm|mov)(?:[?#]|$)/i.test(value) &&
    (/preview|image|logo|avatar|thumbnail|cover|icon|gif/i.test(key) ||
      /\.(?:gif|jpg|jpeg|png|webp|avif)(?:[?#]|$)/i.test(value))
  );
}

export type Row = {
  id: string;
  title: string;
  url?: string;
  fields?: Record<string, string | number | boolean>;
  byline: string;
  seconds?: number;
  views?: number;
  likes?: number;
  comments?: number;
};

export type ToolInput = Partial<
  Record<"body" | "pathParams" | "queryParams", Record<string, unknown>>
>;
export type Selection = {
  studio?: {
    provider: string;
    endpoint: string;
    presentation?: {
      remaining?: string;
      layout?: "canvas" | "grid" | "focus";
      lead?: number[];
      featured: number[];
      expanded: number[];
      icon?: import("./dock-icon").IconDesign;
    };
  };
  query: string;
  key: string;
  input: ToolInput;
};
export type Guide = {
  choose?: boolean;
  unverified?: boolean;
  options: {
    key: string;
    prepared?: Quote;
    rate?: string;
    form?: import("./studio").Studio;
    query?: string;
    medianMs?: number;
    provider?: string;
    studio?: import("./studio").Studio;
    name: string;
    summary: string;
    price: number;
    parameters: ParamHint[];
  }[];
  fields?: { ref: string; name: string; type: string }[];
};
export type Origin = {
  parent: string;
  row: string;
  title: string;
  bindings: { from: string; to: string }[];
};
export const maxSteps = 5;
export function plannedFollowUps(step: number, upcoming: readonly string[]) {
  const [remaining, ...followUps] = upcoming.slice(
    0,
    Math.max(0, maxSteps - step),
  );
  return { remaining, followUps: followUps.length ? followUps : undefined };
}

export function catalogQuery(goal: string) {
  const text = goal.trim().replace(/\s+/g, " ");
  if (text.length <= 120) return text;
  // Keep both ends. Task descriptions often finish with the desired output.
  const points = Array.from(text);
  const head = points
    .slice(0, 60)
    .join("")
    .replace(/\s+\S*$/, "");
  const tail = points
    .slice(-59)
    .join("")
    .replace(/^\S*\s+/, "");
  return Array.from(head + " " + tail)
    .reduce((s, c) => (s.length + c.length <= 120 ? s + c : s), "")
    .trim();
}
export const maxWorkspaceRequestBytes = 512_000;
export type VersionRef = { appId: string; version: number; name: string };
export type DeskState = {
  ids: string[];
  filter: string;
  sort: string;
  onlyPicked: boolean;
  group: string;
  limit: number | null;
  edits: { id: string; key: string; text: string }[];
};
export type ParamHint = {
  help?: string;
  minLength?: number;
  maxLength?: number;
  reuse?: string;
  format?: string;
  section: keyof ToolInput;
  key: string;
  kind: "string" | "boolean" | "integer" | "number";
  optional: boolean;
  choices?: string[];
  min?: number;
  max?: number;
};
export type Quote = {
  studio?: import("./studio").Studio;
  basis?: string;
  usageEstimate?: number;
  icon?: import("./dock-icon").IconDesign;
  funding?: { available?: number; unavailable?: string };
  parameters?: ParamHint[];
  offer?: { label: string; limits: string };
  id: string;
  step: number;
  operation: string;
  remaining?: string;
  // Saved operations after `remaining`, in order, without tool identities or inputs.
  followUps?: string[];
  origin?: Origin;
  token: string;
  title: string;
  minutes: number | null;
  input: ToolInput;
  price: number;
  rejected: string[];
  attempts: string[];
  discovery: string;
  provider: string;
  endpoint: string;
  source: string;
  considered: number;
  inspected: number;
  expires: number;
  reason: string;
};

export type Artifact = {
  assets?: import("./studio").Asset[];
  rows: Row[];
  cost: number | null;
  receiptId?: string;
  fetchedAt: number;
  notice?: string;
  sourceJSON?: string;
  initialFilter?: string;
};

export type Result = Artifact &
  import("./layout").View & {
    viewToken: string;
    saved?: VersionRef;
    desk?: DeskState;
    textEdits?: import("./studio").StudioTextEdit[];
  };

export function dollars(amount: number) {
  return (
    "$" +
    amount.toLocaleString("en-US", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 6,
    })
  );
}
export function seconds(rows: Row[]) {
  return rows.reduce((sum, row) => sum + (row.seconds ?? 0), 0);
}

export function fit(rows: Row[], minutes: number | null) {
  let remaining = minutes === null ? Infinity : minutes * 60;
  return rows.filter((row) => {
    if (minutes === null) return true;
    if (row.seconds === undefined || row.seconds > remaining) return false;
    remaining -= row.seconds;
    return true;
  });
}

export function csv(rows: Row[]) {
  function field(value: unknown) {
    const raw = String(value ?? "");
    const safe = /^\s*[=+@-]/.test(raw) ? "'" + raw : raw;
    return '"' + safe.replaceAll('"', '""') + '"';
  }
  const fields = [
    ...new Set(rows.flatMap((row) => Object.keys(row.fields ?? {}))),
  ];
  const columns = ["seconds", "views", "likes", "comments"] as const;
  const metrics = columns.filter((key) =>
    rows.some((row) => row[key] !== undefined),
  );
  const header = ["Title", "Source", "Link", ...metrics, ...fields];
  return [
    header,
    ...rows.map((r) => [
      r.title,
      r.byline,
      r.url,
      ...metrics.map((k) => r[k]),
      ...fields.map((k) => r.fields?.[k]),
    ]),
  ]
    .map((cells) => cells.map(field).join(","))
    .join("\r\n");
}
