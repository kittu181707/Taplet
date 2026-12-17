import dynamic from "next/dynamic";
import { canSaveStudioText, isTemporary, surface } from "@/lib/studio";
import { useEffect, useId, useRef, useState } from "react";
import {
  Bookmark,
  ArrowRight,
  ArrowLeft,
  Clock3,
  FileDown,
  Trash2,
  X,
  RotateCw,
  PencilLine,
  Check,
  ChevronDown,
  LoaderCircle,
} from "lucide-react";
import { dollars, maxWorkspaceRequestBytes } from "@/lib/workspace";
import type { Quote, VersionRef, ToolInput, Guide } from "@/lib/workspace";
import type { Opened, Summary } from "@/lib/library";
import { AppMark } from "./lazy-icons";
import { post, reference, type useFlow } from "./use-flow";

const StudioForm = dynamic(() => import("./studio").then((m) => m.StudioForm));

export type Panel = "save" | "list" | "rerun" | null;
const date = (t: number) =>
  new Date(t).toLocaleString(undefined, {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });
type Flow = ReturnType<typeof useFlow>;
function Version({
  v,
  latest = false,
  onOpen,
}: {
  v: Summary;
  latest?: boolean;
  onOpen: () => void;
}) {
  const caption = useId();
  return (
    <div className="version resume-version" data-latest={latest || undefined}>
      <div className="versionline">
        <div className="resume-version-caption" id={caption}>
          <b>
            {latest ? "Latest · " : ""}V{v.version}
          </b>
          <small>Saved {date(v.savedAt)}</small>
          <span className="sr-only"> {v.name}</span>
        </div>
        <button
          type="button"
          className="resume-open"
          aria-describedby={caption}
          onClick={onOpen}
        >
          Open <ArrowRight size={15} />
        </button>
      </div>
      {v.receipts.length > 0 && (
        <>
          <ol className="resume-steps" aria-label="Completed steps">
            {v.receipts.map((r, i) => (
              <li key={i}>
                <span aria-hidden="true">{String(i + 1).padStart(2, "0")}</span>
                {r.source}
              </li>
            ))}
          </ol>
          <details className="resume-details">
            <summary>
              Run details <ChevronDown size={14} />
            </summary>
            {v.receipts.map((r, i) => (
              <div className="vreceipt" key={i}>
                <span>
                  {r.source} · {r.count} {r.count === 1 ? "result" : "results"}{" "}
                  · {r.cost === null ? "Cost unknown" : dollars(r.cost)}
                </span>
                <div className="receipt-inputs">
                  {fields(r.input).map(({ section, key, value }) => (
                    <div key={section + "." + key}>
                      <small>{label(key)}</small>
                      <span>
                        {isTemporary(value)
                          ? "Temporary upload"
                          : typeof value === "string"
                            ? value
                            : JSON.stringify(value)}
                      </span>
                    </div>
                  ))}
                </div>
                <small>Retrieved {date(r.fetchedAt)}</small>
              </div>
            ))}
          </details>
        </>
      )}
    </div>
  );
}
function History({
  apps,
  open,
  remove,
  close,
}: {
  apps: Summary[];
  open: (v: Summary) => void;
  remove: (v: Summary) => void;
  close: () => void;
}) {
  const [confirm, setConfirm] = useState("");
  const latest = apps.filter(
    (a, i) => apps.findIndex((s) => s.appId === a.appId) === i,
  );
  if (!apps.length)
    return (
      <div className="empty-apps resume-empty">
        <span className="resume-empty-mark" aria-hidden="true">
          <Bookmark size={24} />
        </span>
        <h3>No saved apps yet</h3>
        <p>
          Finish a task and choose Save app. Come back here to reopen its result
          or run it with new inputs.
        </p>
        <button type="button" className="resume-secondary" onClick={close}>
          <ArrowLeft size={15} /> Back to workspace
        </button>
      </div>
    );
  return (
    <div className="app-list">
      {latest.map((app) => {
        const older = apps.filter(
          (s) => s.appId === app.appId && s.version !== app.version,
        );
        return (
          <article key={app.appId}>
            <div className="between resume-card-heading">
              <AppMark title={app.name} design={app.icon} />
              <h3>{app.name}</h3>
              <button
                className="icon"
                aria-label={"Delete " + app.name}
                onClick={() => setConfirm(app.appId)}
              >
                <Trash2 size={17} />
              </button>
            </div>
            {confirm === app.appId ? (
              <div className="confirm-delete">
                <p>
                  Delete all {app.version} versions and their saved results?
                </p>
                <div className="between">
                  <button className="subtle" onClick={() => setConfirm("")}>
                    Keep app
                  </button>
                  <button className="subtle" onClick={() => remove(app)}>
                    Delete permanently
                  </button>
                </div>
              </div>
            ) : (
              <>
                <Version v={app} latest onOpen={() => open(app)} />
                {older.length > 0 && (
                  <details className="resume-history">
                    <summary>
                      <Clock3 size={15} />
                      Earlier versions ({older.length}){" "}
                      <ChevronDown size={15} />
                    </summary>
                    {older.map((v) => (
                      <Version key={v.version} v={v} onOpen={() => open(v)} />
                    ))}
                  </details>
                )}
              </>
            )}
          </article>
        );
      })}
    </div>
  );
}

function label(s: string) {
  return s
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/[._-]+/g, " ")
    .replace(/^./, (first) => first.toUpperCase());
}
function fields(input: ToolInput) {
  return Object.entries(input).flatMap(([section, params]) =>
    Object.entries(params).map(([key, value]) => ({
      section: section as keyof ToolInput,
      key,
      value,
    })),
  );
}
type InputProps = {
  request?: string;
  quote: Pick<Quote, "input" | "parameters">;
  onReview: (data: ToolInput) => void;
  refs?: Guide["fields"];
};
export function Inputs(props: InputProps) {
  const { quote, onReview, refs } = props;
  const hints = quote.parameters;
  // Keep upstream references and legacy fields lossless. For inspected scalar
  // inputs use the same OpenUI controls as a studio, including on rerun.
  if (
    !refs &&
    hints?.length &&
    fields(quote.input).every(({ section, key }) =>
      hints.some((f) => f.section === section && f.key === key),
    )
  ) {
    const controls = hints.map((f) => ({
      ...f,
      featured: quote.input[f.section]?.[f.key] !== undefined,
    }));
    return (
      <div className="input-fields">
        <StudioForm
          studio={{
            fields: controls,
            program: surface(controls),
            provider: "",
            endpoint: "",
            metered: false,
            rate: "",
          }}
          input={quote.input}
          request={props.request}
          onReview={onReview}
        />
      </div>
    );
  }
  return <LinkedInputs {...props} />;
}
function LinkedInputs({ quote, onReview, refs }: InputProps) {
  const controls = fields(quote.input);
  for (const hint of quote.parameters ?? []) {
    if (!Object.hasOwn(quote.input[hint.section] ?? {}, hint.key))
      controls.push({ section: hint.section, key: hint.key, value: undefined });
  }
  function hintFor(section: keyof ToolInput, key: string) {
    return quote.parameters?.find(
      (f) => f.section === section && f.key === key,
    );
  }
  const [values, setValues] = useState(() =>
    controls.map(({ value }) =>
      value === undefined
        ? ""
        : typeof value === "string"
          ? value
          : JSON.stringify(value),
    ),
  );
  const [invalid, setInvalid] = useState("");
  const [links, setLinks] = useState<Record<number, string>>({});
  function review() {
    const next: ToolInput = {};
    try {
      controls.forEach(({ section, key, value }, i) => {
        const text = values[i];
        const hint = hintFor(section, key);
        if (links[i]) {
          (next[section] ??= {})[key] = links[i];
          return;
        }
        if (!text && hint?.optional) return;
        if (!text.trim()) throw Error("Fill in " + label(key) + ".");
        const parsed =
          hint?.kind === "string" || typeof value === "string"
            ? text
            : JSON.parse(text);
        if (
          value !== undefined &&
          (typeof parsed !== typeof value ||
            Array.isArray(parsed) !== Array.isArray(value))
        )
          throw Error();
        (next[section] ??= {})[key] = parsed;
      });
      if (refs && !Object.values(links).some(Boolean))
        throw Error("Choose at least one field from your selected record.");
    } catch (e) {
      setInvalid(
        e instanceof SyntaxError
          ? "Use the required input type. Lists and objects need valid JSON."
          : e instanceof Error && e.message
            ? e.message
            : "Keep the original input types.",
      );
      return;
    }
    setInvalid("");
    onReview(next);
  }
  return (
    <>
      <div className="input-fields">
        {controls.map(({ section, key, value }, i) => {
          const hint = hintFor(section, key);
          const choices =
            hint?.choices ??
            (typeof value === "boolean" || hint?.kind === "boolean"
              ? ["true", "false"]
              : undefined);
          const compact =
            !!choices?.length &&
            choices.length <= 5 &&
            choices.every((c) => c.length <= 24);
          const numeric =
            typeof value === "number" ||
            hint?.kind === "number" ||
            hint?.kind === "integer";
          const props = {
            value: values[i],
            onChange: (
              e: React.ChangeEvent<
                HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement
              >,
            ) =>
              setValues(values.map((v, j) => (j === i ? e.target.value : v))),
          };
          const sources = refs?.filter(
            (f) => f.type === (numeric ? "number" : hint?.kind),
          );
          return (
            <div key={section + "." + key}>
              {!!sources?.length && (
                <select
                  aria-label={"Source for " + label(key)}
                  value={links[i] ?? ""}
                  onChange={(e) => setLinks({ ...links, [i]: e.target.value })}
                >
                  <option value="">Enter {label(key)}</option>
                  {sources.map((f) => (
                    <option key={f.ref} value={f.ref}>
                      Use previous {label(f.name)}
                    </option>
                  ))}
                </select>
              )}
              <label>
                <span>
                  {label(key)}
                  <small>
                    {hint?.optional ? "Optional · " : ""}
                    {label(section)}
                  </small>
                </span>
                {links[i] || compact ? null : choices ? (
                  <select {...props}>
                    <option value="">
                      {hint?.optional ? "Use default" : "Choose a value"}
                    </option>
                    {choices.map((choice) => (
                      <option key={choice}>{choice}</option>
                    ))}
                  </select>
                ) : typeof value === "object" || String(value).length > 72 ? (
                  <textarea {...props} rows={3} />
                ) : (
                  <input
                    {...props}
                    type={numeric ? "number" : "text"}
                    min={hint?.min}
                    max={hint?.max}
                    step={hint?.kind === "integer" ? 1 : "any"}
                    placeholder={hint?.optional ? "Use default" : undefined}
                  />
                )}
              </label>
              {!links[i] && choices && compact && (
                <div
                  className="choices"
                  role="group"
                  aria-label={label(key) + " options"}
                >
                  {choices.map((c) => (
                    <button
                      type="button"
                      key={c}
                      aria-pressed={values[i] === c}
                      onClick={() => {
                        setValues(
                          values.map((v, j) =>
                            j === i ? (v === c && hint?.optional ? "" : c) : v,
                          ),
                        );
                        setInvalid("");
                      }}
                    >
                      {c}
                    </button>
                  ))}
                </div>
              )}
            </div>
          );
        })}
        {!controls.length && <p>This tool needs no parameters.</p>}
      </div>
      {invalid && <p role="alert">{invalid}</p>}
      <button className="primary" onClick={review}>
        Review fresh quote <ArrowRight size={16} />
      </button>
    </>
  );
}

export function Library({
  appName,
  nameApp,
  flow,
  panel,
  setPanel,
  onOpen,
  onDelete,
}: {
  appName: string;
  nameApp: (name: string) => void;
  flow: Flow;
  panel: Panel;
  setPanel: (p: Panel) => void;
  onOpen: (data: Opened) => void | Promise<void>;
  onDelete: (appId: string) => void;
}) {
  const { savedApp, steps, index, result, quote, busy } = flow;
  const dialog = useRef<HTMLDialogElement>(null);
  const nameInput = useRef<HTMLInputElement>(null);
  const [items, setItems] = useState<Summary[]>();
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [name, setName] = useState("");
  const [copy, setCopy] = useState(false);
  const first = steps[0]?.quote;
  const fileLinks = steps.some((step) =>
    step.result?.assets?.some((asset) => asset.url?.startsWith("https://")),
  );
  const [message, setMessage] = useState("");
  useEffect(() => {
    if (!panel) {
      dialog.current?.close();
      return;
    }
    if (!dialog.current?.open) dialog.current?.showModal();
    if (panel === "save") nameInput.current?.select();
    setMessage("");
    setError("");
    setCopy(false);
    if (panel !== "list") return;
    const controller = new AbortController();
    setItems(undefined);
    setPending(true);
    post<Summary[]>({ action: "list" }, controller.signal)
      .then((list) => {
        if (!controller.signal.aborted) setItems(list);
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError(e.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setPending(false);
      });
    return () => controller.abort();
  }, [panel]);
  useEffect(() => {
    setMessage("");
  }, [quote?.id, steps]);
  async function act(work: () => Promise<void>) {
    if (pending) return;
    setPending(true);
    setError("");
    try {
      await work();
      setPanel(null);
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "Couldn’t complete this action. Please retry.",
      );
    } finally {
      setPending(false);
    }
  }
  function openSave() {
    setName(
      savedApp?.name ?? (appName.trim() || first?.source?.slice(0, 80) || ""),
    );
    setPanel("save");
  }
  function save() {
    if (pending || !name.trim()) return;
    const snapshot = flow.snapshot();
    if (
      snapshot.some((s) => s.textEdits?.some((e) => !canSaveStudioText(e.text)))
    ) {
      setError(
        "Use 32,000 characters or fewer per text edit and remove non-printing characters before saving.",
      );
      return;
    }
    const request = {
      action: "save",
      publicName: true,
      name: name.trim(),
      ref: savedApp && !copy ? reference(savedApp) : undefined,
      steps: snapshot,
      index,
    };
    const bytes = new TextEncoder().encode(JSON.stringify(request)).byteLength;
    if (bytes > maxWorkspaceRequestBytes) {
      setError(
        `This save is ${Math.ceil(bytes / 1000)} KB (limit: ${maxWorkspaceRequestBytes / 1000} KB). Close this dialog and shorten or undo some result edits, then try again. Your edits are still in the workspace.`,
      );
      return;
    }
    return act(async () => {
      const ref = await post<VersionRef>(request);
      flow.setSavedApp(ref);
      setMessage("Saved");
    });
  }
  function open(v: Summary) {
    return act(async () =>
      onOpen(await post<Opened>({ action: "open", ref: reference(v) })),
    );
  }
  function remove(v: Summary) {
    return act(async () => {
      await post({ action: "delete", ref: reference(v) });
      onDelete(v.appId);
      if (v.appId === savedApp?.appId) flow.reset(true);
      setMessage("Deleted " + v.name);
    });
  }
  function review(input: ToolInput) {
    return act(async () =>
      flow.review(
        await post<Quote>(
          savedApp
            ? {
                action: "rerun",
                ref: reference(savedApp),
                input,
              }
            : {
                action: "plan",
                goal: flow.goal,
                budget: flow.budget,
                selection: {
                  input,
                  key: first?.studio?.key,
                  query: first?.discovery,
                  studio: {
                    provider: first?.provider,
                    endpoint: first?.endpoint,
                  },
                },
              },
        ),
      ),
    );
  }
  return (
    <>
      {result && !busy && (
        <div className="save-strip">
          <div className="save-info">
            {savedApp ? (
              <>
                <span>
                  <Check size={14} />
                  {message === "Saved" ? "Saved · " : ""}
                  {savedApp.name} · V{savedApp.version}
                </span>
              </>
            ) : (
              <label className="result-name">
                <PencilLine size={15} aria-hidden />
                <input
                  aria-label="Name this app"
                  placeholder="Name your app"
                  maxLength={80}
                  value={appName}
                  onChange={(e) => nameApp(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                      e.preventDefault();
                      openSave();
                    }
                  }}
                />
              </label>
            )}
            <small>
              {date(result.fetchedAt)} ·{" "}
              {savedApp ? "Last saved version" : "1h session"}
            </small>
          </div>
          <div className="save-actions">
            {(savedApp || first?.studio?.key) && (
              <button className="subtle" onClick={() => setPanel("rerun")}>
                <RotateCw size={15} />
                Run again
              </button>
            )}
            <button className="save-button" onClick={openSave}>
              <Bookmark size={16} />
              {savedApp ? "Save version" : "Save app"}
            </button>
          </div>
        </div>
      )}
      {message.startsWith("Deleted") && (
        <p className="notice" role="status">
          {message}
        </p>
      )}
      <dialog
        className="library"
        data-panel={panel ?? undefined}
        aria-labelledby="library-title"
        ref={dialog}
        onKeyDownCapture={(event) => {
          if (event.key === "Escape" && !pending) {
            event.preventDefault();
            setPanel(null);
          }
        }}
        onCancel={(e) => {
          e.preventDefault();
          if (!pending) setPanel(null);
        }}
      >
        <div className="between library-heading">
          <div>
            <span className="library-kicker">
              {panel === "list" ? "Workspace library" : "Keep working"}
            </span>
            <h2 id="library-title">
              {panel === "list"
                ? "Saved apps"
                : panel === "save"
                  ? savedApp
                    ? "Save a version"
                    : "Save app"
                  : "Run again"}
            </h2>
          </div>
          <button
            className="icon"
            aria-label="Close saved apps"
            disabled={pending}
            onClick={() => setPanel(null)}
          >
            <X size={20} />
          </button>
        </div>
        {pending && (
          <p className="library-pending" role="status">
            <LoaderCircle size={18} className="spin" />
            {panel === "rerun"
              ? "Checking the live schema and price…"
              : "Working…"}
          </p>
        )}
        <fieldset disabled={pending}>
          {panel === "list" && (
            <>
              <p className="library-privacy">
                Your results and edits stay in this browser for 30 days after
                your last visit.
              </p>
              {!pending && items && (
                <History
                  apps={items}
                  open={open}
                  remove={remove}
                  close={() => setPanel(null)}
                />
              )}
            </>
          )}
          {panel === "save" && (
            <form
              onSubmit={(event) => {
                event.preventDefault();
                void save();
              }}
            >
              <p>
                Everyone can see the app name on Home and start a fresh run.
                Only this browser can reopen your results and edits.
              </p>
              {fileLinks && (
                <p className="library-file-note">
                  <FileDown size={16} />
                  <span>
                    Providers may expire file links even after you save.
                    Download any files you want to keep.
                  </span>
                </p>
              )}
              <div className="input-fields">
                <label>
                  App name
                  <input
                    ref={nameInput}
                    maxLength={80}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                  />
                </label>
              </div>
              {savedApp && (
                <label className="copy-toggle">
                  <input
                    type="checkbox"
                    checked={copy}
                    onChange={(e) => setCopy(e.target.checked)}
                  />{" "}
                  Save as a separate app
                </label>
              )}
              <button type="submit" className="primary" disabled={!name.trim()}>
                <Bookmark size={16} />
                {savedApp && !copy ? "Save new version" : "Save to library"}
              </button>
            </form>
          )}
          {panel === "rerun" && first && (
            <>
              <div className="library-rerun-start">
                <span className="library-rerun-mark" aria-hidden="true">
                  <RotateCw size={19} />
                </span>
                <div>
                  <small>Start with step 1</small>
                  <strong>{first.source}</strong>
                </div>
              </div>
              <p className="library-rerun-intro">
                Edit the inputs below, then review a fresh quote. Reviewing
                doesn’t run the tool.
                {(steps.length > 1 || first.remaining) &&
                  " Later steps use the new result and need their own quote."}
                {savedApp && " A successful run saves a new version."}
              </p>
              {result && (
                <div className="library-keep">
                  <p>Keep the current layout and edits before rerunning.</p>
                  <button
                    type="button"
                    className="resume-secondary"
                    onClick={openSave}
                  >
                    <Bookmark size={15} />
                    {savedApp ? "Save current version" : "Save current app"}
                  </button>
                </div>
              )}
              {first.studio ? (
                <StudioForm
                  studio={first.studio}
                  input={first.input}
                  onReview={review}
                />
              ) : (
                <Inputs quote={first} onReview={review} />
              )}
            </>
          )}
        </fieldset>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
      </dialog>
    </>
  );
}
