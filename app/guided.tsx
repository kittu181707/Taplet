import { AppMark } from "./art";
import { resolveIcon } from "@/lib/dock-icon";
import { StudioForm } from "./studio";
import {
  Minus,
  ArrowLeft,
  ChevronsUpDown,
  Search,
  ArrowUpRight,
  Check,
} from "lucide-react";
import { useState } from "react";
import { dollars, type Guide } from "@/lib/workspace";
import { Inputs } from "./library";
import { post, type useFlow } from "./use-flow";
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
  const [guide, setGuide] = useState<Guide | undefined>(task.tools);
  const [key, pick] = useState(
    !task.tools?.choose && task.tools?.options[0]?.studio
      ? task.tools.options[0].key
      : "",
  );
  const [error, setError] = useState("");
  const active = guide?.options.find((o) => o.key === key);
  async function search() {
    if (pending || query.trim().length < 2) return;
    setPending(true);
    setError("");
    flow.setError("");
    pick("");
    setGuide(undefined);
    try {
      const origin =
        task.action === "next"
          ? { parent: flow.steps[task.before - 1].quote.id, row: task.row }
          : undefined;
      setGuide(
        await post<Guide>({
          action: "guide",
          query,
          budget: flow.budget,
          origin,
        }),
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Search failed. Try again.");
    } finally {
      setPending(false);
    }
  }
  const icon = active?.studio
    ? resolveIcon(active.name, active.studio.icon)
    : undefined;
  return (
    <section
      tabIndex={-1}
      className={"panel guided" + (icon ? " instrument" : "")}
      style={
        icon ? ({ "--app-color": icon.base } as React.CSSProperties) : undefined
      }
    >
      <div className="between">
        <span className="eyebrow">
          {active?.studio
            ? "OpenUI · " + active.studio.provider
            : "Guided setup"}
        </span>
        <div className="tool-actions">
          {active?.studio && (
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
          <button className="subtle" onClick={flow.stop}>
            <ArrowLeft size={14} /> Go back
          </button>
        </div>
      </div>
      {active?.studio && icon ? (
        <div className="tool-header">
          <AppMark design={icon} />
          <div>
            <h2>{active.name}</h2>
            <p>{active.studio.rate}</p>
          </div>
          <button
            type="button"
            className="change-input"
            onClick={() => {
              pick("");
              selected();
            }}
          >
            <ChevronsUpDown size={14} />
            Change tool
          </button>
        </div>
      ) : (
        <>
          <h2>Choose a tool</h2>
          <p>Search Monid by source or action.</p>
        </>
      )}
      {!active?.studio && (
        <>
          {query !== (task.task ?? flow.goal) && (
            <blockquote>{task.task ?? flow.goal}</blockquote>
          )}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void search();
            }}
          >
            <Search size={17} aria-hidden="true" />
            <input
              aria-label="Tool search"
              placeholder="Operation or source name"
              value={query}
              maxLength={120}
              disabled={pending}
              onChange={(e) => {
                setQuery(e.target.value);
                setGuide(undefined);
                pick("");
              }}
            />
            <button
              className="primary"
              disabled={pending || query.trim().length < 2}
            >
              {pending ? "Searching…" : "Find tools"}
            </button>
          </form>
          {error && <p role="alert">{error}</p>}
          {guide && !guide.options.length && (
            <p role="status">
              No compatible tools found. Try a shorter description or another
              source.
            </p>
          )}
          {guide?.options
            .filter((o) => !active || o.key === key)
            .map((o) => (
              <button
                type="button"
                key={o.key}
                className="option"
                aria-pressed={key === o.key}
                onClick={() => {
                  pick(active ? "" : o.key);
                  selected(active ? undefined : o);
                  flow.setError("");
                }}
              >
                <span className="between">
                  <b>{o.name}</b>
                  <b>{o.studio?.rate ?? dollars(o.price)}</b>
                </span>
                <small>{active ? "Change tool" : o.summary}</small>
                {active ? <Check size={17} /> : <ArrowUpRight size={17} />}
              </button>
            ))}
        </>
      )}
      {active?.studio ? (
        <StudioForm
          key={key}
          studio={active.studio}
          onReview={(input) =>
            flow.guided({
              query,
              key,
              input,
              studio: {
                provider: active.studio!.provider,
                endpoint: active.studio!.endpoint,
                presentation: {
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
            <h3>Set your inputs</h3>
            {guide?.fields && (
              <p>Connect one or more fields from your selected record.</p>
            )}
            <Inputs
              quote={{ parameters: active.parameters, input: {} }}
              refs={guide?.fields}
              onReview={(input) => flow.guided({ query, key, input })}
            />
          </div>
        )
      )}
    </section>
  );
}
