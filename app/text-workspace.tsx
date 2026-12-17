"use client";

import { useState, useEffect, useRef } from "react";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Check,
  ChevronRight,
} from "lucide-react";
import { textView, type TextView, type Sheet } from "@/lib/text-workspace";

type Apply = (text: string) => void;
function SheetView({ sheet, apply }: { sheet: Sheet; apply?: Apply }) {
  const [sort, order] = useState({ index: -1, direction: 1 });
  const [query, search] = useState("");
  const [picked, pick] = useState<number[]>([]);
  const [filter, choose] = useState<{ index: number; value: string }>();
  const { cells, headings } = sheet;
  const facets = headings.flatMap((heading, i) => {
    const values = [...new Set(cells.map((row) => row[i]))];
    return values.length > 1 &&
      values.length <= 10 &&
      values.length < cells.length &&
      values.every((v) => v.length <= 48)
      ? [{ heading, i, values }]
      : [];
  });
  const needle = query.trim().toLowerCase();
  const visible = cells
    .map((_, i) => i)
    .filter(
      (i) =>
        (!filter || cells[i][filter.index] === filter.value) &&
        (!needle ||
          cells[i].some((cell) => cell.toLowerCase().includes(needle))),
    );
  if (sort.index >= 0) {
    const numeric = visible.every((i) =>
      /^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(cells[i][sort.index]),
    );
    const collator = new Intl.Collator(undefined, {
      numeric: true,
      sensitivity: "base",
    });
    visible.sort((a, b) => {
      const x = cells[a][sort.index],
        y = cells[b][sort.index];
      return (
        sort.direction *
        (numeric ? Number(x) - Number(y) : collator.compare(x, y))
      );
    });
  }
  const chosen = visible.filter((i) => picked.includes(i));
  const next = picked.length ? chosen : visible;
  const unchanged =
    next.length === cells.length && next.every((n, i) => n === i);
  return (
    <section className="text-sheet" aria-label="Table workspace">
      <div className="sheet-bar">
        <input
          type="search"
          placeholder="Filter rows"
          aria-label="Filter table rows"
          value={query}
          onChange={(e) => {
            search(e.target.value);
            pick([]);
          }}
        />
        {!!facets.length && (
          <select
            aria-label="Filter by value"
            value={filter ? JSON.stringify(filter) : ""}
            onChange={(e) => {
              choose(e.target.value ? JSON.parse(e.target.value) : undefined);
              pick([]);
            }}
          >
            <option value="">All values</option>
            {facets.map((f) => (
              <optgroup key={f.i} label={f.heading}>
                {f.values.map((v) => (
                  <option
                    key={v}
                    value={JSON.stringify({ index: f.i, value: v })}
                  >
                    {v || "Blank"}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        )}
      </div>
      <div className="sheet-scroll" tabIndex={0}>
        <table>
          <thead>
            <tr>
              {apply && (
                <th scope="col">
                  <input
                    type="checkbox"
                    aria-label="Select visible rows"
                    checked={
                      !!visible.length && chosen.length === visible.length
                    }
                    disabled={!visible.length}
                    onChange={(e) => pick(e.target.checked ? visible : [])}
                  />
                </th>
              )}
              {headings.map((h, i) => {
                const active = sort.index === i;
                const Icon = active
                  ? sort.direction === 1
                    ? ArrowUp
                    : ArrowDown
                  : ArrowUpDown;
                return (
                  <th
                    key={i}
                    scope="col"
                    aria-sort={
                      active
                        ? sort.direction === 1
                          ? "ascending"
                          : "descending"
                        : "none"
                    }
                  >
                    <button
                      type="button"
                      onClick={() =>
                        order({
                          index: i,
                          direction: active ? -sort.direction : 1,
                        })
                      }
                    >
                      {h}
                      <Icon size={14} />
                    </button>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {visible.map((i) => (
              <tr key={i} data-picked={picked.includes(i)}>
                {apply && (
                  <td>
                    <input
                      type="checkbox"
                      aria-label={"Select row " + (i + 1)}
                      checked={picked.includes(i)}
                      onChange={(e) =>
                        pick(
                          e.target.checked
                            ? [...picked, i]
                            : picked.filter((n) => n !== i),
                        )
                      }
                    />
                  </td>
                )}
                {cells[i].map((v, k) => (
                  <td key={k}>{v}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="sheet-bar">
        <small role="status">
          {visible.length} of {cells.length} rows
        </small>
        {apply && (
          <button
            type="button"
            disabled={!next.length || unchanged}
            onClick={() => apply(sheet.keep(next))}
          >
            {next.length === cells.length
              ? "Apply order"
              : "Keep " + next.length + (next.length === 1 ? " row" : " rows")}
          </button>
        )}
      </div>
    </section>
  );
}

export function TextWorkspace({
  view,
  apply,
}: {
  view: TextView;
  apply: Apply;
}) {
  const [picked, pick] = useState<number[]>([]);
  const [remaining, filter] = useState(false);
  if (view.kind === "RowTable") return <SheetView sheet={view} apply={apply} />;
  const { items } = view;
  const outline = view.kind === "Outline";
  const checklist = items.every((item) => item.done !== undefined);
  const total = items.filter((item) => item.done).length;
  return (
    <section
      className="text-collection"
      aria-label={
        outline
          ? "Document outline"
          : checklist
            ? "Checklist"
            : "List workspace"
      }
    >
      <div className="sheet-bar">
        {checklist ? (
          <>
            <small role="status">
              {total} of {items.length} complete
            </small>
            <progress
              max={items.length}
              value={total}
              aria-label="Completion"
            />
            <button
              type="button"
              aria-pressed={remaining}
              onClick={() => filter(!remaining)}
            >
              Remaining
            </button>
          </>
        ) : (
          <>
            <small>
              {picked.length} of {items.length} selected
            </small>
            <button
              type="button"
              disabled={!picked.length || picked.length === items.length}
              onClick={() =>
                apply(view.keep([...picked].sort((a, b) => a - b)))
              }
            >
              Keep selected
            </button>
          </>
        )}
      </div>
      <div className="collection-lines">
        {items.map((item, i) => {
          if (remaining && item.done) return null;
          const active = checklist ? item.done : picked.includes(i);
          const control = (
            <button
              type="button"
              aria-pressed={active}
              aria-label={outline ? "Select " + item.title : undefined}
              onClick={() => {
                if (checklist) apply(view.toggle(i));
                else
                  pick(active ? picked.filter((n) => n !== i) : [...picked, i]);
              }}
            >
              <span>{active && <Check size={14} />}</span>
              {!outline && item.title}
            </button>
          );
          return (
            <div key={i}>
              {control}
              {outline && (
                <details>
                  <summary>
                    <ChevronRight size={15} />
                    {item.title}
                  </summary>
                  <p>{item.body}</p>
                </details>
              )}
            </div>
          );
        })}
        {remaining && total === items.length && (
          <small>All items complete</small>
        )}
      </div>
    </section>
  );
}

// Fetch only after a preview request, without exposing credentials or following redirects.
async function readPreview(source: string, signal: AbortSignal) {
  const res = await fetch(source, {
    signal,
    credentials: "omit",
    redirect: "error",
    referrerPolicy: "no-referrer",
  });
  if (!res.ok || !res.body) throw Error();
  const reader = res.body.getReader();
  const decode = new TextDecoder("utf-8", { fatal: true });
  let size = 0,
    text = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) return text + decode.decode();
      size += value.length;
      if (size > 32000) throw Error();
      text += decode.decode(value, { stream: true });
    }
  } finally {
    await reader.cancel();
  }
}
export function DocumentPreview({
  source,
  mime,
}: {
  source: File | string;
  mime?: string;
}) {
  const [content, show] = useState<string>();
  const [busy, wait] = useState(false);
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);
  const local = typeof source !== "string";
  if (local ? source.size > 32000 : !source.startsWith("https://")) return null;
  const path = local ? source.name : (URL.parse(source)?.pathname ?? "");
  if (!(
    /^text\/(plain|markdown|csv|tab-separated-values)\b/i.test(
      local ? source.type : (mime ?? ""),
    ) || /\.(csv|tsv|txt|md)$/i.test(path)
  ))
    return null;
  const table = content && textView(content);
  return (
    <details
      className="document-preview"
      onToggle={async (e) => {
        if (!e.currentTarget.open) {
          request.current?.abort();
          request.current = null;
          wait(false);
          return;
        }
        if (busy || content !== undefined) return;
        const controller = new AbortController();
        request.current = controller;
        const timer = setTimeout(() => controller.abort(), 10000);
        wait(true);
        try {
          const text = local
            ? await source.text()
            : await readPreview(source, controller.signal);
          if (request.current === controller) show(text);
        } catch {
          if (request.current === controller) show("");
        } finally {
          clearTimeout(timer);
          if (request.current === controller) {
            request.current = null;
            wait(false);
          }
        }
      }}
    >
      <summary>Preview file</summary>
      {busy ? (
        <small>Reading…</small>
      ) : table && table.kind === "RowTable" ? (
        <SheetView sheet={table} />
      ) : content ? (
        <pre>{content}</pre>
      ) : (
        <small>
          Preview unavailable. Supports small text files up to 32 KB.
        </small>
      )}
    </details>
  );
}
