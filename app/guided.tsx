import "./discovery.css";
import { ToolSearchArt } from "./tool-search-art";
import { CatalogShelf } from "./catalog-shelf";
import { moveCard } from "./cards";
import { AppMark } from "./lazy-icons";
import { resolveIcon } from "@/lib/dock-icon";

import {
  Minus,
  ArrowLeft,
  ChevronsUpDown,
  Search,
  ArrowUpRight,
  Check,
  Timer,
} from "lucide-react";
import { lazy, useEffect, useLayoutEffect, useRef, useState } from "react";
import { dollars, type Guide } from "@/lib/workspace";
import { Inputs } from "./library";
import { pendingForms, post, Rejected, type useFlow } from "./use-flow";
// Warm only static code on intent. Drafts stay on the device until submit.
export function warmWorkspace() {
  void import("./art").catch(() => {});
  void import("./studio").catch(() => {});
}

// Reveal the keyboard focus target and its controls together.
const StudioForm = lazy(async () => ({
  default: (await import("./studio")).StudioForm,
}));

type FocusIntent = {
  target: "heading" | "query" | "fields";
  from?: Element | null;
};

export function GuidedSearch({
  flow,
  minimize,
  selected,
}: {
  flow: ReturnType<typeof useFlow>;
  minimize: () => void;
  selected: (option?: Guide["options"][number]) => void;
}) {
  const task = flow.guide!;
  const [query, setQuery] = useState(() => {
    const request = task.task ?? flow.goal;
    return task.query ?? (request.length <= 120 ? request : "");
  });
  const [pending, setPending] = useState(false);
  const currentSearch = useRef<AbortController | null>(null);
  const [guide, setGuide] = useState<Guide | undefined>(task.tools);
  const [key, pick] = useState("");
  const pendingCard = useRef<HTMLButtonElement | null>(null);
  const [waiting, waitFor] = useState("");
  const designs = guide && pendingForms.get(guide);
  useEffect(() => {
    if (!designs) return;
    let current = true;
    void designs.then((final) => {
      if (!current) return;
      waitFor("");
      setGuide(final);
      if (!final)
        setError(
          "The connection was interrupted. Search again to refresh the tools.",
        );
    });
    return () => {
      current = false;
    };
  }, [designs]);
  const [error, setError] = useState("");
  const heading = useRef<HTMLHeadingElement>(null);
  const fieldsHeading = useRef<HTMLHeadingElement>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  // A guide only mounts after an explicit task or catalog navigation. Parked
  // workspaces keep this tree mounted, so reopening one does not run this again.
  const focusIntent = useRef<FocusIntent | undefined>({
    target:
      task.direct && !task.shared && !task.tools?.options.length
        ? "query"
        : "heading",
  });
  useLayoutEffect(() => {
    const intent = focusIntent.current;
    focusIntent.current = undefined;
    if (!intent || !document.hasFocus()) return;
    const focused = document.activeElement;
    if (focused !== document.body && focused !== intent.from) return;
    // A touch keyboard would cover the recommendations on arrival.
    if (intent.target === "query" && matchMedia("(pointer: coarse)").matches)
      return;
    const target =
      intent.target === "query"
        ? searchInput.current
        : intent.target === "fields"
          ? fieldsHeading.current
          : heading.current;
    if (target && !target.closest("[hidden], [inert]")) target.focus();
  });
  useEffect(
    () => () => {
      currentSearch.current?.abort();
      currentSearch.current = null;
    },
    [],
  );
  const active = guide?.options.find((o) => o.key === key);
  const setup = active?.studio ?? active?.form;
  useEffect(() => {
    if (guide?.options.length) warmWorkspace();
  }, [guide]);
  function cancelSearch() {
    const cancelled = currentSearch.current;
    currentSearch.current = null;
    cancelled?.abort();
    focusIntent.current = undefined;
    setPending(false);
  }
  useEffect(() => {
    if (task.shared)
      void search(task.shared.source, "all", task.shared.provider);
  }, [task.shared]);
  async function search(
    requested = query.trim(),
    mode = flow.budget,
    provider?: string,
  ) {
    if (currentSearch.current || requested.length < 2) return;
    const handle = new AbortController();
    currentSearch.current = handle;
    const from = document.activeElement;
    warmWorkspace();
    pendingCard.current = null;
    waitFor("");
    setPending(true);
    setError("");
    flow.setError("");
    if (key) selected();
    pick("");
    setGuide(undefined);
    try {
      const origin =
        task.action === "next"
          ? { parent: flow.steps[task.before - 1].quote.id, row: task.row }
          : undefined;
      let results = await post<Guide>(
        { action: "guide", query: requested, budget: mode, origin },
        handle.signal,
      );
      if (provider && pendingForms.has(results)) {
        const full = await pendingForms.get(results);
        if (!full) throw new Error("Interrupted search");
        results = full;
      }
      if (currentSearch.current !== handle) return;
      if (results.options.length)
        focusIntent.current = { target: "heading", from };
      // A shared card deliberately selects one public tool. Only open a
      // unique live match, keeping the new user's controls and quote fresh.
      if (provider && !results.unverified) {
        const exact = results.options.filter(
          (o) =>
            !o.prepared &&
            o.name === requested &&
            (o.provider ?? o.studio?.provider) === provider,
        );
        if (
          exact.length === 1 &&
          (exact[0].studio?.fields ?? exact[0].parameters).length
        ) {
          const option = exact[0];
          pick(option.key);
          selected(option);
          focusIntent.current = {
            target: option.studio || option.form ? "heading" : "fields",
            from,
          };
        }
      }
      setGuide(results);
    } catch (e) {
      if (currentSearch.current === handle)
        setError(
          e instanceof Rejected
            ? e.message
            : "Couldn't reach the tool catalog. Try searching again.",
        );
    } finally {
      if (currentSearch.current === handle) {
        currentSearch.current = null;
        setPending(false);
      }
    }
  }
  const priceFilter = (
    <div className="result-filter">
      <span className="price-filter">
        <input
          type="checkbox"
          aria-label="Free tools only"
          checked={flow.budget === "free"}
          disabled={pending || query.trim().length < 2}
          onChange={(e) => {
            const next = e.target.checked ? "free" : "all";
            flow.setBudget(next);
            if (guide) void search(query.trim(), next);
          }}
        />
        <span aria-hidden>Free tools only</span>
      </span>
    </div>
  );
  const actions = (
    <div className="tool-actions">
      {setup && (
        <button
          type="button"
          className="subtle"
          aria-label="Minimize window"
          title="Minimize window"
          onClick={minimize}
        >
          <Minus size={15} />
        </button>
      )}
      <button
        className="subtle"
        onClick={() => {
          cancelSearch();
          flow.stop();
        }}
      >
        <ArrowLeft size={14} /> Go back
      </button>
    </div>
  );
  const icon =
    active && setup ? resolveIcon(active.name, setup.icon) : undefined;
  return (
    <section
      data-tool-view={
        active ? "setup" : guide?.options.length ? "choices" : undefined
      }
      tabIndex={-1}
      className={
        "panel guided" +
        (icon
          ? " instrument"
          : task.direct && !guide?.options.length
            ? " picker catalog-page"
            : " picker")
      }
      style={
        icon ? ({ "--app-color": icon.base } as React.CSSProperties) : undefined
      }
    >
      {active && setup && icon ? (
        <div className="tool-header">
          <AppMark design={icon} title={active.name} />
          <div>
            <h2 ref={heading} tabIndex={-1}>
              {active.name}
            </h2>
            <p>{active.provider ?? setup.provider}</p>
          </div>
          <button
            type="button"
            className="change-input"
            onClick={() => {
              focusIntent.current = {
                target: "heading",
                from: document.activeElement,
              };
              pick("");
              selected();
            }}
          >
            <ChevronsUpDown size={14} />
            Change tool
          </button>
          {actions}
        </div>
      ) : (
        <>
          <div className="between">
            <span className="eyebrow">
              {flow.budget === "free"
                ? "Monid · Free tools only"
                : "Monid · Live catalog"}
            </span>
            {actions}
          </div>
          <div className="catalog-heading">
            <h2 ref={heading} tabIndex={-1}>
              {guide?.options.length ? "Choose a tool" : "Find a tool"}
            </h2>
            <p>
              {guide?.options.length
                ? guide.options.length === 1
                  ? "One match found. Select it to continue."
                  : "Compare rates and select a tool to continue."
                : "Search by task, format, or provider."}
            </p>
          </div>
        </>
      )}
      {!setup && (
        <>
          {!task.direct && query !== (task.task ?? flow.goal) && (
            <div className="catalog-intent">
              <span>Original request</span>
              <p>{task.task ?? flow.goal}</p>
            </div>
          )}
          <form
            className="catalog-search"
            onSubmit={(e) => {
              e.preventDefault();
              void search();
            }}
          >
            <Search size={17} aria-hidden="true" />
            <input
              ref={searchInput}
              onFocus={warmWorkspace}
              aria-label="Tool search"
              placeholder="Tool or provider"
              value={query}
              maxLength={120}
              onChange={(e) => {
                cancelSearch();
                setQuery(e.target.value);
                if (!e.target.value.trim()) flow.setBudget("all");
                setError("");
                setGuide(undefined);
                if (key) selected();
                pick("");
              }}
            />
            <button
              className="primary"
              aria-disabled={pending || undefined}
              disabled={query.trim().length < 2}
            >
              {pending ? "Searching…" : "Find tools"}
            </button>
          </form>
          {task.direct && !query.trim() && !guide && !pending && (
            <CatalogShelf
              search={(value) => {
                setQuery(value);
                void search(value, "all");
              }}
            />
          )}
          {(guide || flow.budget === "free") && !active && priceFilter}
          {pending && (
            <div className="catalog-status catalog-pending">
              <ToolSearchArt />
              <span role="status">Searching the Monid catalog.</span>
              <button
                type="button"
                className="subtle"
                onClick={() => {
                  cancelSearch();
                  searchInput.current?.focus();
                }}
              >
                Cancel search
              </button>
            </div>
          )}
          {error && (
            <p className="catalog-status" role="alert">
              {error}
            </p>
          )}
          {guide?.unverified && (
            <p className="catalog-status" role="status">
              {guide.options.length
                ? "Catalog suggestions only. We couldn't check which tool fits this task."
                : "We couldn't check which tool fits this task. Try another search."}
            </p>
          )}
          {guide && !guide.unverified && !guide.options.length && (
            <p className="catalog-status" role="status">
              No compatible {flow.budget === "free" ? "free " : ""}tools found.
              Try naming the input and result, like PDF to text.
            </p>
          )}
          <div className="choices">
            {guide?.options
              .filter((o) => !active || o.key === key)
              .map((o, i) => {
                const design = resolveIcon(
                  o.provider ?? o.studio?.provider ?? o.name,
                  o.studio?.icon ?? o.form?.icon,
                );
                const rate =
                  o.rate ??
                  o.studio?.rate ??
                  (o.price === 0 ? "Free" : dollars(o.price) + " per run");
                return (
                  <button
                    type="button"
                    key={o.key}
                    className="option match-card"
                    style={{ "--match": design.base } as React.CSSProperties}
                    aria-pressed={key === o.key}
                    aria-busy={waiting === o.key || undefined}
                    onClick={async (event) => {
                      const card = event.currentTarget;
                      if (designs) {
                        if (waiting === o.key) return;
                        pendingCard.current = card;
                        waitFor(o.key);
                        const final = await designs;
                        const confirmed = final?.options.find(
                          (item) => item.key === o.key,
                        );
                        if (
                          !card.isConnected ||
                          !confirmed ||
                          card.closest("[hidden]") ||
                          card !== pendingCard.current
                        )
                          return;
                        pendingCard.current = null;
                        setGuide(final);
                        o = confirmed;
                      }
                      if (o.prepared) {
                        flow.review(o.prepared, true);
                        return;
                      }
                      if (
                        !(o.studio?.fields ?? o.parameters).length &&
                        !guide.fields
                      ) {
                        void flow.guided({
                          query: o.query ?? query,
                          key: o.key,
                          input: {},
                          studio: o.studio && {
                            provider: o.studio.provider,
                            endpoint: o.studio.endpoint,
                            presentation: {
                              featured: [],
                              expanded: [],
                              icon: o.studio.icon,
                              remaining: o.studio.remaining,
                            },
                          },
                        });
                        return;
                      }
                      const from = document.activeElement;
                      const choose = () => {
                        focusIntent.current = {
                          target:
                            active || o.studio || o.form ? "heading" : "fields",
                          from,
                        };
                        pick(active ? "" : o.key);
                        selected(active ? undefined : o);
                        flow.setError("");
                      };
                      if (o.studio || o.form)
                        moveCard(choose, card.querySelector(".app-mark"));
                      else choose();
                    }}
                  >
                    <AppMark design={design} title={o.name} />
                    <span className="match-body">
                      <span className="match-source">
                        {o.provider ?? o.studio?.provider ?? "Monid"}
                        {!i &&
                          !active &&
                          !guide.unverified &&
                          guide.options.length > 1 && <em>Top match</em>}
                        {o.medianMs !== undefined && o.medianMs > 0 && (
                          <span title="Median run time">
                            <Timer size={11} />{" "}
                            {o.medianMs < 1000
                              ? Math.round(o.medianMs) + " ms"
                              : (o.medianMs / 1000).toFixed(1) + " s"}
                          </span>
                        )}
                      </span>
                      <strong>{o.name}</strong>
                      <small>
                        {waiting === o.key
                          ? "Preparing controls…"
                          : active
                            ? "Change tool"
                            : o.summary}
                      </small>
                    </span>
                    <span className="match-rate">{rate}</span>
                    <span className="match-next" aria-hidden="true">
                      {active ? (
                        <Check size={17} />
                      ) : (
                        <ArrowUpRight size={17} />
                      )}
                    </span>
                  </button>
                );
              })}
          </div>
        </>
      )}
      {active && setup ? (
        <StudioForm
          key={key}
          studio={setup}
          request={task.direct ? query : (task.task ?? flow.goal)}
          onReview={(input) =>
            flow.guided({
              query: active.query ?? query,
              key,
              input,
              studio: active.studio && {
                provider: active.studio!.provider,
                endpoint: active.studio!.endpoint,
                presentation: {
                  remaining: active.studio!.remaining,
                  layout: active.studio!.layout,
                  lead: active.studio!.lead,
                  icon: active.studio!.icon,
                  featured: active.studio!.fields.flatMap((f, i) =>
                    f.featured ? [i] : [],
                  ),
                  expanded: active.studio!.fields.flatMap((f, i) =>
                    f.expanded ? [i] : [],
                  ),
                },
              },
            })
          }
        />
      ) : (
        active && (
          <div key={key} className="guided-fields">
            <h3 ref={fieldsHeading} tabIndex={-1}>
              Set your inputs
            </h3>
            {guide?.fields && (
              <p>Connect one or more fields from your selected record.</p>
            )}
            <Inputs
              quote={{ parameters: active.parameters, input: {} }}
              request={task.direct ? query : (task.task ?? flow.goal)}
              refs={guide?.fields}
              onReview={(input) =>
                flow.guided({ query: active.query ?? query, key, input })
              }
            />
          </div>
        )
      )}
    </section>
  );
}
