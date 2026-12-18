"use client";
import { SourceDownload } from "./source-download";
import { previewField } from "@/lib/workspace";
import {
  createLibrary,
  defineComponent,
  Renderer,
  useRenderNode,
  useTriggerAction,
} from "@openuidev/react-lang";
import {
  useId,
  useImperativeHandle,
  useLayoutEffect,
  useState,
  useMemo,
  useRef,
  useEffect,
  createContext,
  useContext,
} from "react";
import { z } from "zod";
import {
  List,
  Sparkles,
  SlidersHorizontal,
  ArrowRight,
  Columns3,
  ChartNoAxesColumn,
  ChartScatter,
  Copy,
  Layers,
  ChevronRight,
  PencilLine,
  Undo2,
  History,
  ArrowUpDown,
  ArrowDown,
  ArrowUp,
  ArrowUpRight,
  Check,
  Clock3,
  Download,
  Plus,
  X,
} from "lucide-react";
import {
  csv,
  fit,
  seconds,
  type Result,
  type Row,
  type DeskState,
} from "@/lib/workspace";

import {
  catalog,
  primaryViews,
  profile,
  rules,
  validateView,
  value,
  type Field,
  type View,
} from "@/lib/layout";
import {
  changeMode,
  displayOptions,
  eligibleColumns,
  localView,
  type Display,
} from "@/lib/view-options";
import {
  nextRecordSort,
  orderRecords,
  recordSortOptions,
  readRecordSort,
} from "@/lib/record-sort";
import workbench from "./record-workbench.module.css";
import { RecordTimeline } from "./record-timeline";
const duration = (s: number) =>
  [Math.floor(s / 3600) || null, Math.floor(s / 60) % 60, Math.floor(s % 60)]
    .filter((x) => x !== null)
    .map((n, i) => (i === 0 ? String(n) : String(n).padStart(2, "0")))
    .join(":");
function useDeskState(result: Result, onView: (view: View) => void) {
  const shortlistId = useId();
  const filterInput = useRef<HTMLInputElement>(null);
  const [limit, setLimit] = useState(result.minutes);
  const [filter, setFilter] = useState(
    result.desk?.filter ?? result.initialFilter ?? "",
  );
  const [sort, setSort] = useState(result.desk?.sort ?? "");
  const [group, setGroup] = useState(result.desk?.group ?? "");
  const [onlyPicked, setOnlyPicked] = useState(
    result.desk?.onlyPicked ?? false,
  );
  const [rows, setRows] = useState(() => {
    const rows = structuredClone(result.rows);
    for (const { id, key, text } of result.desk?.edits ?? []) {
      const row = rows.find((r) => r.id === id);
      if (!row) continue;
      if (key === "title" || key === "byline") row[key] = text;
      else row.fields = { ...row.fields, [key.slice(6)]: text };
    }
    return rows;
  });
  const [ids, setIds] = useState(
    () =>
      result.desk?.ids ??
      fit(
        result.initialFilter
          ? result.rows.filter((r) =>
              Object.values(r.fields ?? {}).some((v) =>
                String(v).startsWith(result.initialFilter!),
              ),
            )
          : result.rows,
        result.minutes,
      ).map((r) => r.id),
  );
  const [restoreIds, setRestoreIds] = useState<string[] | null>(null);
  const [message, setMessage] = useState("");
  const [history, setHistory] = useState<Row[][]>([]);
  const p = useMemo(() => profile(result.rows), [result.rows]);
  const byId = useMemo(() => new Map(rows.map((row) => [row.id, row])), [rows]);
  const selected = useMemo(
    () => ids.map((id) => byId.get(id)!).filter(Boolean),
    [ids, byId],
  );
  const fields = useMemo(() => p.fields.filter((f) => f.key !== "title"), [p]);
  function columns(arg?: string) {
    return arg
      ? arg
          .split(",")
          .map((id) => p.fields.find((f) => f.id === id))
          .filter((x): x is Field => !!x)
      : [];
  }
  const facet = columns(/Facet\("(f\d+)"\)/.exec(result.program)?.[1])[0];
  const order = useMemo(() => readRecordSort(fields, sort), [fields, sort]);
  const searchText = useMemo(
    () =>
      rows.map((r) =>
        [r.title, r.byline, ...Object.values(r.fields ?? {})]
          .join(" ")
          .toLowerCase(),
      ),
    [rows],
  );
  const visible = useMemo(() => {
    const needle = filter.trim().toLowerCase();
    const picked = onlyPicked ? new Set(ids) : undefined;
    return orderRecords(
      rows.filter(
        (r, i) =>
          (!picked || picked.has(r.id)) &&
          (!facet || !group || String(value(r, facet.key) ?? "") === group) &&
          (!needle || searchText[i].includes(needle)),
      ),
      order,
    );
  }, [rows, ids, onlyPicked, filter, searchText, group, facet, order]);
  function pick(next: Row[]) {
    setRestoreIds(null);
    setIds(next.map((r) => r.id));
    setMessage("");
  }
  function toggle(row: Row) {
    pick(
      selected.includes(row)
        ? selected.filter((r) => r.id !== row.id)
        : [...selected, row],
    );
  }
  function resize(minutes: number) {
    setLimit(minutes);
    pick(fit(visible, minutes));
  }
  function changeView(minutes: number | null, program: string) {
    if (!facet || !program.includes('Facet("' + facet.id + '")')) setGroup("");
    setMessage("");
    setLimit(minutes);
    if (displayOptions(result.program).main !== displayOptions(program).main)
      setSort("");
    if (minutes !== null && minutes !== limit) pick(fit(selected, minutes));
  }
  function move(i: number, j: number) {
    const next = selected.slice();
    [next[i], next[j]] = [next[j], next[i]];
    pick(next);
  }
  function edit(id: string, key: string, text: string) {
    const field = p.fields.find((f) => f.key === key && f.canEdit);
    const row = byId.get(id);
    if (
      !field ||
      !row ||
      typeof value(row, key) !== "string" ||
      text === value(row, key) ||
      !text.trim()
    )
      return;
    const edited = { ...row };
    if (key === "title" || key === "byline") edited[key] = text;
    else edited.fields = { ...row.fields, [key.slice(6)]: text };
    setHistory((h) => [...h.slice(-29), rows]);
    setRows(rows.map((r) => (r.id === id ? edited : r)));
    setMessage("");
  }
  function undo() {
    if (history.length) {
      setRows(history[history.length - 1]);
      setHistory(history.slice(0, -1));
      setMessage("");
    }
  }
  function download() {
    if (!selected.length) return;
    const url = URL.createObjectURL(
      new Blob(["\ufeff" + csv(selected)], { type: "text/csv;charset=utf-8" }),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = "my-shortlist.csv";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setMessage("CSV exported");
  }
  const groups = facet
    ? [
        ...new Set(
          rows.map((r) => String(value(r, facet.key) ?? "")).filter(Boolean),
        ),
      ]
    : [];
  return {
    snapshot(): DeskState {
      const edits: DeskState["edits"] = [];
      for (const [i, r] of rows.entries())
        for (const f of p.fields) {
          if (!f.canEdit) continue;
          const text = value(r, f.key);
          if (typeof text === "string" && text !== value(result.rows[i], f.key))
            edits.push({ id: r.id, key: f.key, text });
        }
      return { ids, filter, sort, group, limit, onlyPicked, edits };
    },
    shortlistId,
    filterInput,
    program: result.program,
    rows,
    visible,
    selected,
    filter,
    setFilter,
    sort,
    order,
    setSort,
    limit,
    resize,
    toggle,
    move,
    download,
    message,
    fields,
    columns,
    pick,
    quickPick(next: Row[]) {
      pick(next);
      setRestoreIds(ids);
    },
    undoPick: restoreIds
      ? () => {
          setIds(restoreIds);
          setRestoreIds(null);
          setMessage("");
        }
      : null,
    group,
    setGroup,
    groups,
    facet,
    onlyPicked,
    setOnlyPicked,
    edit,
    undo,
    canUndo: history.length > 0,
    changeView,
    setAxes(columns: string[]) {
      const display = displayOptions(result.program);
      onView(localView(p, { ...display, columns }, limit));
    },
    setMetric(key: "ranking" | "chart", id: string) {
      onView(
        localView(p, { ...displayOptions(result.program), [key]: id }, limit),
      );
    },
    maxLimit: Math.max(120, result.minutes ?? 0),
    profile: p,
  };
}
const Context = createContext<ReturnType<typeof useDeskState> | null>(null);
function useDesk() {
  const value = useContext(Context);
  if (!value) throw Error("Missing workspace");
  return value;
}

function SelectRow({ row }: { row: Row }) {
  const { selected, toggle, limit } = useDesk();
  const on = selected.includes(row);
  const unavailable =
    !on &&
    limit !== null &&
    (!row.seconds || seconds(selected) + row.seconds > limit * 60);
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-label={(on ? "Remove " : "Select ") + row.title}
      title={
        on ? "Remove" : unavailable ? "Doesn’t fit the time limit" : "Select"
      }
      disabled={unavailable}
      onClick={() => toggle(row)}
      className={"icon select " + (on ? "on" : "")}
    >
      {on ? <Check size={16} /> : <Plus size={16} />}
    </button>
  );
}
function publicLink(raw: unknown) {
  if (typeof raw !== "string" || !raw.startsWith("https://")) return;
  try {
    const u = new URL(raw);
    if (
      !u.port &&
      !u.username &&
      !u.password &&
      /\.[a-z]{2,}$/i.test(u.hostname) &&
      !/(?:\.local|\.internal|\.localhost)$/i.test(u.hostname)
    )
      return u;
  } catch {
    /* Retain unrecognized values as text. */
  }
}
function DetailValue({ text }: { text: string }) {
  const url = publicLink(text);
  if (url)
    return (
      <a href={url.href} target="_blank" rel="noopener noreferrer">
        {url.hostname}
        <ArrowUpRight size={13} />
      </a>
    );
  if (
    /^\d{4}-\d{2}-\d{2}$/.test(text) &&
    Number.isFinite(Date.parse(text)) &&
    new Date(text).toISOString().startsWith(text)
  )
    return (
      <time dateTime={text}>
        {new Date(text).toLocaleDateString(undefined, {
          day: "numeric",
          month: "short",
          year: "numeric",
          timeZone: "UTC",
        })}
      </time>
    );
  return text;
}
function Source({ row }: { row: Row }) {
  const thumb = Object.entries(row.fields ?? {}).find(
    ([k, v]) => previewField(k, v) && publicLink(v),
  )?.[1];
  return (
    <div className="record-source">
      {typeof thumb === "string" && (
        <a
          href={thumb}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={"Preview " + row.title}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            key={thumb}
            src={thumb}
            alt=""
            width="48"
            height="48"
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            onError={(e) => {
              e.currentTarget.hidden = true;
            }}
          />
        </a>
      )}
      <SourceTitle row={row} />
    </div>
  );
}
function SourceTitle({ row }: { row: Row }) {
  if (!row.url) return <b className="fieldTitle">{row.title}</b>;
  return (
    <a href={row.url} target="_blank" rel="noopener noreferrer">
      {row.title} <ArrowUpRight size={14} />
    </a>
  );
}

function RecordFields({ row }: { row: Row }) {
  const entries = Object.entries(row.fields ?? {});
  if (!entries.length) return null;
  return (
    <details className="record">
      <summary>{entries.length} more fields</summary>
      <dl>
        {entries.map(([key, value]) => (
          <div key={key}>
            <dt>{key}</dt>
            <dd>
              <DetailValue text={String(value)} />
            </dd>
          </div>
        ))}
      </dl>
    </details>
  );
}

function display(row: Row, field: Field) {
  const v = value(row, field.key);
  if (v === undefined || v === "") return "—";
  if (field.key === "seconds" && typeof v === "number") return duration(v);
  return typeof v === "number"
    ? v.toLocaleString(undefined, { maximumSignificantDigits: 12 })
    : typeof v === "boolean"
      ? v
        ? "Yes"
        : "No"
      : String(v);
}
// OpenUI keys component definitions by Zod identity. Each control needs a distinct schema.
const binding = () => z.object({ fields: z.string().optional() });
const Filters = defineComponent({
  name: "Filters",
  description: catalog.Filters,
  props: z.object({}),
  component: function Filters() {
    const {
      filter,
      filterInput,
      setFilter,
      sort,
      order,
      setSort,
      fields,
      onlyPicked,
      setOnlyPicked,
    } = useDesk();
    return (
      <div className="filters">
        <input
          type="search"
          ref={filterInput}
          aria-label="Filter results"
          value={filter}
          placeholder="Filter results…"
          onChange={(e) => setFilter(e.target.value)}
        />
        <select
          aria-label="Sort results"
          value={order ? sort : ""}
          onChange={(e) => setSort(e.target.value)}
        >
          <option value="">Source order</option>
          {fields.flatMap(recordSortOptions).map(({ id, label }) => (
            <option key={id} value={id}>
              {label}
            </option>
          ))}
        </select>
        <button
          className="picked"
          aria-label="Selected only"
          title="Selected only"
          aria-pressed={onlyPicked}
          onClick={() => setOnlyPicked(!onlyPicked)}
        >
          <Check size={15} />
          <span>Selected only</span>
        </button>
      </div>
    );
  },
});
const Facet = defineComponent({
  name: "Facet",
  description: catalog.Facet,
  props: binding(),
  component: function Facet() {
    const { groups, group, setGroup, facet } = useDesk();
    if (!facet) return null;
    return (
      <div className="facets">
        <b>{facet.label}</b>
        {["", ...groups].map((v) => (
          <button
            key={v}
            aria-pressed={group === v}
            onClick={() => setGroup(v)}
          >
            {v || "All"}
          </button>
        ))}
      </div>
    );
  },
});

// Slide across observed values, so the cutoff is always a real datum.
// Preview locally, then commit through the existing undoable shortlist.
function Cutoff({
  field,
  ranked,
}: {
  field: Field;
  ranked: { row: Row; score: number }[];
}) {
  const { quickPick, limit } = useDesk();
  const [minimum, flip] = useState(true);
  const [threshold, adjust] = useState<number>();
  const sorted = [...ranked].sort((a, b) => a.score - b.score);
  const ticks = sorted.filter(
    (entry, i) => entry.score !== sorted[i - 1]?.score,
  );
  if (ticks.length < 4) return null;
  const current = ticks.findIndex((t) => t.score === threshold);
  const index = current < 0 ? Math.floor((ticks.length - 1) / 2) : current;
  const cutoff = ticks[index];
  const matches = sorted.filter((t) =>
    minimum ? t.score >= cutoff.score : t.score <= cutoff.score,
  );
  const next = fit(
    (minimum ? matches.reverse() : matches).map((t) => t.row),
    limit,
  );
  const date = field.kind === "date" || field.kind === "offset";
  const readout = display(cutoff.row, field);
  const low = ticks[0].score,
    high = ticks[ticks.length - 1].score;
  return (
    <section
      className={workbench.cutoff}
      aria-label={"Shortlist by " + field.label}
    >
      <div className={workbench.direction}>
        <button type="button" aria-pressed={minimum} onClick={() => flip(true)}>
          {date ? "Since" : "At least"}
        </button>
        <button
          type="button"
          aria-pressed={!minimum}
          onClick={() => flip(false)}
        >
          {date ? "Through" : "At most"}
        </button>
      </div>
      <strong>{readout}</strong>
      <div className={workbench.distribution} aria-hidden>
        {ticks.map((t, i) => (
          <i
            key={t.score}
            data-match={minimum ? i >= index : i <= index}
            style={{ height: 12 + (88 * (t.score - low)) / (high - low) + "%" }}
          />
        ))}
      </div>
      <input
        type="range"
        min={0}
        max={ticks.length - 1}
        step={1}
        value={index}
        aria-label={field.label + " cutoff"}
        aria-valuetext={readout}
        onChange={(e) => adjust(ticks[e.currentTarget.valueAsNumber].score)}
      />
      <div className={workbench.rangeAction}>
        <small role="status">
          {matches.length} of {ranked.length} match
        </small>
        <button
          type="button"
          disabled={!next.length}
          onClick={() => quickPick(next)}
        >
          Shortlist {next.length}
        </button>
      </div>
    </section>
  );
}
const QuickPicks = defineComponent({
  name: "QuickPicks",
  description: catalog.QuickPicks,
  props: binding(),
  component: function QuickPicks({ props }) {
    const { columns, visible, quickPick, undoPick, selected, limit, profile } =
      useDesk();
    const { setMetric } = useDesk();
    const field = columns(props.fields)[0];
    if (!field?.canRank) return null;
    const ranked = visible.flatMap((row) => {
      const raw = value(row, field.key);
      const score =
        typeof raw === "number"
          ? raw
          : typeof raw === "string"
            ? Date.parse(raw)
            : NaN;
      return Number.isFinite(score) ? [{ row, score }] : [];
    });
    const time = field.kind === "date" || field.kind === "offset";
    const duration = field.key === "seconds";
    return (
      <div className="quick-picks" role="group" aria-label="Quick shortlist">
        <label>
          <Sparkles size={16} /> Shortlist by
          <select
            aria-label="Shortlist measure"
            value={field.id}
            onChange={(e) => setMetric("ranking", e.target.value)}
          >
            {profile.fields
              .filter((f) => f.canRank)
              .map((f) => (
                <option key={f.id} value={f.id}>
                  {f.label}
                </option>
              ))}
          </select>
        </label>
        <div>
          {[1, -1].map((direction) => {
            const list = fit(
              [...ranked]
                .sort((a, b) => direction * (b.score - a.score))
                .map((x) => x.row),
              limit,
            ).slice(0, 3);
            const high = direction === 1;
            const label = time
              ? high
                ? "Latest"
                : "Earliest"
              : duration
                ? high
                  ? "Longest"
                  : "Shortest"
                : high
                  ? "Highest"
                  : "Lowest";
            const same =
              list.length === selected.length &&
              list.every((r, i) => r.id === selected[i].id);
            return (
              <button
                key={direction}
                disabled={!list.length}
                aria-pressed={same && list.length > 0}
                title={
                  "Replace shortlist with " +
                  label.toLowerCase() +
                  " " +
                  field.label
                }
                onClick={() => quickPick(list)}
              >
                {high ? <ArrowUp size={15} /> : <ArrowDown size={15} />}
                {label} {list.length || ""}
              </button>
            );
          })}
          {undoPick && (
            <button onClick={undoPick}>
              <Undo2 size={15} /> Undo picks
            </button>
          )}
        </div>
        <Cutoff field={field} ranked={ranked} key={field.id} />
        <span role="status" className="sr-only">
          {undoPick &&
            selected.length +
              " shortlisted. " +
              selected.map((s) => s.title).join(", ")}
        </span>
      </div>
    );
  },
});
const TimeBudget = defineComponent({
  name: "TimeBudget",
  description: catalog.TimeBudget,
  props: binding(),
  component: function TimeBudget() {
    const { limit, resize, selected, maxLimit } = useDesk();
    if (!limit) return null;
    return (
      <div className="budget">
        <div className="between">
          <strong>
            <Clock3 size={16} /> Time budget
          </strong>
          <b>{limit} min</b>
        </div>
        <input
          type="range"
          min={1}
          max={maxLimit}
          value={limit}
          aria-label="Time budget in minutes"
          onChange={(e) => resize(Number(e.target.value))}
        />
        <small aria-live="polite">
          {duration(seconds(selected))} selected · Drag to fit timed results
        </small>
      </div>
    );
  },
});
const Results = defineComponent({
  name: "Results",
  description: catalog.Results,
  props: binding(),
  component: function Results({ props }) {
    const { visible, columns } = useDesk();
    const fields = columns(props.fields).filter(
      (f) =>
        f.key !== "seconds" &&
        f.key !== "byline" &&
        !/^field:(?:id|uuid)$/i.test(f.key) &&
        !visible.some(
          (r) =>
            previewField(f.key, value(r, f.key)) && publicLink(value(r, f.key)),
        ),
    );
    return (
      <div className="result-list">
        {!visible.length && <Empty />}
        {visible.map((row) => (
          <div key={row.id} className="entry">
            <SelectRow row={row} />
            <div>
              <Source row={row} />
              {row.byline && <small>{row.byline}</small>}
              {fields.length > 0 && (
                <div className="pills">
                  {fields.map((f) => (
                    <span key={f.id}>
                      {f.label}{" "}
                      <b>
                        <DetailValue text={display(row, f)} />
                      </b>
                    </span>
                  ))}
                </div>
              )}
              <RecordFields row={row} />
            </div>
            {row.seconds && (
              <span className="duration">{duration(row.seconds)}</span>
            )}
          </div>
        ))}
      </div>
    );
  },
});
function Empty() {
  return <p className="empty">No matches for this filter.</p>;
}

function BatchPick({ rows }: { rows: Row[] }) {
  const { limit, quickPick } = useDesk();
  const picks = fit(rows, limit);
  return (
    <button
      type="button"
      className={workbench.batch}
      disabled={!picks.length}
      onClick={() => quickPick(picks)}
    >
      Shortlist {picks.length}
    </button>
  );
}
function DrillRows({ rows, fields }: { rows: Row[]; fields: Field[] }) {
  return (
    <div className={workbench.drill}>
      {rows.map((row) => (
        <div key={row.id}>
          <SelectRow row={row} />
          <div>
            <Source row={row} />
            {row.byline && <small>{row.byline}</small>}
            <div className="pills">
              {fields.map((f) => (
                <span key={f.id}>
                  {f.label}{" "}
                  <b>
                    <DetailValue text={display(row, f)} />
                  </b>
                </span>
              ))}
            </div>
            <RecordFields row={row} />
          </div>
        </div>
      ))}
    </div>
  );
}

const Groups = defineComponent({
  name: "Groups",
  description: catalog.Groups,
  props: binding(),
  component: function Groups({ props }) {
    const { columns, visible, fields, selected } = useDesk();
    const [field] = columns(props.fields);
    if (!visible.length) return <Empty />;
    const buckets = new Map<ReturnType<typeof value>, Row[]>();
    for (const row of visible) {
      const key = value(row, field.key);
      const bucket = buckets.get(key);
      if (bucket) bucket.push(row);
      else buckets.set(key, [row]);
    }
    const metrics = fields
      .filter((f) => f.canRank && f.id !== field.id)
      .slice(0, 2);
    const picked = new Set(selected);
    return (
      <div className={workbench.groups}>
        <strong>By {field.label}</strong>
        {[...buckets]
          .sort((a, b) => b[1].length - a[1].length)
          .map(([key, rows]) => {
            const share = rows.length / visible.length;
            return (
              <details key={JSON.stringify([typeof key, key])}>
                <summary>
                  <ChevronRight size={16} />
                  <span>{display(rows[0], field)}</span>
                  <span className={workbench.meter}>
                    <i style={{ width: share * 100 + "%" }} />
                  </span>
                  <b>{rows.length}</b>
                  <small>{Math.round(share * 100)}%</small>
                </summary>
                <div className={workbench.brushActions}>
                  <small>
                    {rows.filter((row) => picked.has(row)).length} selected
                  </small>
                  <BatchPick rows={rows} />
                </div>
                <DrillRows rows={rows} fields={metrics} />
              </details>
            );
          })}
      </div>
    );
  },
});

type Point = { x: number; y: number };
function axisPosition(n: number, low: number, high: number) {
  if (low === high) return 50;
  const scale = Math.max(Math.abs(low), Math.abs(high));
  return 5 + 90 * ((n / scale - low / scale) / (high / scale - low / scale));
}
function plotPoint(e: React.PointerEvent<HTMLDivElement>): Point {
  const box = e.currentTarget.getBoundingClientRect();
  const bound = (n: number) => Math.max(0, Math.min(100, n * 100));
  return {
    x: bound((e.clientX - box.left) / box.width),
    y: bound((e.clientY - box.top) / box.height),
  };
}
const Plot = defineComponent({
  name: "Plot",
  description: catalog.Plot,
  props: binding(),
  component: function Plot({ props }) {
    const { columns, visible, profile, selected, setAxes } = useDesk();
    const axes = columns(props.fields);
    const options = eligibleColumns(profile, "Plot");
    const [first, last] = axes;
    const [area, mark] = useState<[Point, Point]>();
    const [focus, inspect] = useState<string>();
    const [hover, highlight] = useState<string>();
    useEffect(() => {
      mark(undefined);
      inspect(undefined);
      highlight(undefined);
    }, [visible]);
    if (!visible.length) return <Empty />;
    const coordinates = axes.map((f) =>
      visible.map((row) => Number(value(row, f.key))),
    );
    const bounds = coordinates.map(
      (values) => [Math.min(...values), Math.max(...values)] as const,
    );
    const points = visible.map((row, i) => ({
      row,
      x: axisPosition(coordinates[0][i], ...bounds[0]),
      y: 100 - axisPosition(coordinates[1][i], ...bounds[1]),
    }));
    const spot = points.find((p) => p.row.id === focus);
    const preview = points.find((p) => p.row.id === hover) ?? spot;
    const left = area ? Math.min(area[0].x, area[1].x) : 0,
      top = area ? Math.min(area[0].y, area[1].y) : 0;
    const width = area ? Math.abs(area[0].x - area[1].x) : 100,
      height = area ? Math.abs(area[0].y - area[1].y) : 100;
    const inside = ({ x, y }: Point) =>
      spot
        ? spot.x === x && spot.y === y
        : x >= left && x <= left + width && y >= top && y <= top + height;
    const hits = points.filter(inside).map((p) => p.row);
    const picked = new Set(selected);
    const tick = (i: number, end: 0 | 1) =>
      display(visible[coordinates[i].indexOf(bounds[i][end])], axes[i]);
    return (
      <div className={workbench.plot}>
        <div className={workbench.axes}>
          {axes.map((f, i) => (
            <label key={i}>
              {i === 0 ? "Horizontal" : "Vertical"}
              <select
                value={f.id}
                onChange={(e) => {
                  const next = [first.id, last.id];
                  if (next[1 - i] === e.target.value) next[1 - i] = f.id;
                  next[i] = e.target.value;
                  setAxes(next);
                }}
              >
                {options.map((option) => (
                  <option key={option.id} value={option.id}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
          ))}
        </div>
        <div className={workbench.plotFrame}>
          <div aria-hidden className={workbench.vertical}>
            <span>{tick(1, 1)}</span>
            <span>{tick(1, 0)}</span>
          </div>
          <div
            className={workbench.scatter}
            role="group"
            aria-label="Select a point or drag across a region"
            onPointerDown={(e) => {
              if (
                e.button !== 0 ||
                !e.isPrimary ||
                (e.target as Element).closest("button")
              )
                return;
              e.currentTarget.setPointerCapture(e.pointerId);
              const p = plotPoint(e);
              inspect(undefined);
              mark([p, p]);
            }}
            onPointerMove={(e) => {
              if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
              const p = plotPoint(e);
              mark((prev) => (prev ? [prev[0], p] : undefined));
            }}
            onPointerCancel={() => mark(undefined)}
            onPointerUp={(e) => {
              if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
              e.currentTarget.releasePointerCapture(e.pointerId);
              if (width < 1 && height < 1) mark(undefined);
            }}
          >
            {area && (
              <div
                className={workbench.brush}
                style={{
                  left: left + "%",
                  top: top + "%",
                  width: width + "%",
                  height: height + "%",
                }}
              />
            )}
            {points.map((p) => {
              const description =
                p.row.title +
                " · " +
                axes.map((f) => f.label + " " + display(p.row, f)).join(" · ");
              return (
                <button
                  type="button"
                  key={p.row.id}
                  style={{ left: p.x + "%", top: p.y + "%" }}
                  onPointerEnter={() => highlight(p.row.id)}
                  onPointerLeave={() => highlight(undefined)}
                  onFocus={() => highlight(p.row.id)}
                  onBlur={() => highlight(undefined)}
                  aria-label={description}
                  aria-pressed={spot?.row === p.row}
                  data-selected={picked.has(p.row)}
                  data-dim={!inside(p)}
                  onClick={() => {
                    mark(undefined);
                    inspect(focus === p.row.id ? undefined : p.row.id);
                  }}
                />
              );
            })}
          </div>
          <div className={workbench.horizontal}>
            <span>{tick(0, 0)}</span>
            <span>{tick(0, 1)}</span>
          </div>
        </div>
        <div className={workbench.brushActions}>
          {preview && (
            <span className={workbench.pointName}>
              {preview.row.title} ·{" "}
              {axes.map((f) => display(preview.row, f)).join(" / ")}
            </span>
          )}
          {area || spot ? (
            <>
              <button
                className="plain"
                type="button"
                onClick={() => {
                  mark(undefined);
                  inspect(undefined);
                }}
              >
                Show all
              </button>
              <small aria-live="polite">{hits.length} in focus</small>
            </>
          ) : (
            !preview && <small>Tap a point or drag across a region</small>
          )}
          <BatchPick rows={hits} />
        </div>
        <DrillRows rows={hits} fields={axes} />
      </div>
    );
  },
});
const Compare = defineComponent({
  name: "Compare",
  description: catalog.Compare,
  props: binding(),
  component: function Compare({ props }) {
    const { visible, columns, setSort, sort, order } = useDesk();
    const [differences, show] = useState(false);
    const cols = columns(props.fields).filter(
      (f) =>
        !differences || new Set(visible.map((r) => value(r, f.key))).size > 1,
    );
    return (
      <div className="comparison">
        <div className="between">
          <strong>
            <Columns3 size={17} /> Compare {visible.length} records
          </strong>
          <label>
            <input
              type="checkbox"
              checked={differences}
              onChange={(e) => show(e.target.checked)}
            />{" "}
            Differences only
          </label>
        </div>
        {!visible.length ? (
          <Empty />
        ) : !cols.length ? (
          <p className="empty">All visible values match.</p>
        ) : (
          <div
            className="scroll"
            role="region"
            aria-label="Compare records"
            tabIndex={0}
          >
            <table>
              <thead>
                <tr>
                  <th scope="col">Pick</th>
                  <th scope="col">Result</th>
                  {cols.map((f) => {
                    const direction =
                      order?.field.id === f.id ? order.direction : undefined;
                    const next = nextRecordSort(f, sort);
                    const label = recordSortOptions(f).find(
                      (item) => item.id === next,
                    )?.label;
                    const Icon =
                      direction === "ascending"
                        ? ArrowUp
                        : direction === "descending"
                          ? ArrowDown
                          : ArrowUpDown;
                    return (
                      <th key={f.id} scope="col" aria-sort={direction}>
                        <button
                          type="button"
                          onClick={() => setSort(next)}
                          aria-pressed={!!direction}
                          title={
                            label ? "Sort by " + label : "Restore source order"
                          }
                        >
                          {f.label}
                          <Icon size={13} aria-hidden="true" />
                        </button>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                {visible.map((r) => (
                  <tr key={r.id}>
                    <td>
                      <SelectRow row={r} />
                    </td>
                    <td>
                      <Source row={r} />
                      <RecordFields row={r} />
                    </td>
                    {cols.map((f) => (
                      <td key={f.id} data-label={f.label}>
                        <DetailValue text={display(r, f)} />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    );
  },
});
const Bars = defineComponent({
  name: "Bars",
  description: catalog.Bars,
  props: binding(),
  component: function Bars({ props }) {
    const { visible, columns, fields, toggle, selected, limit } = useDesk();
    const { setMetric } = useDesk();
    const f = columns(props.fields)[0];
    if (!f) return null;
    const ranked = visible
      .flatMap((r) => {
        const n = value(r, f.key);
        return typeof n === "number" ? [{ r, n }] : [];
      })
      .sort((a, b) => b.n - a.n);
    const max = ranked[0]?.n || 1;
    return (
      <div className="bars">
        <div className="between">
          <strong>
            <ChartNoAxesColumn size={18} /> Ranking
          </strong>
          <select
            aria-label="Chart measure"
            value={f.id}
            onChange={(e) => setMetric("chart", e.target.value)}
          >
            {fields
              .filter((col) => col.canChart)
              .map((col) => (
                <option key={col.id} value={col.id}>
                  {col.label}
                </option>
              ))}
          </select>
        </div>
        {!ranked.length && <p>No numeric values in view.</p>}
        <div className="ranks">
          {ranked.map(({ r, n }) => (
            <button
              className="bar"
              key={r.id}
              aria-pressed={selected.includes(r)}
              disabled={
                !selected.includes(r) &&
                limit !== null &&
                (!r.seconds || seconds(selected) + r.seconds > limit * 60)
              }
              onClick={() => toggle(r)}
              title={r.title}
              aria-label={r.title + " · " + display(r, f) + " " + f.label}
            >
              <span>
                {selected.includes(r) && <Check aria-hidden size={12} />}{" "}
                {r.title}
              </span>
              <i>
                <i style={{ width: (100 * n) / max + "%" }} />
              </i>
              <b>{display(r, f)}</b>
            </button>
          ))}
        </div>
        <small>
          Choose a bar to change your shortlist. {ranked.length} of{" "}
          {visible.length} records have this measure.
        </small>
      </div>
    );
  },
});

const Timeline = defineComponent({
  name: "Timeline",
  description: catalog.Timeline,
  props: binding(),
  component: function Timeline({ props }) {
    const { visible, columns } = useDesk();
    const field = columns(props.fields)[0];
    if (!field) return null;
    return (
      <div className="timeline">
        {!visible.length ? (
          <Empty />
        ) : (
          <RecordTimeline
            key={field.id}
            rows={visible}
            field={field}
            renderRow={({ row, label }) => (
              <div className="entry" key={row.id}>
                <SelectRow row={row} />
                <div>
                  <small>{label}</small>
                  <Source row={row} />
                  <RecordFields row={row} />
                </div>
              </div>
            )}
          />
        )}
      </div>
    );
  },
});

function TextCell({ row, field }: { row: Row; field: Field }) {
  const { edit } = useDesk();
  const text = value(row, field.key);
  if (typeof text !== "string") return <span>—</span>;
  return (
    <textarea
      key={text}
      aria-label={field.label + " for record " + row.id}
      rows={2}
      defaultValue={text}
      maxLength={2000}
      onBlur={(e) => {
        if (!e.target.value.trim()) e.target.value = text;
        else edit(row.id, field.key, e.target.value);
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.currentTarget.value = text;
          e.currentTarget.blur();
        }
        if (e.key === "Enter" && !e.shiftKey) {
          e.preventDefault();
          e.currentTarget.blur();
        }
      }}
    />
  );
}
const Editor = defineComponent({
  name: "Editor",
  description: catalog.Editor,
  props: binding(),
  component: function Editor({ props }) {
    const { visible, columns } = useDesk();
    const cols = columns(props.fields);
    return (
      <div className="editor">
        <strong>
          <PencilLine size={17} /> Edit your copy
        </strong>
        <small>Enter to save · Esc to cancel · Edits apply to CSV only</small>
        {!visible.length && <Empty />}
        {visible.map((r) => (
          <div key={r.id} className="entry">
            <SelectRow row={r} />
            <div>
              {!cols.some((c) => c.key === "title") && <Source row={r} />}
              {cols.map((f) => (
                <label key={f.id}>
                  {f.label}
                  <TextCell field={f} row={r} />
                </label>
              ))}
            </div>
          </div>
        ))}
      </div>
    );
  },
});

const SelectionTools = createContext<React.ReactNode>(null);
const Shortlist = defineComponent({
  name: "Shortlist",
  description: "Order and export the selected records.",
  props: z.object({}),
  component: function Shortlist() {
    const {
      shortlistId,
      undoPick,
      program,
      selected,
      move,
      toggle,
      pick,
      limit,
      visible,
      message,
    } = useDesk();
    const trigger = useTriggerAction();
    const [showAll, expand] = useState(false);
    const selectionTools = useContext(SelectionTools);
    return (
      <>
        <section className={workbench.exportBar} id={shortlistId}>
          <div className="between">
            <h3>Shortlist ({selected.length})</h3>
            <button
              className="plain"
              onClick={() => pick(selected.length ? [] : fit(visible, limit))}
            >
              {selected.length ? "Clear" : limit ? "Auto-fit" : "Add visible"}
            </button>
          </div>
          {undoPick && !program.includes("QuickPicks(") && (
            <button type="button" className="plain" onClick={undoPick}>
              <Undo2 size={15} />
              Undo picks
            </button>
          )}
          {!selected.length && (
            <p>
              Use + to add a result{limit ? " that fits your time budget" : ""}.
            </p>
          )}
          {selected.length > 5 && (
            <button
              type="button"
              className="plain"
              aria-expanded={showAll}
              onClick={() => expand(!showAll)}
            >
              {showAll ? "Show fewer" : "Show all " + selected.length}
            </button>
          )}
          <button
            className="primary"
            disabled={!selected.length}
            onClick={() =>
              trigger("Export selected", undefined, { type: "Export" })
            }
          >
            <Download size={17} /> Export CSV
          </button>
          {message && <small role="status">{message}</small>}
        </section>
        {selectionTools}
        <aside aria-label="Selected records" hidden={!selected.length}>
          <div className="shortlist-items">
            {(showAll ? selected : selected.slice(0, 5)).map((r, i) => (
              <div className="queued" key={r.id}>
                <div>
                  {r.url ? (
                    <a href={r.url} target="_blank" rel="noopener noreferrer">
                      <span>
                        {i + 1}. {r.title}
                      </span>
                    </a>
                  ) : (
                    <span>
                      {i + 1}. {r.title}
                    </span>
                  )}
                </div>
                <button
                  aria-label={"Move item " + (i + 1) + " up"}
                  className="icon"
                  disabled={i === 0}
                  onClick={() => move(i, i - 1)}
                >
                  <ArrowUp size={15} />
                </button>
                <button
                  aria-label={"Move item " + (i + 1) + " down"}
                  className="icon"
                  disabled={i === selected.length - 1}
                  onClick={() => {
                    if (i === 4) expand(true);
                    move(i, i + 1);
                  }}
                >
                  <ArrowDown size={15} />
                </button>
                <button
                  aria-label={"Drop item " + (i + 1)}
                  className="icon"
                  onClick={() => toggle(r)}
                >
                  <X size={15} />
                </button>
              </div>
            ))}
          </div>
        </aside>
      </>
    );
  },
});

function RecordDetail({ row }: { row: Row }) {
  const { fields, download, selected, message } = useDesk();
  const [copied, mark] = useState("");
  async function copy(field: Field) {
    try {
      await navigator.clipboard.writeText(String(value(row, field.key)));
      mark(field.id);
    } catch {
      mark("error");
    }
  }
  return (
    <section className={workbench.detail} aria-label="Record details">
      <div className={workbench.detailHeader}>
        <div className={workbench.detailTitle}>
          <SelectRow row={row} />
          <h3>
            <Source row={row} />
          </h3>
        </div>
        {selected.length > 0 && (
          <button type="button" onClick={download}>
            <Download size={15} />
            Export CSV
          </button>
        )}
      </div>
      <dl>
        {fields
          .filter((f) => value(row, f.key) != null)
          .map((f) => (
            <div key={f.id}>
              <dt>{f.label}</dt>
              <dd>
                <DetailValue text={display(row, f)} />
              </dd>
              <button
                type="button"
                aria-label={"Copy " + f.label}
                onClick={() => void copy(f)}
              >
                {copied === f.id ? <Check size={15} /> : <Copy size={15} />}
              </button>
            </div>
          ))}
      </dl>
      <small role="status">
        {copied === "error"
          ? "Select the value to copy it manually."
          : copied
            ? "Copied"
            : message}
      </small>
    </section>
  );
}

const Workspace = defineComponent({
  name: "Workspace",
  description: "Compose the filters, optional budget, results and shortlist.",
  props: z.object({ children: z.array(z.any()) }),
  component: function Workspace({ props }) {
    const render = useRenderNode();
    const {
      program,
      visible,
      rows,
      filter,
      group,
      onlyPicked,
      filterInput,
      setFilter,
      setGroup,
      setOnlyPicked,
    } = useDesk();
    // The validated flat program defines each real control; presentation only
    // groups those nodes, without changing their bindings or available actions.
    const blocks = Array.from(
      program.matchAll(/([A-Za-z]+)\((?:"f\d+(?:,f\d+)*")?\)/g),
      ([, name]) => name,
    );
    const heading = useId();
    if (blocks.length !== props.children.length)
      return <div className="desk">{render(props.children)}</div>;
    const nodes = (names: string[]) =>
      props.children.filter((_, i) => names.includes(blocks[i]));
    if (
      rows.length === 1 &&
      blocks.includes("Results") &&
      !blocks.includes("TimeBudget") &&
      !filter &&
      !group &&
      !onlyPicked
    )
      return <RecordDetail row={rows[0]} />;
    const controls = nodes(["Filters", "Facet"]);
    const results = nodes(["Bars", ...primaryViews]);
    const selection = nodes(["TimeBudget", "QuickPicks"]);
    const shortlist = nodes(["Shortlist"]);
    const title = blocks.includes("Groups")
      ? "Explore groups"
      : blocks.includes("Plot")
        ? "Compare measures"
        : blocks.includes("Bars")
          ? "Ranked records"
          : blocks.includes("Timeline")
            ? "Timeline"
            : blocks.includes("Compare")
              ? "Compare records"
              : blocks.includes("Editor")
                ? "Working copy"
                : "Results";
    return (
      <div className={"desk " + workbench.layout}>
        <section className={workbench.canvas} aria-labelledby={heading}>
          <div className={workbench.canvasHead}>
            <div>
              <h3 id={heading}>{title}</h3>
            </div>
            <div className={workbench.counts}>
              <small aria-live="polite">
                {visible.length === rows.length
                  ? rows.length + (rows.length === 1 ? " record" : " records")
                  : visible.length + " of " + rows.length + " records"}
              </small>
              {(filter.trim() || group || onlyPicked) && (
                <button
                  type="button"
                  onClick={() => {
                    setFilter("");
                    setGroup("");
                    setOnlyPicked(false);
                    filterInput.current?.focus();
                  }}
                >
                  Clear filters
                </button>
              )}
            </div>
          </div>
          <div className={workbench.filters}>{render(controls)}</div>
          <div className={workbench.results}>{render(results)}</div>
        </section>
        <section className={workbench.rail} aria-label="Selection and export">
          <SelectionTools.Provider
            value={
              selection.length ? (
                <div className={workbench.selectionTools}>
                  {render(selection)}
                </div>
              ) : null
            }
          >
            {render(shortlist)}
          </SelectionTools.Provider>
        </section>
      </div>
    );
  },
});
const library = createLibrary({
  components: [
    Workspace,
    Filters,
    Facet,
    QuickPicks,
    Bars,
    Groups,
    Plot,
    TimeBudget,
    Results,
    Compare,
    Timeline,
    Editor,
    Shortlist,
  ],
  root: "Workspace",
});

function ViewSettings({
  display,
  apply,
  disabled,
}: {
  display: Display;
  apply: (next: Display) => void;
  disabled: boolean;
}) {
  const { profile: p } = useDesk();
  const { main, facet, ranking } = display;
  const limits = rules(p);
  const options = eligibleColumns(p, main);
  const selected = display.columns.filter((id) =>
    options.some((f) => f.id === id),
  );
  const { min, max } = limits[main];
  const groups = p.fields.filter((f) => f.canGroup);
  const measures = limits.QuickPicks.keys;
  const title = {
    Results: "Details",
    Compare: "Columns",
    Editor: "Editable fields",
    Timeline: "Time axis",
    Groups: "Group by",
    Plot: "Axes",
  }[main];
  if (options.length <= min && !groups.length && !measures.length) return null;
  return (
    <details className="view-settings">
      <summary>
        <SlidersHorizontal size={15} />
        Customize view
      </summary>
      <div>
        {main !== "Plot" && options.length > min && (
          <div role="group" aria-label={title}>
            <strong>
              {title}{" "}
              {max > 1 && (
                <small>
                  {selected.length} / {max}
                </small>
              )}
            </strong>
            {options.map((f) => {
              const chosen = selected.includes(f.id);
              const locked = chosen
                ? selected.length <= min
                : max > 1 && selected.length >= max;
              return (
                <button
                  type="button"
                  key={f.id}
                  aria-pressed={chosen}
                  disabled={disabled || locked}
                  onClick={() => {
                    const columns = chosen
                      ? selected.filter((x) => x !== f.id)
                      : max === 1
                        ? [f.id]
                        : [...selected, f.id];
                    apply({ ...display, columns });
                  }}
                >
                  {chosen && <Check size={14} />}
                  {f.label}
                </button>
              );
            })}
          </div>
        )}
        {!!groups.length && (
          <div role="group" aria-label="Filter by">
            <strong>Filter by</strong>
            {groups.map((f) => (
              <button
                type="button"
                key={f.id}
                aria-pressed={facet === f.id}
                disabled={disabled}
                onClick={() =>
                  apply({
                    ...display,
                    facet: facet === f.id ? undefined : f.id,
                  })
                }
              >
                {facet === f.id && <Check size={14} />}
                {f.label}
              </button>
            ))}
          </div>
        )}
        {!!measures.length && (
          <div>
            <strong>Shortlist</strong>
            <button
              type="button"
              aria-pressed={!!ranking}
              disabled={disabled}
              onClick={() =>
                apply({
                  ...display,
                  ranking: ranking
                    ? undefined
                    : ([display.chart, ...selected].find(
                        (id) => id && measures.includes(id),
                      ) ?? measures[0]),
                })
              }
            >
              {ranking && <Check size={14} />}Quick picks
            </button>
          </div>
        )}
      </div>
    </details>
  );
}
function Redesign({
  result,
  onView,
}: {
  result: Result;
  onView: (view: View) => void;
}) {
  const { profile: p, changeView, undo, canUndo, limit } = useDesk();
  const [request, setRequest] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [history, setHistory] = useState<View[]>([]);

  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);
  const ruleset = rules(p);
  const modes = [
    { name: "Results", title: "List", Icon: List },
    { name: "Compare", title: "Compare", Icon: Columns3 },
    { name: "Bars", title: "Chart", Icon: ChartNoAxesColumn },
    { name: "Timeline", title: "Timeline", Icon: History },
    { name: "Groups", title: "Groups", Icon: Layers },
    { name: "Plot", title: "Plot", Icon: ChartScatter },
    { name: "Editor", title: "Edit", Icon: PencilLine },
  ] as const;
  function show(view: View) {
    setHistory((h) => [
      ...h.slice(-9),
      {
        program: result.program,
        minutes: limit,
        adapted: result.adapted,
        repaired: result.repaired,
      },
    ]);
    changeView(view.minutes, view.program);
    onView(view);
    setError("");
  }
  const display = displayOptions(result.program);
  function apply(next: Display) {
    const view = localView(p, next, limit);
    if (view.program !== result.program) show(view);
  }
  function switchTo(mode: (typeof modes)[number]["name"]) {
    if (mode !== current) apply(changeMode(p, display, mode));
  }
  async function redesign() {
    if (pending || request.trim().length < 3) return;
    const c = new AbortController();
    controller.current = c;
    setPending(true);
    setError("");
    try {
      const res = await fetch("/api/workspace", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: c.signal,
        body: JSON.stringify({
          action: "view",
          token: result.viewToken,
          goal: request,
          previous: result.program,
        }),
      });
      const data = await res.json();
      if (c.signal.aborted) return;
      if (!res.ok) {
        setError(data.error);
        return;
      }
      const checked = validateView(data.program, p, data.minutes);
      show({ ...checked, repaired: data.repaired });
      setRequest("");
    } catch {
      if (!c.signal.aborted)
        setError("Couldn’t generate that view. Your workspace is still here.");
    } finally {
      if (controller.current === c) setPending(false);
    }
  }
  const current = result.program.includes("Bars(")
    ? "Bars"
    : modes.find((m) => result.program.includes(m.name + "("))?.name;
  const segments = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const group = segments.current!;
    function place() {
      const active = group.querySelector<HTMLButtonElement>(
        'button[aria-pressed="true"]',
      );
      if (!active || !active.offsetWidth) {
        group.removeAttribute("data-ready");
        return;
      }
      const {
        offsetLeft: x,
        offsetTop: y,
        offsetWidth: w,
        offsetHeight: h,
      } = active;
      for (const [name, value] of Object.entries({ x, y, w, h }))
        group.style.setProperty("--pill-" + name, value + "px");
      group.dataset.ready = "";
    }
    place();
    const observer = new ResizeObserver(place);
    observer.observe(group);
    for (const button of group.children) observer.observe(button);
    return () => observer.disconnect();
  }, [current]);
  return (
    <section
      className={"workbench " + workbench.workbench}
      aria-label="Change workspace"
    >
      <div className={"between " + workbench.modesRow}>
        <div
          ref={segments}
          className="modes"
          role="group"
          aria-label="Local views"
        >
          {modes
            .filter((m) => ruleset[m.name].keys.length >= ruleset[m.name].min)
            .map(({ name, title, Icon }) => (
              <button
                key={name}
                disabled={pending}
                aria-pressed={current === name}
                onClick={() => switchTo(name)}
              >
                <Icon size={16} />
                {title}
              </button>
            ))}
        </div>
        <div className="undos">
          {canUndo && (
            <button onClick={undo}>
              <Undo2 size={15} /> Undo edit
            </button>
          )}
          {history.length > 0 && (
            <button
              disabled={pending}
              onClick={() => {
                const view = history[history.length - 1];
                setHistory(history.slice(0, -1));
                changeView(view.minutes, view.program);
                onView({
                  program: view.program,
                  minutes: view.minutes,
                  repaired: view.repaired,
                  adapted: view.adapted,
                });

                setError("");
              }}
            >
              <History size={15} /> Previous view
            </button>
          )}
        </div>
      </div>
      <div className={workbench.adjustments}>
        <ViewSettings display={display} apply={apply} disabled={pending} />
        {result.viewToken && (
          <details className={workbench.reworkPanel}>
            <summary>
              <Sparkles size={14} />
              Describe a view
            </summary>
            <div
              className="rework"
              role="group"
              aria-label="Generate a new view"
            >
              <Sparkles size={19} />
              <input
                value={request}
                onChange={(e) => setRequest(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.nativeEvent.isComposing)
                    void redesign();
                }}
                maxLength={350}
                aria-label="Describe a different view"
                placeholder="Describe a new view…"
              />
              {pending ? (
                <button
                  onClick={() => {
                    controller.current?.abort();
                    setPending(false);
                  }}
                >
                  Cancel
                </button>
              ) : (
                <button disabled={request.trim().length < 3} onClick={redesign}>
                  Update view <ArrowRight size={16} />
                </button>
              )}
            </div>
          </details>
        )}
        <SourceDownload result={result} />
      </div>
      {pending && (
        <small role="status">OpenUI is arranging your results…</small>
      )}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
    </section>
  );
}
export function Desk({
  capture,
  continuation,
  prioritizeNext,
  result,
  onView,
}: {
  result: Result;
  onView: (view: View) => void;
  capture: React.Ref<() => DeskState>;
  prioritizeNext: boolean;
  continuation: (selection: Row[]) => React.ReactNode;
}) {
  const state = useDeskState(result, onView);
  useImperativeHandle(capture, () => state.snapshot);
  return (
    <Context.Provider value={state}>
      {prioritizeNext && continuation(state.selected)}
      <div className={workbench.surface}>
        <Redesign result={result} onView={onView} />
        {!(
          state.rows.length === 1 &&
          displayOptions(result.program).main === "Results" &&
          !result.program.includes("TimeBudget(") &&
          !state.filter &&
          !state.group &&
          !state.onlyPicked
        ) && (
          <a className="jump" href={"#" + state.shortlistId}>
            View shortlist ({state.selected.length}) <ArrowDown size={15} />
          </a>
        )}
        <Renderer
          key={result.program}
          response={result.program}
          library={library}
          isStreaming={false}
          onAction={(event) => {
            if (event.type === "Export") state.download();
          }}
        />
      </div>
      {!prioritizeNext && continuation(state.selected)}
    </Context.Provider>
  );
}
