"use client";
import {
  createLibrary,
  defineComponent,
  Renderer,
  useRenderNode,
  useTriggerAction,
} from "@openuidev/react-lang";
import { useState, createContext, useContext } from "react";
import { z } from "zod";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpRight,
  Check,
  Clock3,
  Download,
  Plus,
  X,
} from "lucide-react";
import { csv, fit, seconds, type Result, type Row } from "@/lib/workspace";

const duration = (s: number) =>
  [Math.floor(s / 3600) || null, Math.floor(s / 60) % 60, Math.floor(s % 60)]
    .filter((x) => x !== null)
    .map((n, i) => (i === 0 ? String(n) : String(n).padStart(2, "0")))
    .join(":");
const number = (x: number | undefined) =>
  x === undefined ? "—" : x.toLocaleString();
const metrics = ["views", "likes", "comments"] as const;

function useDeskState(result: Result, initial: number | null) {
  const timed = result.program.includes("TimeBudget()");
  const [limit, setLimit] = useState(timed ? (initial ?? 20) : null);
  const [filter, setFilter] = useState("");
  const [sort, setSort] = useState("");
  const [selected, setSelected] = useState(() => fit(result.rows, limit));
  const [message, setMessage] = useState("");
  const fields = metrics.filter((m) =>
    result.rows.some((r) => r[m] !== undefined),
  );
  const attributes = [
    ...new Set(result.rows.flatMap((r) => Object.keys(r.fields ?? {}))),
  ].filter((key) => result.rows.some((row) => row.fields?.[key] !== undefined));
  const visible = result.rows.filter((r) =>
    [r.title, r.byline, ...Object.values(r.fields ?? {})]
      .join(" ")
      .toLowerCase()
      .includes(filter.trim().toLowerCase()),
  );
  if (sort === "seconds")
    visible.sort((a, b) => (a.seconds ?? Infinity) - (b.seconds ?? Infinity));
  for (const key of fields)
    if (sort === key)
      visible.sort((a, b) => (b[key] ?? -Infinity) - (a[key] ?? -Infinity));
  if (sort.startsWith("attr:")) {
    const key = sort.slice(5);
    visible.sort((a, b) =>
      String(a.fields?.[key] ?? "").localeCompare(
        String(b.fields?.[key] ?? ""),
        undefined,
        { numeric: true },
      ),
    );
  }
  function toggle(row: Row) {
    setMessage("");
    setSelected((current) =>
      current.includes(row)
        ? current.filter((r) => r !== row)
        : [...current, row],
    );
  }
  function resize(value: number) {
    setMessage("");
    setLimit(value);
    setSelected(fit(visible, value));
  }
  function move(i: number, j: number) {
    const next = selected.slice();
    [next[i], next[j]] = [next[j], next[i]];
    setSelected(next);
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
  return {
    visible,
    selected,
    filter,
    setFilter,
    sort,
    setSort,
    limit,
    maxLimit: Math.max(120, initial ?? 0),
    resize,
    toggle,
    move,
    download,
    message,
    fields,
    attributes,
    pick: (rows: Row[]) => {
      setSelected(rows);
      setMessage("");
    },
    hasDuration: result.rows.some((r) => r.seconds),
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
function Source({ row }: { row: Row }) {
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
            <dd>{String(value)}</dd>
          </div>
        ))}
      </dl>
    </details>
  );
}

const Filters = defineComponent({
  name: "Filters",
  description: "Find and sort rows by available fields.",
  props: z.object({}),
  component: function Filters() {
    const {
      filter,
      setFilter,
      sort,
      setSort,
      fields,
      attributes,
      hasDuration,
    } = useDesk();
    return (
      <div className="filters">
        <input
          type="search"
          aria-label="Filter results"
          value={filter}
          placeholder="Filter results…"
          onChange={(e) => setFilter(e.target.value)}
        />
        <select
          aria-label="Sort results"
          value={sort}
          onChange={(e) => setSort(e.target.value)}
        >
          <option value="">Relevance</option>
          {hasDuration && <option value="seconds">Shortest first</option>}
          {fields.map((m) => (
            <option key={m} value={m}>
              Most {m}
            </option>
          ))}
          {attributes.map((k) => (
            <option key={k} value={"attr:" + k}>
              Sort by {k}
            </option>
          ))}
        </select>
      </div>
    );
  },
});
const TimeBudget = defineComponent({
  name: "TimeBudget",
  description: "Fit the selection into a time limit using actual durations.",
  props: z.object({}),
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
          {duration(seconds(selected))} selected · Adjust to refill from visible
          results. Unknown durations are skipped.
        </small>
      </div>
    );
  },
});
const Results = defineComponent({
  name: "Results",
  description:
    "List source links, descriptions and duration with selection toggles.",
  props: z.object({}),
  component: function Results() {
    const { visible, fields } = useDesk();
    return (
      <div>
        {!visible.length && <p>No matches for this filter.</p>}
        {visible.map((row) => (
          <div key={row.id} className="entry">
            <SelectRow row={row} />
            <div>
              <Source row={row} />
              <small>
                {[
                  row.byline,
                  ...fields
                    .filter((k) => row[k] !== undefined)
                    .map((k) => number(row[k]) + " " + k),
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </small>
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
const Compare = defineComponent({
  name: "Compare",
  description: "Compare observed metrics across records in a table.",
  props: z.object({}),
  component: function Compare() {
    const { visible, fields, attributes } = useDesk();
    const columns = attributes.slice(0, Math.max(0, 5 - fields.length));
    if (!visible.length) return <p>No matches for this filter.</p>;
    return (
      <div className="scroll">
        <table>
          <thead>
            <tr>
              <th>Pick</th>
              <th>Result</th>
              {fields.map((key) => (
                <th key={key}>{key}</th>
              ))}
              {columns.map((k) => (
                <th key={k}>{k}</th>
              ))}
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
                  <small>{r.byline}</small>
                  <RecordFields row={r} />
                </td>
                {fields.map((k) => (
                  <td key={k}>{number(r[k])}</td>
                ))}
                {columns.map((k) => (
                  <td key={k}>{String(r.fields?.[k] ?? "—")}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  },
});
const Shortlist = defineComponent({
  name: "Shortlist",
  description: "Order and export the selected records.",
  props: z.object({}),
  component: function Shortlist() {
    const { selected, move, toggle, pick, limit, visible, message } = useDesk();
    const trigger = useTriggerAction();
    return (
      <aside id="shortlist">
        <div className="between">
          <h3>Shortlist ({selected.length})</h3>
          <button
            className="plain"
            onClick={() => pick(selected.length ? [] : fit(visible, limit))}
          >
            {selected.length ? "Clear" : limit ? "Auto-fit" : "Add visible"}
          </button>
        </div>
        {!selected.length && (
          <p>
            Use + to add a result{limit ? " that fits your time budget" : ""}.
          </p>
        )}
        {selected.map((r, i) => (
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
              onClick={() => move(i, i + 1)}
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
        <button
          className="primary"
          disabled={!selected.length}
          onClick={() =>
            trigger("Export selected", undefined, { type: "Export" })
          }
        >
          <Download size={17} /> Export CSV
        </button>
        <small role="status">{message}</small>
      </aside>
    );
  },
});
const Workspace = defineComponent({
  name: "Workspace",
  description: "Compose the filters, optional budget, results and shortlist.",
  props: z.object({ children: z.array(z.any()) }),
  component: function Workspace({ props }) {
    const render = useRenderNode();
    return <div className="desk">{render(props.children)}</div>;
  },
});
const library = createLibrary({
  components: [Workspace, Filters, TimeBudget, Results, Compare, Shortlist],
  root: "Workspace",
});

export function Desk({
  result,
  minutes,
}: {
  result: Result;
  minutes: number | null;
}) {
  const state = useDeskState(result, minutes);
  return (
    <Context.Provider value={state}>
      {result.adapted && <p>Using a simplified results view.</p>}
      <a className="jump" href="#shortlist">
        View shortlist ({state.selected.length}) <ArrowDown size={15} />
      </a>
      <Renderer
        response={result.program}
        library={library}
        isStreaming={false}
        onAction={(event) => {
          if (event.type === "Export") state.download();
        }}
      />
    </Context.Provider>
  );
}
