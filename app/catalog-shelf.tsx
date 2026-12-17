import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ArrowUpRight, ChevronDown } from "lucide-react";
import { post } from "./use-flow";
import { ToolPrint, subject } from "./tool-print";
import { cachedTools, preloadTools, type Preview } from "./catalog-cache";

function CategoryRow({
  categories,
  current,
  select,
}: {
  categories: string[];
  current: string;
  select: (category: string) => void;
}) {
  const row = useRef<HTMLDivElement>(null);
  const measure = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(1);
  const labels = ["", ...categories];
  const more = (
    <>
      More <ChevronDown size={15} aria-hidden />
    </>
  );

  useLayoutEffect(() => {
    const track = row.current!;
    const ruler = measure.current!;
    // Measure the live labels in the same font as the chips. Reserve space
    // for the picker only when the full set won't fit.
    function fit() {
      const available = track.getBoundingClientRect().width;
      const chips = Array.from(ruler.children);
      const picker = chips.pop()!;
      const start = ruler.getBoundingClientRect().left;
      const ends = chips.map(
        (chip) => chip.getBoundingClientRect().right - start,
      );
      const reserve =
        picker.getBoundingClientRect().right - start - ends[ends.length - 1];
      const count =
        ends[ends.length - 1] <= available
          ? ends.length
          : ends.filter((end) => end + reserve <= available).length;
      setVisible(Math.max(1, count));
    }
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(track);
    observer.observe(ruler);
    return () => observer.disconnect();
  }, [categories]);

  const overflow = labels.slice(visible);
  const secondary = overflow.includes(current);
  return (
    <div className="categories" role="group" aria-label="Categories" ref={row}>
      <div className="category-measure" aria-hidden>
        <div ref={measure}>
          {labels.map((label) => (
            <span className="category-chip" key={label}>
              {label || "All"}
            </span>
          ))}
          <span className="category-chip">{more}</span>
        </div>
      </div>
      {labels.slice(0, visible).map((label) => (
        <button
          key={label}
          type="button"
          className="category-chip"
          aria-pressed={current === label}
          onClick={() => select(label)}
        >
          {label || "All"}
        </button>
      ))}
      {overflow.length > 0 && (
        <label
          className="category-chip category-more"
          data-selected={secondary}
        >
          {more}
          <select
            aria-label="More categories"
            value={secondary ? current : ""}
            onChange={(event) => select(event.target.value)}
          >
            <option value="" disabled hidden>
              More categories
            </option>
            {overflow.map((label) => (
              <option key={label} value={label}>
                {label}
              </option>
            ))}
          </select>
        </label>
      )}
    </div>
  );
}

export function CatalogShelf({ search }: { search: (value: string) => void }) {
  const [items, show] = useState(cachedTools);
  const [category, select] = useState("");
  const [attempt, retry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    if (attempt) show(undefined);
    preloadTools()
      .then((rows) => {
        if (controller.signal.aborted || rows.length) return rows;
        return post<Preview[]>({ action: "browse" }, controller.signal);
      })
      .then((rows) => {
        if (!controller.signal.aborted)
          show(rows.length ? rows : (cachedTools() ?? []));
      })
      .catch(() => {
        if (!controller.signal.aborted) show(cachedTools() ?? []);
      });
    return () => controller.abort();
  }, [attempt]);
  if (!items)
    return (
      <div role="status" className="catalog-placeholder">
        Loading tools from Monid…
      </div>
    );
  if (!items.length)
    return (
      <div className="between catalog-status">
        <span role="status">
          Recommendations unavailable. You can still search.
        </span>
        <button
          type="button"
          className="subtle"
          onClick={() => retry((n) => n + 1)}
        >
          Retry
        </button>
      </div>
    );
  const categories = [...new Set(items.map((t) => t.category))];
  const current = categories.includes(category) ? category : "";
  // Allocate different treatments before filtering so switching tabs never
  // changes an illustration.
  const counts = new Map<string, number>();
  const matches = items
    .map((tool, index) => {
      const key = subject(tool);
      const variant = counts.get(key) ?? 0;
      counts.set(key, variant + 1);
      return { tool, index, variant };
    })
    .filter(({ tool }) => !current || tool.category === current);
  return (
    <section className="catalog-shelf" aria-label="Browse tools">
      <h3>Categories</h3>
      <CategoryRow categories={categories} current={current} select={select} />
      <h3>{current || "Recommended tools"}</h3>
      <div className="recommendations" key={current}>
        {matches.map(({ tool: t, index, variant }) => (
          <button
            type="button"
            key={t.name}
            onClick={() => search(t.name)}
            aria-label={"Search for " + t.name}
          >
            <ToolPrint tool={t} index={index} variant={variant} />
            <span>
              <small>{t.category}</small>
              <strong>{t.name}</strong>
              <span className="provider">{t.provider}</span>
            </span>
            <ArrowUpRight size={16} />
          </button>
        ))}
      </div>
    </section>
  );
}
