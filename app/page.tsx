"use client";
import dynamic from "next/dynamic";
import { isTemporary } from "@/lib/studio";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Opened } from "@/lib/library";
import {
  Bookmark,
  ArrowRight,
  FileDown,
  ChevronDown,
  CircleHelp,
  CircleAlert,
  Mic,
  PanelsTopLeft,
  X,
} from "lucide-react";
import { dollars, maxSteps } from "@/lib/workspace";
import type { Quote, Result } from "@/lib/workspace";
import { AppMark } from "./lazy-icons";
import { AppWindow } from "./window";
import { Library, type Panel } from "./library";
import { post, reference, Rejected, useFlow } from "./use-flow";
import { Progress, Origin, Handoff } from "./chain";
import { JobReceipt, isReportedCost } from "./job-receipt";
import { QuoteReview } from "./quote-review";

import { useDictation } from "./use-dictation";

import { useDesktop, type RecentDockApp } from "./desktop";
import { Listening, Ripple, moveCard } from "./cards";
import { Dashboard, useReceipts, useTapFeedback } from "./dashboard";
import { Brand, Dock } from "./launcher";

// Keep the OpenUI renderer and editors off the initial launcher path.
const GuidedSearch = dynamic(
  () => import("./guided").then((m) => m.GuidedSearch),
  {
    loading: () => <p role="status">Opening tools…</p>,
  },
);
const StudioResults = dynamic(() =>
  import("./studio").then((m) => m.StudioResults),
);
const AssetHandoff = dynamic(() =>
  import("./asset-handoff").then((m) => m.AssetHandoff),
);
const Desk = dynamic(() => import("./desk").then((m) => m.Desk));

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
          <code>
            {JSON.stringify(quote.input, (_k, v) =>
              isTemporary(v) ? "Temporary upload" : v,
            )}
          </code>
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
        <dd>{quote.basis ?? dollars(quote.price) + " per call"}</dd>
        {quote.studio && (
          <>
            <dt>OpenUI controls</dt>
            <dd>
              <code>{quote.studio.program}</code>
            </dd>
          </>
        )}
        {result && (
          <>
            <dt>Monid charge</dt>
            <dd>
              {isReportedCost(result.cost)
                ? dollars(result.cost)
                : "Unreported"}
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
  const desktop = {
    ...useDesktop(),
    receipts: useReceipts(),
    feedback: useTapFeedback(),
  };
  return (
    <>
      {desktop.sessions.map(({ id, initialGoal, initialBudget, opened }) => (
        <Session
          key={id}
          id={id}
          initialGoal={initialGoal}
          initialBudget={initialBudget}
          opened={opened}
          desktop={desktop}
        />
      ))}
    </>
  );
}

function Session({
  id,
  initialGoal,
  initialBudget,
  opened,
  desktop,
}: {
  id: number;
  initialGoal: string;
  initialBudget?: "free" | "all";
  opened?: Opened;
  desktop: ReturnType<typeof useDesktop> & {
    receipts: ReturnType<typeof useReceipts>;
    feedback: ReturnType<typeof useTapFeedback>;
  };
}) {
  const front = desktop.front.id === id;
  const flow = useFlow(
    initialGoal,
    id === 0,
    front,
    opened,
    initialBudget,
    desktop.receipts.record,
  );
  const [opening, setOpening] = useState(false);
  const pendingRestore = useRef(false);
  const [panel, setPanel] = useState<Panel>(null);
  const {
    goal,
    setGoal,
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
  const log = useRef<HTMLDialogElement>(null);
  const help = useRef<HTMLDialogElement>(null);
  const [restoring, setRestoring] = useState<RecentDockApp>();
  const voice = useDictation(goal, setGoal);
  useLayoutEffect(() => {
    const bar = input.current;
    if (!bar) return;
    function fit() {
      if (!bar) return;
      bar.style.height = "auto";
      bar.style.height = bar.scrollHeight + "px";
      if (voice.active) bar.scrollTop = bar.scrollHeight;
    }
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, [goal, voice.partial, voice.active, quote, busy, flow.guide, front]);
  function edit(clear = false) {
    flow.reset(clear);
    requestAnimationFrame(() => input.current?.focus());
  }
  function revise() {
    if (index > 0) visit(index - 1);
    else edit();
  }
  const [manual, setManual] = useState<{
    guide: typeof flow.guide;
    option?: import("@/lib/workspace").Guide["options"][number];
  }>();
  const tool =
    manual && manual.guide === flow.guide
      ? manual.option
      : !flow.guide?.tools?.choose &&
          !flow.guide?.tools?.unverified &&
          flow.guide?.tools?.options.length === 1 &&
          flow.guide.tools.options[0].studio
        ? flow.guide.tools.options[0]
        : undefined;
  const currentTitle = quote?.title || tool?.name || goal;
  const icon =
    quote?.icon ?? quote?.studio?.icon ?? result?.icon ?? tool?.studio?.icon;
  const current =
    quote || flow.guide
      ? {
          id,
          title: currentTitle,
          icon,
        }
      : undefined;
  const first = steps[0];
  const removed = flow.savedApp && desktop.isRemoved(flow.savedApp.appId);
  const saved = removed ? undefined : flow.savedApp;
  useEffect(() => {
    if (removed) flow.setSavedApp(undefined);
  }, [removed, flow.setSavedApp]);
  const actualApp = Boolean(first?.result || first?.quote.studio || tool);
  const dockTitle = saved?.name ?? first?.quote.title ?? tool?.name;
  const dockIcon =
    first?.quote.icon ??
    first?.quote.studio?.icon ??
    first?.result?.icon ??
    tool?.studio?.icon;
  const hadWindow = useRef(false);
  useEffect(() => {
    if (!front) {
      hadWindow.current = false;
      return;
    }
    if (!flow.ready || busy) return;
    if (actualApp && dockTitle) {
      desktop.remember(
        { id, title: dockTitle, icon: dockIcon, saved },
        !hadWindow.current,
      );
      hadWindow.current = true;
    } else if (!first) {
      desktop.detach(id);
      hadWindow.current = false;
    }
  }, [
    front,
    flow.ready,
    busy,
    actualApp,
    dockTitle,
    dockIcon,
    saved,
    id,
    first,
    desktop.remember,
    desktop.detach,
  ]);
  const older = desktop.parked.filter(
    ({ id }) => !desktop.recent.some((app) => app.id === id),
  );
  function switchApp(target?: number, starter?: string) {
    voice.reset();
    if (target === id) {
      const root = document.querySelector(
        "[data-front] [data-step]:not([hidden])",
      );
      root?.querySelector<HTMLButtonElement>(".reopen")?.click();
      root
        ?.querySelector<HTMLElement>(".app-window")
        ?.focus({ preventScroll: true });
      document.querySelector("[data-front]")?.scrollTo({
        top: 0,
        behavior: matchMedia("(prefers-reduced-motion: reduce)").matches
          ? "instant"
          : "smooth",
      });
      return;
    }
    void desktop.change(
      current ? { ...current, saved } : undefined,
      { goal, budget: flow.budget },
      target,
      starter,
    );
  }
  async function openSaved(data: Opened) {
    const existing = desktop.parked.find(
      ({ app }) =>
        app.saved?.appId === data.ref.appId &&
        app.saved?.version === data.ref.version,
    );
    // One live window per version. Preserve local edits and the launcher draft.
    if (existing) {
      switchApp(existing.id);
      return;
    }
    if (!current && !goal && flow.budget === "all") {
      flow.openApp(data);
      requestAnimationFrame(() => {
        document
          .querySelector<HTMLElement>(
            "[data-front] [data-step]:not([hidden]) .app-window",
          )
          ?.focus({ preventScroll: true });
      });
      return;
    }
    if (saved?.appId === data.ref.appId && saved.version === data.ref.version) {
      switchApp(id);
      return;
    }
    await desktop.change(
      current ? { ...current, saved } : undefined,
      { goal, budget: flow.budget },
      undefined,
      undefined,
      data,
    );
  }
  async function restoreDock(app: RecentDockApp) {
    if (app.id !== undefined) return switchApp(app.id);
    if (!app.saved || pendingRestore.current || busy) return;
    pendingRestore.current = true;
    voice.reset();
    setRestoring(app);
    setOpening(true);
    try {
      await openSaved(
        await post<Opened>({ action: "open", ref: reference(app.saved) }),
      );
    } catch (err) {
      if (
        err instanceof Rejected &&
        (err.status === 404 ||
          err.status === 410 ||
          (err.status === 422 &&
            err.message === "This saved app is unavailable in this browser."))
      ) {
        desktop.forgetSaved(app.saved.appId);
        setError("That saved app is no longer available.");
      } else setError("Could not reopen this app. Try again.");
    } finally {
      pendingRestore.current = false;
      setRestoring(undefined);
      setOpening(false);
    }
  }
  const searching = busy === "plan" || busy === "next";
  useEffect(() => {
    // Fetch the controls while the catalog request is in flight.
    if (searching) void import("./guided").catch(() => {});
  }, [searching]);
  const launching = !quote && !busy && !flow.guide;
  function showSaved() {
    voice.reset();
    setPanel("list");
  }
  function searchTools() {
    voice.reset();
    moveCard(flow.browse);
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
    <div
      className="session"
      hidden={!front}
      data-front={front ? "" : undefined}
      style={
        current && icon && /^#[a-f0-9]{6}$/i.test(icon.base)
          ? ({ "--app-color": icon.base } as React.CSSProperties)
          : undefined
      }
    >
      {front && (
        <header className={launching ? "masthead" : undefined}>
          <Brand
            disabled={!!busy || opening || !flow.ready}
            home={() => {
              voice.reset();
              if (actualApp) switchApp();
              else if (flow.guide) flow.stop();
              else if (quote) flow.reset(true);
            }}
          />
          {launching && (
            <nav aria-label="Workspace">
              <button
                aria-current="page"
                onClick={() => input.current?.focus()}
              >
                Home
              </button>
              <button disabled={!flow.ready || opening} onClick={searchTools}>
                Search tools
              </button>
              <button
                disabled={!flow.ready || opening}
                onClick={showSaved}
                aria-haspopup="dialog"
              >
                Saved apps
              </button>
              <button
                disabled={opening}
                onClick={() => {
                  voice.reset();
                  log.current?.showModal();
                }}
                aria-haspopup="dialog"
              >
                Run history
              </button>
            </nav>
          )}
          <div className="header-actions">
            {older.length > 0 && (
              <details className="open-windows">
                <summary className="help" aria-label="Open windows">
                  <PanelsTopLeft size={16} aria-hidden="true" />
                  <span>{older.length}</span>
                </summary>
                <div
                  className="open-windows-list"
                  aria-label="More open app windows"
                >
                  <strong>Open windows</strong>
                  {older.map(({ app }) => (
                    <button
                      key={app.id}
                      type="button"
                      disabled={!!busy || opening}
                      onClick={() => switchApp(app.id)}
                    >
                      Restore {app.title}
                    </button>
                  ))}
                </div>
              </details>
            )}
            {!launching && (
              <button
                className="help saved-access"
                aria-label="Saved apps"
                disabled={!!busy || opening || !flow.ready}
                onClick={showSaved}
              >
                <Bookmark size={16} />
                <span>Saved apps</span>
              </button>
            )}
            <button
              aria-label="How it works"
              className="help about"
              title="How it works"
              disabled={opening}
              onClick={() => {
                voice.reset();
                help.current?.showModal();
              }}
            >
              {!launching && <CircleHelp size={17} />}
              <span>How it works</span>
              {launching && <ArrowRight size={17} />}
            </button>
          </div>
        </header>
      )}
      <span className="sr-only" role="status">
        {opening ? "Reopening saved app…" : ""}
      </span>
      <main className={result ? "wide" : "home"} inert={opening}>
        {front && (
          <Library
            flow={flow}
            panel={panel}
            setPanel={setPanel}
            onOpen={openSaved}
            onDelete={desktop.forgetSaved}
          />
        )}
        {!searching && <Progress steps={steps} index={index} visit={visit} />}
        {launching && (
          <div className="hero launchpad">
            <div className="launch-intro">
              <h1>
                <span>
                  An app <i aria-hidden="true" className="mini-mac" />
                  <em>in a</em> tap.
                </span>
                <br />
                No <em>monthly</em> subscription.
              </h1>
              <p className="launch-description">
                Describe a task, compare tools and choose what to run. You
                approve the price every time.
              </p>
            </div>
            <section className="composer" aria-label="Build an app">
              {voice.active && <Listening stop={voice.toggle} />}
              <form
                noValidate
                onSubmit={(e) => {
                  e.preventDefault();
                  if (voice.active || pendingRestore.current) return;
                  if (goal.trim().length < 3) {
                    input.current?.focus();
                    setError("Describe your task in at least 3 characters.");
                    return;
                  }
                  void submit();
                }}
              >
                <textarea
                  rows={1}
                  readOnly={voice.active}
                  placeholder={
                    voice.active
                      ? voice.notice
                      : "Describe what you want to do…"
                  }
                  aria-label="Describe your task"
                  maxLength={500}
                  ref={input}
                  disabled={!flow.ready}
                  required
                  minLength={3}
                  value={voice.partial || goal}
                  onChange={(e) => {
                    if (voice.notice) voice.reset();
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
                      e.currentTarget.form?.requestSubmit();
                    }
                  }}
                />
                <div className="task-actions">
                  <span className="price-filter">
                    <input
                      aria-label="Free tools only"
                      type="checkbox"
                      checked={flow.budget === "free"}
                      disabled={!flow.ready}
                      onChange={(e) =>
                        setBudget(e.target.checked ? "free" : "all")
                      }
                    />
                    <span aria-hidden="true">Free tools only</span>
                  </span>
                  <button
                    type="button"
                    className="dictate"
                    aria-label={
                      voice.active ? "Stop dictation" : "Dictate task"
                    }
                    title={
                      voice.active
                        ? "Stop dictation"
                        : "Dictate with your browser’s speech service"
                    }
                    disabled={!flow.ready}
                    onClick={() => {
                      setError("");
                      voice.toggle();
                    }}
                  >
                    {voice.active ? (
                      <span className="voice-wave" aria-hidden="true">
                        <i />
                        <i />
                        <i />
                        <i />
                        <i />
                      </span>
                    ) : (
                      <Mic size={18} />
                    )}
                  </button>
                  <button
                    type="submit"
                    className="primary launch"
                    aria-label="Build my app"
                    title="Build my app"
                    disabled={voice.active || !flow.ready}
                  >
                    Build my app <ArrowRight size={16} />
                  </button>
                </div>
              </form>
              <div
                className={
                  voice.active && !(voice.partial || goal)
                    ? "sr-only"
                    : "voice-status"
                }
                role="status"
              >
                {voice.notice}
              </div>
              {alert}
            </section>
            <Dashboard
              entries={desktop.receipts.entries}
              log={log}
              dictate={() => {
                setError("");
                voice.toggle();
              }}
              compose={() => input.current?.focus()}
              search={searchTools}
              saved={showSaved}
              disabled={!flow.ready || opening || voice.active}
            />
          </div>
        )}
        {flow.guide && (
          <div hidden={!!busy}>
            <GuidedSearch
              flow={flow}
              minimize={() => switchApp()}
              selected={(option) => setManual({ guide: flow.guide, option })}
            />
          </div>
        )}
        {busy && (
          <section
            className="panel loading"
            role="status"
            data-searching={searching || undefined}
          >
            {running ? (
              <AppMark title={currentTitle} design={icon} />
            ) : (
              <Ripple />
            )}
            <div className="progress-line" aria-hidden="true" />
            <h2>
              {busy === "restore"
                ? "Restoring your work"
                : busy === "status"
                  ? "Waiting for Monid"
                  : running
                    ? "Running your tool"
                    : busy === "next"
                      ? "Finding the next tool"
                      : "Finding your tools"}
            </h2>
            {searching && busy === "plan" && (
              <p className="requested-task" title={goal}>
                {goal}
              </p>
            )}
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
              <div className="plan-heading">
                <AppMark title={currentTitle} design={icon} />
                <div>
                  <span className="eyebrow">
                    {stage.phase === "failed"
                      ? "Step interrupted"
                      : "Review your app"}
                  </span>
                  <h2>{quote.title}</h2>
                </div>
              </div>

              {stage.phase === "failed" && index > 0 && (
                <p>
                  Earlier results are still available. Choose a different record
                  in the previous step or find a new tool for this one.
                </p>
              )}
              <Origin quote={quote} />
              {quote.remaining && (
                <p>
                  <b>
                    {quote.studio ? "Next step" : "After you choose a result"}
                  </b>{" "}
                  · {quote.remaining}
                </p>
              )}
              <QuoteReview quote={quote} />
              <Evidence quote={quote} />
              <div className="between">
                <button
                  className="subtle"
                  onClick={() =>
                    quote.studio?.key && !index ? setPanel("rerun") : revise()
                  }
                >
                  {quote.studio?.key && !index
                    ? "Edit inputs"
                    : index
                      ? "Previous step"
                      : "Edit task"}
                </button>
                {stage.phase === "failed" ? (
                  <button
                    className="primary"
                    onClick={quote.studio && index ? revise : flow.replan}
                  >
                    {quote.studio ? "Find another tool" : "Replan step"}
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
                <AppWindow
                  design={quote.icon ?? quote.studio?.icon ?? result.icon}
                  title={quote.title}
                  source={quote.source}
                  count={result.assets?.length ?? result.rows.length}
                  edit={() => edit()}
                  minimize={() => switchApp()}
                >
                  <Origin quote={quote} />
                  <JobReceipt steps={steps} />
                  {result.notice && <p className="notice">{result.notice}</p>}
                  {result.assets?.length ? (
                    <StudioResults
                      result={result}
                      quote={quote}
                      onTextEdit={(position, text) =>
                        flow.updateTextEdit(quote.id, position, text)
                      }
                      renderHandoff={(asset, position) => (
                        <AssetHandoff
                          key={position}
                          asset={asset}
                          position={position}
                          parent={quote}
                          original={result.assets?.[position]}
                          child={steps[i + 1]}
                          budget={flow.budget}
                          transfer={flow.transferAsset}
                          disabled={
                            !front ||
                            index !== i ||
                            !!busy ||
                            steps.some((s) => s.phase === "waiting")
                          }
                        />
                      )}
                    />
                  ) : result.rows.length > 0 ? (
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
                      <h2>
                        {quote.studio
                          ? "No output returned"
                          : "No matches found"}
                      </h2>
                      <p>
                        {quote.studio
                          ? "The tool finished without a result to show. Edit the inputs or choose another tool."
                          : "Try different inputs or another public source."}
                      </p>
                    </section>
                  )}
                </AppWindow>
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
                <button
                  className="subtle reset"
                  onClick={() => switchApp(undefined, "")}
                >
                  Start another task <ArrowRight size={16} />
                </button>
              </section>
            ),
        )}
      </main>
      {(quote || flow.guide) && (
        <footer>
          Built with <b>OpenUI</b>
          <span>×</span>
          <b>Monid</b>
        </footer>
      )}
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
        {desktop.feedback.supported && (
          <label className="touch-setting">
            Touch feedback
            <input
              type="checkbox"
              checked={desktop.feedback.haptics}
              onChange={(e) => desktop.feedback.setHaptics(e.target.checked)}
            />
          </label>
        )}
        <h3>01 &nbsp; Describe a task</h3>
        <p>
          Use public information only. Nebius plans your task, with Gemini, Groq
          and Thesys as backups. Free services may use requests for training.
          Voice input uses your browser’s speech service. Review the transcript
          before sending.
        </p>
        <h3>02 &nbsp; Check the price</h3>
        <p>
          Review inputs before each run. Paid tools use the shared Monid wallet.
          Uploads are staged for an hour when you request a quote. Download
          generated files before provider links expire.
        </p>
        <h3>03 &nbsp; Make it yours</h3>
        <p>
          OpenUI builds controls around your results. Switch views, edit and
          export for free, or send a record, file or text to another compatible
          tool. Chain up to {maxSteps} steps with a separate approval for each.
        </p>
        <p>
          Results last an hour unless saved. Reopen a saved app to keep working,
          or run again for fresh data.
        </p>
      </dialog>
      {front && (
        <Dock
          dashboard={launching}
          apps={desktop.recent}
          restoring={restoring}
          active={id}
          open={(app) => void restoreDock(app)}
          ready={flow.ready && !busy && !opening}
        />
      )}
    </div>
  );
}
