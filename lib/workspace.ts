export type Row = {
  id: string;
  title: string;
  url: string;
  byline: string;
  seconds?: number;
  views?: number;
  likes?: number;
  comments?: number;
};

export type Quote = {
  token: string;
  title: string;
  minutes: number | null;
  search: string;
  discovery: string;
  provider: string;
  endpoint: string;
  source: string;
  considered: number;
  inspected: number;
  expires: number;
  reason: string;
};

export type Result = {
  rows: Row[];
  program: string;
  adapted: boolean;
  cost: number | null;
  fetchedAt: number;
};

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
  const header = [
    "Title",
    "Source",
    "Link",
    "Seconds",
    "Views",
    "Likes",
    "Comments",
  ];
  return [
    header,
    ...rows.map((r) => [
      r.title,
      r.byline,
      r.url,
      r.seconds,
      r.views,
      r.likes,
      r.comments,
    ]),
  ]
    .map((cells) => cells.map(field).join(","))
    .join("\r\n");
}
