import { useEffect, type RefObject, useState } from "react";
import { ArrowUpRight, Check, ReceiptText, X } from "lucide-react";
import { dollars, type Quote, type Result } from "@/lib/workspace";
import { isReportedCost } from "./job-receipt";

// Store only the receipt, never request contents, outputs, tokens or URLs.
// A status retry replaces the same row. Opening a saved result is not a run.
type LogEntry = Pick<Quote, "id" | "source" | "price"> & {
  at: number;
  cost?: number | null;
  phase: "waiting" | "done" | "failed";
};
export function useReceipts() {
  const [entries, setEntries] = useState<LogEntry[]>([]);
  function record(quote: Quote, phase: LogEntry["phase"], result?: Result) {
    const { id, source, price } = quote;
    const at = Date.now();
    setEntries((list) => {
      const old = list.find((entry) => entry.id === id);
      const entry = {
        id,
        source,
        price,
        at: old?.at ?? at,
        phase,
        cost: result?.cost,
      };
      return old
        ? list.map((e) => (e.id === id ? entry : e))
        : [entry, ...list];
    });
  }
  return { entries, record };
}

export function useTapFeedback() {
  const [supported, enable] = useState(false);
  const [haptics, toggle] = useState(true);
  useEffect(() => {
    enable(
      typeof navigator.vibrate === "function" && navigator.maxTouchPoints > 0,
    );
    try {
      toggle(localStorage.getItem("taplet-haptics") !== "off");
    } catch {}
  }, []);
  useEffect(() => {
    if (!supported || !haptics) return;
    const quiet = matchMedia("(prefers-reduced-motion: reduce)");
    function press(event: MouseEvent) {
      if (
        !event.isTrusted ||
        quiet.matches ||
        !("pointerType" in event) ||
        event.pointerType !== "touch"
      )
        return;
      const target = event.target;
      if (
        !(target instanceof Element) ||
        !target.closest("button:enabled, summary, input[type=checkbox]:enabled")
      )
        return;
      try {
        navigator.vibrate(8);
      } catch {
        /* A visual press works without the vibration API. */
      }
    }
    document.addEventListener("click", press, true);
    return () => document.removeEventListener("click", press, true);
  }, [supported, haptics]);
  return {
    supported,
    haptics,
    setHaptics(value: boolean) {
      toggle(value);
      try {
        localStorage.setItem("taplet-haptics", value ? "on" : "off");
      } catch {}
    },
  };
}

export function Dashboard({
  entries,
  search,
  saved,
  disabled,
  log,
  dictate,
  compose,
}: {
  entries: LogEntry[];
  search: () => void;
  saved: () => void;
  disabled: boolean;
  log: RefObject<HTMLDialogElement | null>;
  dictate: () => void;
  compose: () => void;
}) {
  const [filter, choose] = useState<"All" | "Charged" | "Free">("All");
  const confirmed = entries.filter((e) => isReportedCost(e.cost));
  const sum = confirmed.reduce(
    (total, e) => total + Math.round(e.cost! * 1e6),
    0,
  );
  const shown = entries.filter(
    (e) =>
      filter === "All" ||
      (filter === "Free" ? e.cost === 0 : isReportedCost(e.cost) && e.cost > 0),
  );
  const actions = [
    ["Voice input", "voice", dictate],
    ["Explore tools", "search", search],
    ["Describe a task", "create", compose],
    ["Open library", "shelf", saved],
    ["View receipts", "log", () => log.current?.showModal()],
  ] as const;
  return (
    <>
      <section className="workspace-actions" aria-label="Quick actions">
        {actions.map(([name, kind, open]) => (
          <button
            type="button"
            className={"action-card " + kind}
            key={kind}
            disabled={disabled}
            onClick={open}
            aria-haspopup={
              kind === "shelf" || kind === "log" ? "dialog" : undefined
            }
          >
            <span>
              {name}
              <ArrowUpRight size={15} aria-hidden />
            </span>
          </button>
        ))}
      </section>
      <dialog
        className="run-log"
        ref={log}
        aria-label="Run history"
        onClose={() => choose("All")}
      >
        <div className="between">
          <h2>Run history</h2>
          <button
            type="button"
            className="icon"
            aria-label="Close run history"
            onClick={() => log.current?.close()}
          >
            <X size={18} />
          </button>
        </div>
        {!entries.length ? (
          <div className="log-empty">
            <ReceiptText size={36} aria-hidden />
            <h3>No runs this session</h3>
            <p>
              After you approve a tool, its price and reported charge will
              appear here.
            </p>
            <button
              type="button"
              className="subtle"
              onClick={() => {
                log.current?.close();
                document
                  .querySelector<HTMLTextAreaElement>(
                    "[data-front] .composer textarea",
                  )
                  ?.focus();
              }}
            >
              Start a task
            </button>
          </div>
        ) : (
          <>
            <div className="log-totals">
              <span>
                Runs<b>{entries.length}</b>
              </span>
              <span>
                Confirmed charges
                <b>
                  {confirmed.length && Number.isSafeInteger(sum)
                    ? dollars(sum / 1e6)
                    : "—"}
                </b>
              </span>
            </div>
            {entries.length > confirmed.length && (
              <p role="status">
                {entries.length - confirmed.length} unconfirmed · excluded from
                charges
              </p>
            )}
            <div
              className="recent-filters"
              role="group"
              aria-label="Filter receipts"
            >
              {(["All", "Charged", "Free"] as const).map((label) => (
                <button
                  key={label}
                  type="button"
                  aria-pressed={filter === label}
                  onClick={() => choose(label)}
                >
                  {label}
                </button>
              ))}
            </div>
            <ul key={filter}>
              {shown.map((e) => (
                <li key={e.id}>
                  <ReceiptText size={18} aria-hidden />
                  <span>
                    <b>{e.source}</b>
                    <small>
                      {new Date(e.at).toLocaleTimeString([], {
                        hour: "2-digit",
                        minute: "2-digit",
                      })}{" "}
                      · Approved max {dollars(e.price)}
                    </small>
                  </span>
                  <span>
                    {isReportedCost(e.cost) ? (
                      e.cost === 0 ? (
                        <>
                          <Check size={13} />
                          Free
                        </>
                      ) : (
                        dollars(e.cost)
                      )
                    ) : e.phase === "waiting" ? (
                      "Pending"
                    ) : (
                      "Unconfirmed"
                    )}
                    {e.phase === "failed" && <small>Run failed</small>}
                  </span>
                </li>
              ))}
              {!shown.length && <li>No matching runs</li>}
            </ul>
          </>
        )}
        <small>
          Session history clears on refresh. Saved apps keep their receipts.
        </small>
      </dialog>
    </>
  );
}
