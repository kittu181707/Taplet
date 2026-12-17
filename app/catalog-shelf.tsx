import { useEffect, useState } from "react";
import { ArrowUpRight } from "lucide-react";
import { post } from "./use-flow";
import { ToolPrint, subject } from "./tool-print";
import { cachedTools, preloadTools, type Preview } from "./catalog-cache";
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
      <div className="categories" role="group" aria-label="Categories">
        {["", ...categories].map((c) => (
          <button
            key={c}
            type="button"
            aria-pressed={current === c}
            onClick={() => select(c)}
          >
            {c || "All"}
          </button>
        ))}
      </div>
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
