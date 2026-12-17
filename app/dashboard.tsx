import { useEffect, useRef, useState } from "react";
import { Check, ReceiptText, X, RotateCw } from "lucide-react";
import { dollars, type Quote, type Result } from "@/lib/workspace";
import { post } from "./use-flow";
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
    if (price || result?.cost) {
      balance = undefined;
      pending = undefined;
      if (phase !== "waiting") warmBalance();
    }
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

// Display only. Approval and funding always consult the server independently.
let balance: { value: number; at: number } | undefined;
let pending: Promise<number | null> | undefined;
export function readBalance(force = false) {
  if (pending) return pending;
  if (!force && balance && Date.now() - balance.at < 15_000)
    return Promise.resolve(balance.value);
  const request: Promise<number | null> = post<{ available: number }>({
    action: "usage",
  })
    .then(({ available }) => {
      if (!isReportedCost(available)) return null;
      if (pending === request) balance = { value: available, at: Date.now() };
      return available;
    })
    .catch(() => null)
    .finally(() => {
      if (pending === request) pending = undefined;
    });
  pending = request;
  return request;
}
export function warmBalance() {
  void readBalance();
}

export function Account({
  entries,
  home,
  close,
  feedback,
}: {
  entries: LogEntry[];
  home: boolean;
  close: () => void;
  feedback: ReturnType<typeof useTapFeedback>;
}) {
  const log = useRef<HTMLDialogElement>(null);
  const [refresh, reload] = useState(0);
  const [available, setAvailable] = useState<number | null | undefined>(() =>
    balance && Date.now() - balance.at < 60_000 ? balance.value : undefined,
  );
  const [updating, setUpdating] = useState(true);
  useEffect(() => {
    log.current?.showModal();
  }, []);
  useEffect(() => {
    let current = true;
    setUpdating(true);
    readBalance(refresh > 0).then((value) => {
      if (current) {
        setAvailable(value);
        setUpdating(false);
      }
    });
    return () => {
      current = false;
    };
  }, [refresh, entries]);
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
  return (
    <dialog className="run-log" ref={log} aria-label="Account" onClose={close}>
      <div className="between">
        <h2>Account</h2>
        <button
          type="button"
          className="icon"
          aria-label="Close account"
          onClick={() => log.current?.close()}
        >
          <X size={18} />
        </button>
      </div>
      <div className="log-totals">
        <span>
          Session runs<b>{entries.length}</b>
        </span>
        <span>
          Spent this session
          <b>
            {(!entries.length || confirmed.length) && Number.isSafeInteger(sum)
              ? dollars(sum / 1e6)
              : "—"}
          </b>
        </span>
        <span>
          Shared balance
          <b role="status">
            {available === undefined
              ? "…"
              : available === null
                ? "Unavailable"
                : dollars(available)}
          </b>
        </span>
      </div>
      <div className="between wallet-note">
        <small>All demo users share the Monid wallet.</small>
        <button
          type="button"
          className="icon"
          aria-label="Refresh balance"
          onClick={() => reload((n) => n + 1)}
          disabled={updating}
        >
          <RotateCw className={updating ? "spin" : undefined} size={15} />
        </button>
      </div>

      {!entries.length ? (
        <div className="log-empty">
          <ReceiptText size={36} aria-hidden />
          <h3>No runs this session</h3>
          <p>
            After you approve a tool, its price and reported charge will appear
            here.
          </p>
          {home && (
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
          )}
        </div>
      ) : (
        <>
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
      {feedback.supported && (
        <label className="touch-setting">
          Touch feedback
          <input
            type="checkbox"
            checked={feedback.haptics}
            onChange={(e) => feedback.setHaptics(e.target.checked)}
          />
        </label>
      )}
    </dialog>
  );
}
