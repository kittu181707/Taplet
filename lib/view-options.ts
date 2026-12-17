import {
  primaryViews,
  rules,
  validateView,
  type Block,
  type Profile,
} from "./layout";

export type MainView = (typeof primaryViews)[number];
export type Mode = MainView | "Bars";
export type Display = {
  main: MainView;
  columns: string[];
  chart?: string;
  facet?: string;
  ranking?: string;
  time?: string;
};

// Read only the canonical, validated OpenUI subset. Labels and row values
// never become part of the program.
export function displayOptions(program: string): Display {
  const blocks = new Map<string, string[]>();
  for (const [, name, ids] of program.matchAll(
    /([A-Za-z]+)\((?:"(f\d+(?:,f\d+)*)")?\)/g,
  ))
    blocks.set(name, ids ? ids.split(",") : []);
  const main = primaryViews.find((name) => blocks.has(name)) ?? "Results";
  return {
    main,
    columns: blocks.get(main) ?? [],
    chart: blocks.get("Bars")?.[0],
    facet: blocks.get("Facet")?.[0],
    ranking: blocks.get("QuickPicks")?.[0],
    time: blocks.get("TimeBudget")?.[0],
  };
}

export function eligibleColumns(p: Profile, main: MainView) {
  const allowed = rules(p)[main].keys;
  return p.fields.filter(
    (f) =>
      allowed.includes(f.id) &&
      (main !== "Results" || (f.key !== "byline" && f.key !== "seconds")),
  );
}

export function changeMode(p: Profile, previous: Display, mode: Mode): Display {
  const main = mode === "Bars" ? "Results" : mode;
  const limits = rules(p);
  const preferred = [
    ...new Set([
      mode === "Groups" ? previous.facet : undefined,
      previous.chart,
      ...previous.columns,
      previous.ranking,
    ]),
  ];
  const chart =
    mode === "Bars"
      ? (preferred.find((id) => id && limits.Bars.keys.includes(id)) ??
        limits.Bars.keys[0])
      : undefined;
  const fields = eligibleColumns(p, main);
  const columns =
    main === "Editor"
      ? fields.slice(0, 1).map((f) => f.id)
      : [
          ...new Set([
            ...preferred.filter((id): id is string =>
              fields.some((f) => f.id === id),
            ),
            ...fields
              .sort(
                (a, b) => b.coverage - a.coverage || b.distinct - a.distinct,
              )
              .map((f) => f.id),
          ]),
        ].slice(0, limits[main].max);
  return {
    ...previous,
    main,
    columns,
    chart,
    facet:
      main === "Groups" && previous.facet === columns[0]
        ? undefined
        : previous.facet,
  };
}

export function localView(
  p: Profile,
  display: Display,
  minutes: number | null,
) {
  const { main, columns, facet, ranking, chart, time } = display;
  const parts = ["Filters()"];
  function add(name: Block, ids: string[]) {
    if (!ids.every((id) => /^f\d+$/.test(id))) throw Error("Invalid field");
    parts.push(
      name + "(" + (ids.length ? JSON.stringify(ids.join(",")) : "") + ")",
    );
  }
  if (facet) add("Facet", [facet]);
  if (time) add("TimeBudget", [time]);
  if (ranking) add("QuickPicks", [ranking]);
  if (chart) add("Bars", [chart]);
  add(main, columns);
  parts.push("Shortlist()");
  return validateView(
    "root = Workspace([" + parts.join(", ") + "])",
    p,
    minutes,
    minutes,
  );
}
