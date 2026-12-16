"use client";
import { useRef, useState } from "react";
import {
  Bookmark,
  ArrowRight,
  FileDown,
  Check,
  ChevronDown,
  ListVideo,
  CircleHelp,
  CircleAlert,
  Columns3,
  Sparkles,
  SlidersHorizontal,
  MessagesSquare,
  Search,
  LockKeyhole,
  X,
  Zap,
} from "lucide-react";
import { dollars } from "@/lib/workspace";
import type { Quote, Result } from "@/lib/workspace";
import { Wave, Pulse } from "./art";
import { Desk } from "./desk";
import { Library, type Panel } from "./library";
import { useFlow } from "./use-flow";
import { GuidedSearch } from "./guided";
import { Progress, Origin, Handoff } from "./chain";

const suggestions = [
  {
    Icon: ListVideo,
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
        <dt>Tool match</dt>
        <dd>{quote.reason}</dd>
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
        <dd>{dollars(quote.price)} per call</dd>
        {result && (
          <>
            <dt>Monid charge</dt>
            <dd>
              {result.cost === null ? "Unreported" : dollars(result.cost)}
            </dd>
            {result.receiptId && (
              <>
                <dt>Monid receipt</dt>
                <dd>
                  <code>{result.receiptId}</code>
                </dd>
              </>
            )}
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
  const flow = useFlow();
  const [panel, setPanel] = useState<Panel>(null);
  const {
    goal,
    setGoal,
    budget,
    setBudget,
    quote,
    result,
    stage,
    steps,
    index,
    busy,
    error,
    setError,
    submit,
    visit,
  } = flow;
  const input = useRef<HTMLTextAreaElement>(null);
  const help = useRef<HTMLDialogElement>(null);
  function edit(clear = false) {
    flow.reset(clear);
    requestAnimationFrame(() => input.current?.focus());
  }
  function revise() {
    if (index > 0) visit(index - 1);
    else edit();
  }
  const running = busy === "approve" || busy === "status";
  const message = error || (!busy && stage?.problem);
  const alert = message && (
    <p role="alert" className="error">
      <CircleAlert size={18} />
      {message}
    </p>
  );
  return (
    <>
      <header>
        <button
          className="brand"
          onClick={() =>
            quote || flow.guide ? edit(true) : input.current?.focus()
          }
          disabled={!!busy || !flow.ready}
          aria-label="Burn the Subscription home"
        >
          <span aria-hidden="true" />
          Burn the Subscription
        </button>
        <div className="header-actions">
          <button
            className="help"
            disabled={!!busy || !flow.ready}
            onClick={() => setPanel("list")}
          >
            <Bookmark size={16} />
            Saved apps
          </button>
          <button
            aria-label="How it works"
            className="help"
            onClick={() => help.current?.showModal()}
          >
            <CircleHelp size={17} />
            <span>How it works</span>
          </button>
        </div>
      </header>
      <main className={result ? "wide" : "home"}>
        <Library flow={flow} panel={panel} setPanel={setPanel} />
        <Progress steps={steps} index={index} visit={visit} />
        {!quote && !busy && !flow.guide && (
          <>
            <div className="hero">
              <h1>
                One task. <em>One app.</em>
              </h1>
              <p className="lead">
                Describe a task. Get a custom app without a subscription.
              </p>
              <div className="composer">
                <Wave active={false} />
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void submit();
                  }}
                >
                  <textarea
                    placeholder="What would you like to build?"
                    aria-label="Describe your task"
                    maxLength={500}
                    ref={input}
                    disabled={!flow.ready}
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
                      <SlidersHorizontal size={16} />
                      <select
                        aria-label="Tool pricing"
                        value={budget}
                        disabled={!flow.ready}
                        onChange={(e) => {
                          setBudget(e.target.value === "free" ? "free" : "all");
                          setError("");
                        }}
                      >
                        <option value="all">All tools</option>
                        <option value="free">Free tools only</option>
                      </select>
                      <ChevronDown size={14} />
                    </label>
                    <button
                      className="primary"
                      disabled={!flow.ready || goal.trim().length < 3}
                    >
                      <Sparkles size={17} /> Build my app{" "}
                      <ArrowRight size={17} />
                    </button>
                  </div>
                </form>
              </div>
              {alert}
              <div className="suggestions">
                {suggestions.map(({ Icon, title, goal: g }) => (
                  <button
                    className="suggestion"
                    disabled={!flow.ready}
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
                  </button>
                ))}
              </div>
              <p className="hint">
                <LockKeyhole size={13} /> Public data only · Review prices
                before you run
              </p>
            </div>
          </>
        )}
        {flow.guide && (
          <div hidden={!!busy}>
            <GuidedSearch flow={flow} />
          </div>
        )}
        {busy && (
          <section className="panel loading" role="status">
            <Wave active />
            <Pulse />
            <h2>
              {busy === "restore"
                ? "Restoring your work"
                : busy === "status"
                  ? "Waiting for Monid"
                  : running
                    ? "Running your tool"
                    : busy === "next"
                      ? "Finding the next tool"
                      : "Building your plan"}
            </h2>
            {running && <p>Stopping here won’t cancel the provider’s run.</p>}
            {busy !== "restore" && (
              <button className="subtle" onClick={flow.stop}>
                {running ? "Stop waiting" : "Cancel"}
              </button>
            )}
          </section>
        )}
        {quote && !result && !busy && stage.phase === "waiting" && (
          <section className="panel quote">
            <h2>Checking paused</h2>
            {quote.price > 0 && (
              <p className="pending-charge">
                Charge unconfirmed · {dollars(quote.price)} approved. Check this
                step before trying again.
              </p>
            )}
            <p>
              {quote.source} may still finish. Resume to check this run without
              submitting another one.
            </p>
            <div className="between">
              <button className="subtle" onClick={revise}>
                {index ? "Previous step" : "Edit task"}
              </button>
              <button className="primary" onClick={flow.resume}>
                Resume status
              </button>
            </div>
          </section>
        )}
        {quote &&
          !result &&
          !busy &&
          !flow.guide &&
          stage.phase !== "waiting" && (
            <section className="panel quote">
              <span className="eyebrow">
                <Zap size={16} />{" "}
                {stage.phase === "failed" ? "Step interrupted" : "Your plan"}
              </span>
              <h2>{quote.title}</h2>

              {stage.phase === "failed" && index > 0 && (
                <p>
                  Earlier results are still available. Choose a different record
                  in the previous step or find a new tool for this one.
                </p>
              )}
              <Origin quote={quote} />
              {quote.remaining && (
                <p>
                  <b>After you choose a result</b> · {quote.remaining}
                </p>
              )}
              <div className="proposal">
                <div className="between">
                  <strong>
                    <Search size={16} /> {quote.source}
                  </strong>
                  <b>{dollars(quote.price)}</b>
                </div>
                <p>
                  {quote.token ? "Send to" : "Proposed inputs for"}{" "}
                  {quote.provider} via Monid
                </p>
                <div className="inputs">
                  {Object.entries(quote.input).flatMap(([section, params]) =>
                    Object.entries(params).map(([key, v]) => (
                      <div key={section + key}>
                        <small title={section}>
                          {key
                            .replace(/([a-z])([A-Z])/g, "$1 $2")
                            .replace(/[._-]/g, " ")}
                        </small>
                        <b>{typeof v === "string" ? v : JSON.stringify(v)}</b>
                      </div>
                    )),
                  )}
                </div>
                {Object.keys(quote.input).length === 0 && (
                  <small>No parameters required.</small>
                )}
                {quote.offer && (
                  <details className="offer">
                    <summary>{quote.offer.label} · Usage limits</summary>
                    <p>{quote.offer.limits}</p>
                  </details>
                )}
                {quote.price > 0 && (
                  <div className="funding">
                    {quote.funding?.available !== undefined && (
                      <div className="between">
                        <span>Project wallet available</span>
                        <b>{dollars(quote.funding.available)}</b>
                      </div>
                    )}
                    <p>
                      {quote.funding?.unavailable ??
                        "Shared Monid wallet · Approve each step separately."}
                    </p>
                  </div>
                )}
              </div>
              <Evidence quote={quote} />
              <div className="between">
                <button className="subtle" onClick={revise}>
                  {index ? "Previous step" : "Edit task"}
                </button>
                {stage.phase === "failed" ? (
                  <button className="primary" onClick={flow.replan}>
                    Replan step
                  </button>
                ) : quote.token ? (
                  <button className="primary" onClick={submit}>
                    {quote.price === 0
                      ? "Run for $0"
                      : "Approve " + dollars(quote.price) + " & run"}{" "}
                    <ArrowRight size={18} />
                  </button>
                ) : (
                  <button
                    className="subtle"
                    onClick={() => {
                      setBudget("free");
                      revise();
                    }}
                  >
                    Switch to free only
                  </button>
                )}
              </div>
            </section>
          )}
        {(quote || flow.guide) && alert}
        {steps.map(
          ({ quote, result }, i) =>
            result && (
              <section
                key={flow.generation + "-" + (quote.id || i)}
                hidden={i !== index || !!busy || !!flow.guide}
                data-step={i + 1}
              >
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
                <Origin quote={quote} />
                {steps.some((s) => s.quote.price > 0 && s.phase === "done") && (
                  <div className="bill" role="status">
                    <b>
                      {result.cost === null
                        ? "Charge unconfirmed"
                        : "Charged " + dollars(result.cost)}
                    </b>
                    <span>
                      Approved {dollars(quote.price)} · Step {quote.step}
                    </span>
                    {steps.length > 1 && (
                      <span>
                        {steps.some(
                          (s) =>
                            s.result?.cost === null ||
                            s.phase === "waiting" ||
                            (s.phase === "failed" && s.quote.price > 0),
                        )
                          ? "Total pending"
                          : "Task total " +
                            dollars(
                              steps.reduce(
                                (sum, s) => sum + (s.result?.cost ?? 0),
                                0,
                              ),
                            )}
                      </span>
                    )}
                  </div>
                )}
                {result.notice && <p className="notice">{result.notice}</p>}
                {result.rows.length > 0 ? (
                  <Desk
                    prioritizeNext={!!quote.remaining || !!steps[i + 1]}
                    capture={(fn) => {
                      if (fn) flow.desks.current.set(quote.id, fn);
                      else flow.desks.current.delete(quote.id);
                    }}
                    result={result}
                    onView={(view) => flow.updateView(quote.id, view)}
                    continuation={(selected) => (
                      <Handoff
                        quote={quote}
                        rows={result.rows}
                        selected={selected}
                        next={flow.next}
                        child={steps[i + 1]}
                        busy={!!busy}
                      />
                    )}
                  />
                ) : (
                  <section className="panel">
                    <h2>No matches found</h2>
                    <p>Try different inputs or another public source.</p>
                  </section>
                )}
                <div className="run-info">
                  <Evidence quote={quote} result={result} />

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
                      <FileDown size={15} /> Download source JSON
                    </button>
                  )}
                </div>
                <button className="subtle reset" onClick={() => edit(true)}>
                  Start another task <ArrowRight size={16} />
                </button>
              </section>
            ),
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
        <h3>01 &nbsp; Describe a task</h3>
        <p>
          Use public information only. OpenUI’s free model may use requests for
          training.
        </p>
        <h3>02 &nbsp; Check the price</h3>
        <p>
          Review the inputs and approve each Monid lookup. Paid runs use the
          shared wallet. Choose Free tools only to exclude paid options.
        </p>
        <h3>03 &nbsp; Make it yours</h3>
        <p>
          OpenUI builds controls around your results. Switch views, edit and
          export for free, or pass a record into the next tool for up to three
          steps.
        </p>
        <p>
          Results last an hour unless saved. Reopen a saved app to keep working,
          or run again for fresh data.
        </p>
      </dialog>
    </>
  );
}
