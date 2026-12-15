"use client";
import { useRef, useState } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  ChevronDown,
  Clock3,
  CircleHelp,
  CircleAlert,
  Columns3,
  Flame,
  LoaderCircle,
  MessagesSquare,
  Search,
  ShieldCheck,
  X,
  Zap,
} from "lucide-react";
import type { Quote, Result } from "@/lib/workspace";
import { Bonfire } from "./art";
import { Desk } from "./desk";
import type { View } from "@/lib/layout";

const suggestions = [
  {
    Icon: Clock3,
    title: "Build a watchlist",
    goal: "Find Excel pivot table tutorials on YouTube that fit into 20 minutes.",
  },
  {
    Icon: MessagesSquare,
    title: "Find discussions",
    goal: "Make a shortlist of Reddit discussions about standing desks.",
  },
  {
    Icon: Columns3,
    title: "Compare videos",
    goal: "Compare views and likes on YouTube videos about baking sourdough.",
  },
];

function Evidence({ quote, result }: { quote: Quote; result?: Result }) {
  return (
    <details className="evidence">
      <summary>
        How this {result ? "ran" : "works"}
        <ChevronDown size={16} />
      </summary>
      <dl>
        <dt>Monid search</dt>
        <dd>{quote.attempts.join(" → ")}</dd>
        <dt>Discovery</dt>
        <dd>
          {quote.considered} candidates · {quote.inspected} inspected
        </dd>
        <dt>Selected</dt>
        <dd>
          {quote.provider}
          {quote.endpoint}
        </dd>
        <dt>Tool input</dt>
        <dd>
          <code>{JSON.stringify(quote.input)}</code>
        </dd>
        {quote.rejected.length > 0 && (
          <>
            <dt>Other matches</dt>
            <dd>
              {quote.rejected.map((r, i) => (
                <div key={i}>{r}</div>
              ))}
            </dd>
          </>
        )}
        <dt>Monid price</dt>
        <dd>{quote.price === 0 ? "$0.00" : "$" + quote.price} per call</dd>
        {result && (
          <>
            <dt>Monid charge</dt>
            <dd>
              {result.cost === null
                ? "Unreported"
                : "$" + result.cost.toFixed(2)}
            </dd>
            <dt>Retrieved</dt>
            <dd>{new Date(result.fetchedAt).toLocaleString()}</dd>
            <dt>OpenUI Lang</dt>
            <dd>
              <code>{result.program}</code>
            </dd>
          </>
        )}
      </dl>
    </details>
  );
}

export default function Home() {
  const [goal, setGoal] = useState("");
  const [quote, setQuote] = useState<Quote>();
  const [result, setResult] = useState<Result>();
  const [budget, setBudget] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const input = useRef<HTMLTextAreaElement>(null);
  const help = useRef<HTMLDialogElement>(null);
  const active = useRef<AbortController | null>(null);
  function edit(clear = false) {
    active.current?.abort();
    setBusy(false);
    setError("");
    setQuote(undefined);
    setResult(undefined);
    if (clear) setGoal("");
    requestAnimationFrame(() => input.current?.focus());
  }
  function updateView(next: View) {
    setResult((current) => (current ? { ...current, ...next } : current));
  }
  async function submit() {
    if (busy || goal.trim().length < 3) return;
    const controller = new AbortController();
    active.current = controller;
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/workspace", {
        method: "POST",
        headers: { "content-type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify(
          quote
            ? { action: "approve", token: quote.token }
            : { action: "plan", goal, budget },
        ),
      });
      const data = await res.json();
      if (controller.signal.aborted || active.current !== controller) return;
      if (!res.ok) {
        setError(data.error);
        return;
      }
      if (quote) setResult(data);
      else setQuote(data);
    } catch {
      if (!controller.signal.aborted)
        setError("Couldn’t reach the server. Please retry.");
    } finally {
      if (active.current === controller) setBusy(false);
    }
  }
  return (
    <>
      <header>
        <div className="brand">
          <span>
            <Flame size={23} fill="currentColor" />
          </span>
          Burn the Subscription
        </div>
        <button className="help" onClick={() => help.current?.showModal()}>
          <CircleHelp size={17} /> How it works
        </button>
      </header>
      <main className={result ? "wide" : "home"}>
        {!quote && !busy && (
          <>
            <Bonfire />
            <h1>
              Get the tool. <em>Skip the subscription.</em>
            </h1>
            <p className="lead">
              Describe a task and get a mini app built around it.
            </p>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void submit();
              }}
            >
              <textarea
                placeholder="What do you want to get done?"
                aria-label="Describe your task"
                maxLength={500}
                ref={input}
                required
                minLength={3}
                value={goal}
                onChange={(e) => {
                  setGoal(e.target.value);
                  setError("");
                }}
                onKeyDown={(e) => {
                  if (
                    e.key === "Enter" &&
                    !e.shiftKey &&
                    !e.nativeEvent.isComposing
                  ) {
                    e.preventDefault();
                    void submit();
                  }
                }}
              />
              <div className="between">
                <label className="free">
                  <ShieldCheck size={17} />
                  <select
                    aria-label="Discovery price limit"
                    value={budget}
                    onChange={(e) => {
                      setBudget(Number(e.target.value));
                      setError("");
                    }}
                  >
                    <option value={0}>Free tools only</option>
                    <option value={0.01}>Preview ≤ $0.01</option>
                    <option value={0.05}>Preview ≤ $0.05</option>
                  </select>
                </label>
                <button className="primary" disabled={goal.trim().length < 3}>
                  Build my app <ArrowRight size={19} />
                </button>
              </div>
            </form>
            <div className="suggestions">
              {suggestions.map(({ Icon, title, goal: g }) => (
                <button
                  className="suggestion"
                  key={title}
                  title={g}
                  onClick={() => {
                    setError("");
                    setGoal(g);
                    input.current?.focus();
                  }}
                >
                  <Icon size={17} />
                  {title}
                  <ArrowUpRight size={14} />
                </button>
              ))}
            </div>
            <p className="hint">
              Public data only · Paid tools are preview-only. Keep sensitive
              details out.
            </p>
          </>
        )}
        {busy && (
          <section className="panel loading" role="status">
            <LoaderCircle className="spin" size={36} />
            <h2>{quote ? "Running your tool" : "Building your plan"}</h2>
            <p>
              {quote
                ? "Checking the price, retrieving live data and designing controls for the returned fields."
                : "Matching tools on Monid and verifying their inputs and cost."}
            </p>
            <button className="subtle" onClick={() => edit()}>
              {quote ? "Stop waiting" : "Cancel"}
            </button>
          </section>
        )}
        {quote && !result && !busy && (
          <section className="panel quote">
            <span className="eyebrow">
              <Zap size={16} /> Your plan
            </span>
            <h2>{quote.title}</h2>
            <p>{quote.reason}</p>
            <div className="proposal">
              <div className="between">
                <strong>
                  <Search size={16} /> {quote.source}
                </strong>
                <b>{quote.price === 0 ? "$0.00" : "$" + quote.price}</b>
              </div>
              <p>
                {quote.token ? "Send to" : "Proposed inputs for"}{" "}
                {quote.provider} via Monid
              </p>
              <div className="inputs">
                {Object.entries(quote.input).flatMap(([section, params]) =>
                  Object.entries(params).map(([key, v]) => (
                    <div key={section + key}>
                      <small>
                        {section} · {key}
                      </small>
                      <b>{typeof v === "string" ? v : JSON.stringify(v)}</b>
                    </div>
                  )),
                )}
              </div>
              {Object.keys(quote.input).length === 0 && (
                <small>No parameters required.</small>
              )}
              {!quote.token && (
                <p>Price preview only. Paid execution is disabled.</p>
              )}
            </div>
            <Evidence quote={quote} />
            <div className="between">
              <button className="subtle" onClick={() => edit()}>
                Edit task
              </button>
              {quote.token ? (
                <button className="primary" onClick={submit}>
                  Run for $0 <ArrowRight size={18} />
                </button>
              ) : (
                <button
                  className="subtle"
                  onClick={() => {
                    setBudget(0);
                    edit();
                  }}
                >
                  Switch to free only
                </button>
              )}
            </div>
          </section>
        )}
        {error && (
          <p role="alert" className="error">
            <CircleAlert size={18} />
            {error}
          </p>
        )}
        {quote && result && (
          <>
            <div className="between resulthead">
              <div>
                <span className="eyebrow">
                  <Check size={14} />
                  {quote.source} · {result.rows.length} results
                </span>
                <h2>{quote.title}</h2>
              </div>
              <button className="subtle" onClick={() => edit()}>
                Edit task
              </button>
            </div>
            <Evidence quote={quote} result={result} />
            {result.notice && <p className="notice">{result.notice}</p>}
            {result.sourceJSON && (
              <button
                className="plain json"
                onClick={() => {
                  const a = document.createElement("a");
                  const url = URL.createObjectURL(
                    new Blob([result.sourceJSON!], {
                      type: "application/json",
                    }),
                  );
                  a.href = url;
                  a.download = "tool-result.json";
                  a.click();
                  setTimeout(() => URL.revokeObjectURL(url), 1000);
                }}
              >
                Download source JSON
              </button>
            )}
            {result.rows.length > 0 ? (
              <Desk result={result} onView={updateView} />
            ) : (
              <section className="panel">
                <h2>No matches found</h2>
                <p>Try different inputs or another public source.</p>
              </section>
            )}
            <button className="subtle reset" onClick={() => edit(true)}>
              Start another task <ArrowRight size={16} />
            </button>
          </>
        )}
      </main>
      <footer>
        Built with <b>OpenUI</b>
        <span>×</span>
        <b>Monid</b>
      </footer>
      <dialog ref={help}>
        <div className="between">
          <h2>How it works</h2>
          <button
            aria-label="Close"
            className="icon"
            onClick={() => help.current?.close()}
          >
            <X size={20} />
          </button>
        </div>
        <h3>1. Describe your task</h3>
        <p>
          Try a video queue, a list of posts or a comparison. OpenUI Gateway
          processes your task using a free model. Requests may be used for
          training. Keep private details out.
        </p>
        <h3>2. Review your tool</h3>
        <p>
          Monid finds available tools. This preview supports free, read-only
          operations on public data. Review each input before approving a run.
          Raise the discovery limit to preview fixed-price options. Paid runs
          stay disabled.
        </p>
        <h3>3. Work in your app</h3>
        <p>
          OpenUI designs controls using the returned fields. Ask for another
          view using the same results. Local controls and exports work without
          extra calls. This preview keeps results until you leave or change the
          task.
        </p>
      </dialog>
    </>
  );
}
