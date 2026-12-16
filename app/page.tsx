"use client";
import { StudioResults } from "./studio";
import { isTemporary, measurementScale, inputLabel } from "@/lib/studio";
import { useLayoutEffect, useRef, useState } from "react";
import {
  Bookmark,
  ArrowRight,
  FileDown,
  ChevronDown,
  CircleHelp,
  CircleAlert,
  ArrowUp,
  Mic,
  Square,
  ReceiptText,
  Search,
  X,
} from "lucide-react";
import { AssetHandoff } from "./asset-handoff";
import { dollars, maxSteps } from "@/lib/workspace";
import type { Quote, Result } from "@/lib/workspace";
import { Activity, AppMark } from "./art";
import { resolveIcon } from "@/lib/dock-icon";
import { AppWindow } from "./window";
import { Desk } from "./desk";
import { Library, type Panel } from "./library";
import { useFlow } from "./use-flow";
import { GuidedSearch } from "./guided";
import { Progress, Origin, Handoff } from "./chain";

import { useDictation } from "./use-dictation";
import { Landscape } from "./scene";
import { useDesktop } from "./desktop";
import { Brand, Dock } from "./launcher";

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
  const desktop = useDesktop();
  return (
    <>
      <Landscape />
      {desktop.sessions.map(({ id, initialGoal }) => (
        <Session key={id} id={id} initialGoal={initialGoal} desktop={desktop} />
      ))}
    </>
  );
}

function Session({
  id,
  initialGoal,
  desktop,
}: {
  id: number;
  initialGoal: string;
  desktop: ReturnType<typeof useDesktop>;
}) {
  const front = desktop.front.id === id;
  const flow = useFlow(initialGoal, id === 0, front);
  const [preview, setPreview] = useState("");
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
  const help = useRef<HTMLDialogElement>(null);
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
    setPreview("");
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
      : flow.guide?.tools?.choose
        ? undefined
        : flow.guide?.tools?.options[0];
  const currentTitle = quote?.title || tool?.name || goal;
  const icon = resolveIcon(
    currentTitle,
    quote?.icon ?? result?.icon ?? tool?.studio?.icon,
  );
  const current =
    quote || flow.guide
      ? {
          id,
          title: currentTitle,
          icon,
        }
      : undefined;
  const apps = desktop.parked.map((p) => p.app);
  if (current) apps.push(current);
  apps.sort((a, b) => a.id - b.id);
  function switchApp(target?: number, starter?: string) {
    voice.reset();
    setPreview("");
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
    void desktop.change(current, goal, target, starter);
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
        current
          ? ({ "--app-color": icon.base } as React.CSSProperties)
          : undefined
      }
    >
      {front && (
        <header>
          <Brand
            disabled={!!busy || !flow.ready}
            home={() => {
              voice.reset();
              if (result) switchApp();
              else if (quote || flow.guide) {
                setPreview("");
                flow.reset(true);
              }
            }}
          />
          <div className="header-actions">
            <button
              className="help"
              disabled={!!busy || !flow.ready}
              onClick={() => {
                voice.reset();
                setPanel("list");
              }}
            >
              <Bookmark size={16} />
              Saved apps
            </button>
            <button
              aria-label="How it works"
              className="help about"
              title="How it works"
              onClick={() => {
                voice.reset();
                help.current?.showModal();
              }}
            >
              <CircleHelp size={17} />
            </button>
          </div>
        </header>
      )}
      <main className={result ? "wide" : "home"}>
        {front && <Library flow={flow} panel={panel} setPanel={setPanel} />}
        <Progress steps={steps} index={index} visit={visit} />
        {!quote && !busy && !flow.guide && (
          <>
            <div className="hero" data-listening={voice.active}>
              <h1>
                One task. <span>No subscription.</span>
              </h1>
              <div className="composer">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!voice.active) void submit();
                  }}
                >
                  <textarea
                    rows={1}
                    readOnly={voice.active}
                    placeholder={
                      voice.active
                        ? "Listening…"
                        : preview || "What tool do you need today?"
                    }
                    onFocus={() => setPreview("")}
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
                        if (!voice.active) void submit();
                      }
                    }}
                  />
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
                      setPreview("");
                      voice.toggle();
                    }}
                  >
                    {voice.active ? (
                      <Square size={15} fill="currentColor" />
                    ) : (
                      <Mic size={21} />
                    )}
                  </button>
                  <button
                    type="submit"
                    className="primary launch"
                    aria-label="Build my app"
                    title="Build my app"
                    disabled={
                      voice.active || !flow.ready || goal.trim().length < 3
                    }
                  >
                    <ArrowUp size={23} />
                  </button>
                </form>
                <div className="voice-status" role="status">
                  {voice.active && (
                    <span aria-hidden="true">
                      <i />
                      <i />
                      <i />
                      <i />
                      <i />
                    </span>
                  )}
                  {voice.notice}
                </div>
              </div>
              {alert}
              {error && goal.trim().length >= 3 && (
                <button className="subtle" onClick={flow.browse}>
                  <Search size={14} />
                  Search Monid tools
                </button>
              )}
            </div>
          </>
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
          <section className="panel loading" role="status">
            <Activity design={running ? icon : undefined} />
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
              <div className="plan-heading">
                <AppMark design={icon} />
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
              <div className="proposal">
                <div className="between">
                  <strong>
                    {quote.studio ? (
                      <ReceiptText size={16} />
                    ) : (
                      <Search size={16} />
                    )}{" "}
                    {quote.studio
                      ? "One run"
                      : quote.title === quote.source
                        ? "Monid lookup"
                        : quote.source}
                  </strong>
                  <b>
                    {quote.usageEstimate
                      ? "Approve up to "
                      : quote.studio?.metered
                        ? "Est. "
                        : ""}
                    {dollars(quote.price)}
                  </b>
                </div>
                <p>
                  {quote.token ? "Send to" : "Proposed inputs for"}{" "}
                  {quote.provider} via Monid
                </p>
                {quote.usageEstimate && (
                  <p>
                    Estimated usage {dollars(quote.usageEstimate)}. Monid may
                    require approval for a full billing unit before measuring
                    this file.
                  </p>
                )}
                {quote.basis && (
                  <p>
                    {quote.basis}
                    {quote.studio?.metered
                      ? " · Actual cost depends on provider usage."
                      : ""}
                  </p>
                )}
                <div className="inputs">
                  {Object.entries(quote.input).flatMap(([section, params]) =>
                    Object.entries(params).map(([key, v]) => {
                      const field = quote.studio?.fields.find(
                        (f) => f.key === key && f.section === section,
                      );
                      const scale = field && measurementScale(field);
                      return (
                        <div key={section + key}>
                          <small title={section}>
                            {field
                              ? inputLabel(field)
                              : key
                                  .replace(/([a-z])([A-Z])/g, "$1 $2")
                                  .replace(/[._-]/g, " ")}
                          </small>
                          <b>
                            {scale && typeof v === "number"
                              ? Number((v / scale).toFixed(6))
                              : isTemporary(v) ||
                                  (Array.isArray(v) && v.some(isTemporary))
                                ? "Temporary upload"
                                : typeof v === "string"
                                  ? v
                                  : JSON.stringify(v)}
                          </b>
                        </div>
                      );
                    }),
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
                    <p>
                      {quote.funding?.unavailable ??
                        "Paid from the shared Monid wallet. Each step needs approval."}
                    </p>
                  </div>
                )}
              </div>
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
                  design={resolveIcon(quote.title, quote.icon ?? result.icon)}
                  title={quote.title}
                  source={quote.source}
                  count={result.assets?.length ?? result.rows.length}
                  edit={() => edit()}
                  minimize={() => switchApp()}
                >
                  <Origin quote={quote} />
                  {steps.some(
                    (s) => s.quote.price > 0 && s.phase === "done",
                  ) && (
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
                  {result.assets?.length ? (
                    <StudioResults
                      result={result}
                      quote={quote}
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
                      <h2>No matches found</h2>
                      <p>Try different inputs or another public source.</p>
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
          apps={apps}
          active={id}
          open={switchApp}
          goal={current ? "" : goal}
          ready={flow.ready && !busy}
          preview={setPreview}
          choose={(text) => {
            if (current) return switchApp(undefined, text);
            voice.reset();
            setError("");
            setGoal(text);
          }}
        />
      )}
    </div>
  );
}
