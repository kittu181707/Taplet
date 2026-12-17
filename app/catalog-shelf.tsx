import { useEffect, useState } from "react";
import { ArrowUpRight, ChevronLeft, ChevronRight } from "lucide-react";
import { post } from "./use-flow";
import { ToolPrint } from "./tool-print";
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
  const matches = items.filter((t) => !current || t.category === current);
  return (
    <section className="catalog-shelf" aria-label="Browse tools">
      <div className="between">
        <h3>Categories</h3>
        <div className="category-scroll">
          {[-1, 1].map((dir) => (
            <button
              type="button"
              key={dir}
              className="icon"
              aria-label={dir < 0 ? "Previous categories" : "More categories"}
              onClick={(event) => {
                const bar = event.currentTarget
                  .closest(".catalog-shelf")
                  ?.querySelector(".categories");
                if (bar)
                  bar.scrollBy({
                    left: bar.clientWidth * dir * 0.75,
                    behavior: matchMedia("(prefers-reduced-motion: reduce)")
                      .matches
                      ? "instant"
                      : "smooth",
                  });
              }}
            >
              {dir < 0 ? <ChevronLeft size={16} /> : <ChevronRight size={16} />}
            </button>
          ))}
        </div>
      </div>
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
        {matches.map((t) => (
          <button
            type="button"
            key={t.name}
            onClick={() => search(t.name)}
            aria-label={"Search for " + t.name}
          >
            <ToolPrint tool={t} palette={categories.indexOf(t.category)} />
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
