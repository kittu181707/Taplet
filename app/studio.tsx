"use client";
import React, {
  createContext,
  useContext,
  useEffect,
  useId,
  useState,
  useRef,
  type ReactNode,
} from "react";
import {
  action,
  reactive,
  useStateField,
  useTriggerAction,
  createLibrary,
  defineComponent,
  Renderer,
  useRenderNode,
} from "@openuidev/react-lang";
import { z } from "zod";
import {
  CircleHelp,
  Timer,
  Pencil,
  ArrowRight,
  Upload,
  AudioLines,
  ImageIcon,
  Film,
  Files,
  Plus,
  Minus,
  ChevronDown,
  Download,
  Copy,
  Check,
  LoaderCircle,
  FileText,
  Link2,
  X,
  SlidersHorizontal,
  RotateCcw,
  Search,
  ArrowDown,
  ArrowUp,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
} from "lucide-react";
import {
  caption,
  controlName,
  composition,
  layouts,
  aspect,
  decodeControl,
  encodeControl,
  inputLabel,
  measurementScale,
  durationInput,
  kinds,
  timedCues,
  reviewKinds,
  outputPlan,
  passages,
  durationScale,
  isTemporary,
  type Control,
  type Asset,
  type Studio,
  type StudioTextEdit,
} from "@/lib/studio";
import type { ToolInput, Quote, Result } from "@/lib/workspace";
import { inputIssue, numericStops, requestOptions } from "@/lib/input-options";
import { textView } from "@/lib/text-workspace";
import { TextWorkspace, DocumentPreview } from "./text-workspace";
import { MediaDeck, Picture } from "./media";
import { stageFile, uploadLimit } from "@/lib/upload";
import { post } from "./use-flow";
import { readBalance } from "./dashboard";
import { dollars } from "@/lib/workspace";

type FileItem = { file: File; src: string };
type Binding = {
  field: Control;
  suggestions?: string[];
  issue?: string;
  value: string;
  set: (s: string) => void;
  files?: FileItem[];
  attach: (f: File[]) => void;
  measure: (n: number) => void;
};
const form = createContext<Binding[]>([]);
const output = createContext<Asset[]>([]);
type Handoff = (asset: Asset, index: number) => ReactNode;
const handoff = createContext<Handoff | undefined>(undefined);
const textEditor = createContext<{
  edits?: StudioTextEdit[];
  update: (index: number, text: string) => void;
}>({ update: () => {} });
const originalMedia = createContext<{ kind?: Control["file"]; url: string }>({
  url: "",
});
// OpenUI registers components by schema identity. Give each control its own schema.
const position = () => z.object({ index: z.string() });
function useBinding(i: string) {
  return useContext(form)[Number(i)];
}
function player(
  kind: string,
  url: string,
  label: string,
  onMeasure?: (n: number) => void,
) {
  if (kind === "audio" || kind === "video")
    return (
      <MediaDeck
        key={url}
        video={kind === "video"}
        src={url}
        label={label}
        onMeasure={onMeasure}
      />
    );
  if (kind === "image") return <Picture key={url} src={url} label={label} />;
  return null;
}
const outputStyles = {
  audio: { icon: AudioLines, item: "Audio" },
  video: { icon: Film, item: "Video" },
  image: { icon: ImageIcon, item: "Image" },
  text: { icon: FileText, item: "Text" },
  document: { icon: Files, item: "Document" },
};

function workspaceName(view: ReturnType<typeof textView>) {
  if (view?.kind === "RowTable") return "Table";
  if (view?.kind === "Outline") return "Outline";
  if (view?.kind === "TaskList")
    return view.items.every((i) => i.done !== undefined) ? "Checklist" : "List";
}
function AssetHeading({
  kind,
  title,
}: {
  kind: Asset["kind"];
  title?: string;
}) {
  const { icon: Icon, item } = outputStyles[kind];
  return (
    <div className="asset-heading">
      <Icon size={17} aria-hidden="true" /> <strong>{title ?? item}</strong>
    </div>
  );
}

function Field({
  field,
  children,
  descriptionId,
  after,
}: {
  after?: ReactNode;
  field: Control;
  children: ReactNode;
  descriptionId?: string;
}) {
  const bindings = useContext(form);
  const index = bindings.findIndex((b) => b.field === field);
  const binding = bindings[index];
  const issue = binding?.issue;
  const [showHelp, explain] = useState(false);
  const labelNote =
    binding &&
    field.initial !== undefined &&
    binding.value === field.initial &&
    !binding.files?.length
      ? "Default"
      : field.optional
        ? "Optional"
        : undefined;
  const baseId = useId();
  const labelId = baseId + "-label";
  const helpId = descriptionId ?? baseId + "-help";
  const isEntry = controlName(field) === "Entry";

  return (
    <div
      className="studio-field"
      data-control={controlName(field)}
      data-field-index={index >= 0 ? index : undefined}
      role={!isEntry && field.help ? "group" : undefined}
      aria-labelledby={!isEntry && field.help ? labelId : undefined}
      aria-describedby={!isEntry && field.help ? helpId : undefined}
    >
      <div className="studio-field-body">
        <span className="studio-label-line">
          <strong id={labelId}>
            {inputLabel(field)}
            {!field.optional && <span aria-label="required"> *</span>}
          </strong>
          {labelNote && (
            <small className="studio-field-note">{labelNote}</small>
          )}
          {field.help && (
            <button
              type="button"
              className="field-hint"
              aria-label={"About " + inputLabel(field)}
              aria-expanded={showHelp}
              aria-controls={helpId}
              onClick={() => explain(!showHelp)}
            >
              <CircleHelp size={15} />
            </button>
          )}
        </span>
        {field.help && (
          <small hidden={!showHelp} id={helpId} className="field-help">
            {field.help}
          </small>
        )}
        {children}
      </div>
      {issue && (
        <small className="field-issue" role="alert">
          {issue}
        </small>
      )}
      {after}
    </div>
  );
}
function UploadArtwork({
  kind,
  icon: Icon,
}: {
  kind: Control["file"];
  icon: typeof AudioLines;
}) {
  if (kind === "audio")
    return (
      <span className="ribbon" aria-hidden>
        {Array.from({ length: 23 }, (_, i) => (
          <i key={i} style={{ "--band": i } as React.CSSProperties} />
        ))}
      </span>
    );
  return (
    <span className="fan" aria-hidden>
      <i />
      <i />
      <i>
        <Icon size={27} strokeWidth={1.65} />
      </i>
    </span>
  );
}
function FileControl({
  field: f,
  value,
  set,
  files,
  suggestions,
  attach,
  measure,
}: Binding) {
  const [link, toggle] = useState(!!value);
  const [over, hover] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  // A staging cap is not a promise that this provider will accept the file.
  const limit =
    f.maxBytes == null ? undefined : Math.min(uploadLimit, f.maxBytes);
  const accept =
    f.accept?.join(",") ??
    (f.file === "document"
      ? ".pdf,.txt,.csv,.md,.docx,.pptx,.xlsx"
      : f.file === "file"
        ? undefined
        : f.file + "/*");
  const Icon =
    f.file === "audio"
      ? AudioLines
      : f.file === "image"
        ? ImageIcon
        : f.file === "video"
          ? Film
          : f.file === "document"
            ? FileText
            : Files;
  function add(list: FileList | null) {
    if (!list?.length) return;
    attach([...(files ?? []).map((x) => x.file), ...Array.from(list)]);
  }
  return (
    <Field
      field={f}
      after={
        !files?.length &&
        !value && (
          <RequestChips
            field={f}
            options={suggestions}
            choose={(link) => {
              toggle(true);
              set(link);
            }}
          />
        )
      }
    >
      <div className="file-box" data-kind={f.file} data-over={over}>
        <input
          hidden
          ref={input}
          type="file"
          multiple={f.many}
          aria-label={"Upload " + caption(f.key)}
          accept={accept}
          onChange={(e) => {
            add(e.target.files);
            e.target.value = "";
          }}
        />
        {files?.length ? (
          <>
            {files.map(({ file, src }, index) => (
              <div className="file-preview" key={src}>
                <div className="file-row">
                  <Icon size={17} />
                  <span>{file.name}</span>
                  <small>{(file.size / 1e6).toFixed(2)} MB</small>
                  <button
                    type="button"
                    aria-label="Remove file"
                    onClick={() =>
                      attach(
                        files.filter((_, i) => i !== index).map((x) => x.file),
                      )
                    }
                  >
                    <X size={16} />
                  </button>
                </div>
                {player(
                  file.type.split("/")[0],
                  src,
                  "Original",
                  files.length === 1 ? measure : undefined,
                )}
                <DocumentPreview source={file} />
              </div>
            ))}
            {f.many && files.length < (f.maxItems ?? Infinity) && (
              <button
                type="button"
                className="change-input"
                onClick={() => input.current?.click()}
              >
                <Plus size={14} />
                Add another file
              </button>
            )}
          </>
        ) : link ? (
          f.many ? (
            <textarea
              aria-label={caption(f.key)}
              rows={3}
              placeholder="One HTTPS link per line"
              value={value}
              onChange={(e) => set(e.target.value)}
            />
          ) : (
            <input
              aria-label={caption(f.key)}
              type="url"
              placeholder="https://"
              value={value}
              onChange={(e) => set(e.target.value)}
            />
          )
        ) : (
          <button
            type="button"
            className="file-drop"
            onDragOver={(e) => {
              e.preventDefault();
              hover(true);
            }}
            onDragLeave={() => hover(false)}
            onDrop={(e) => {
              e.preventDefault();
              hover(false);
              add(e.dataTransfer.files);
            }}
            onClick={() => input.current?.click()}
          >
            <UploadArtwork kind={f.file} icon={Icon} />
            <span>
              <b>
                <Upload size={16} aria-hidden="true" />
                {over
                  ? "Drop to attach"
                  : "Choose " + (f.file === "file" ? "a file" : f.file)}
              </b>
              <small>
                {f.many ? "Drop files" : "Drop a file"} here
                {limit === undefined
                  ? ""
                  : ` · up to ${limit / 1e6} MB${f.many ? " each" : ""}`}
              </small>
            </span>
          </button>
        )}
        {!files?.length && (
          <button
            type="button"
            className="change-input"
            onClick={() => {
              toggle(!link);
              set("");
            }}
          >
            {link ? <Upload size={14} /> : <Link2 size={14} />}
            {link ? "Upload a file" : "Paste a link"}
          </button>
        )}
      </div>
    </Field>
  );
}
function FrameControl({ field: f, value, set }: Binding) {
  const images = useContext(form).flatMap(
    (b) => b.files?.filter((item) => item.file.type.startsWith("image/")) ?? [],
  );
  const photo = images.length === 1 ? images[0].src : undefined;
  const ratio = aspect(value);
  const flipped =
    ratio && ratio !== 1
      ? f.choices?.find((item) => aspect(item) === 1 / ratio)
      : undefined;
  return (
    <Field field={f}>
      {ratio && (
        <div className="frame-stage">
          <div
            className="frame-guide"
            style={{
              width: Math.min(140, ratio * 112),
              height: Math.min(112, 140 / ratio),
            }}
          >
            {photo && <img src={photo} alt="" />}
          </div>
          <div>
            <small>Frame preview</small>
            <strong>{value}</strong>
            {flipped && (
              <button type="button" onClick={() => set(flipped)}>
                <RotateCcw size={13} />
                Flip to {flipped}
              </button>
            )}
          </div>
        </div>
      )}
      <div className="studio-frames" role="group" aria-label={caption(f.key)}>
        {f.choices?.map((option) => {
          const ratio = aspect(option);
          const w = ratio ? Math.max(4, Math.min(1, ratio) * 27) : 23;
          const h = ratio ? Math.max(4, Math.min(1, 1 / ratio) * 27) : 23;
          return (
            <button
              key={option}
              type="button"
              aria-pressed={value === option}
              onClick={() => set(f.optional && value === option ? "" : option)}
            >
              <span aria-hidden>
                <i
                  style={{
                    width: w,
                    height: h,
                    borderStyle: ratio ? "solid" : "dashed",
                  }}
                />
              </span>
              {caption(option)}
            </button>
          );
        })}
      </div>
    </Field>
  );
}
function ChoiceLabel({ option }: { option: string }) {
  return /^#(?:[a-f0-9]{3}|[a-f0-9]{6})$/i.test(option) ? (
    <>
      <i
        aria-hidden
        className="option-color"
        style={{ backgroundColor: option }}
      />
      {option}
    </>
  ) : (
    caption(option)
  );
}

function PickList({ field: f, value, set }: Binding) {
  const item = f.item!;
  const picked: unknown[] = value ? JSON.parse(value) : [];
  const full = picked.length >= (f.maxItems ?? Infinity);
  function update(next: unknown[]) {
    set(next.length ? JSON.stringify(next) : "");
  }
  const remove = (index: number) =>
    update(picked.filter((_, i) => i !== index));
  return (
    <Field field={f}>
      <div
        className="studio-pills option-set"
        role="group"
        aria-label={caption(f.key)}
      >
        {item.choices!.map((option) => {
          const index = picked.findIndex((v) => String(v) === option);
          const selected = !!f.uniqueItems && index >= 0;
          return (
            <button
              type="button"
              key={option}
              aria-pressed={f.uniqueItems ? selected : undefined}
              disabled={full && !selected}
              onClick={() =>
                selected
                  ? remove(index)
                  : update([...picked, decodeControl(item, option)])
              }
            >
              {selected ? (
                <Check size={14} />
              ) : (
                !f.uniqueItems && <Plus size={14} />
              )}
              <ChoiceLabel option={option} />
            </button>
          );
        })}
      </div>
      {!f.uniqueItems && !!picked.length && (
        <div className="picked-order">
          {picked.map((v, i) => (
            <button
              type="button"
              key={i}
              aria-label={"Remove " + String(v) + " at position " + (i + 1)}
              onClick={() => remove(i)}
            >
              <small>{i + 1}</small> {String(v)} <X size={13} />
            </button>
          ))}
        </div>
      )}
      <small>
        {picked.length}
        {f.maxItems != null ? " / " + f.maxItems : ""} selected
        {f.minItems && picked.length < f.minItems
          ? " · minimum " + f.minItems
          : ""}
      </small>
    </Field>
  );
}

function ChoicesControl({ field: f, value, set }: Binding) {
  const options = f.choices ?? ["true", "false"];
  const [expanded, expand] = useState(false);
  const compact = options.length > 6 && !expanded;
  const visible = compact
    ? options.filter((o, i) => i < 3 || o === value)
    : options;
  return (
    <Field field={f}>
      {options.length <= 16 && options.every((o) => o.length <= 48) ? (
        <div className="studio-pills" role="group" aria-label={caption(f.key)}>
          {visible.map((o) => (
            <button
              key={o}
              type="button"
              aria-pressed={value === o}
              onClick={() => set(f.optional && value === o ? "" : o)}
            >
              {value === o && <Check size={13} />}
              {f.kind === "boolean" ? (
                o === "true" ? (
                  "On"
                ) : (
                  "Off"
                )
              ) : (
                <ChoiceLabel option={o} />
              )}
            </button>
          ))}
          {options.length > 6 && (
            <button
              className="more-options"
              type="button"
              aria-expanded={expanded}
              onClick={() => expand(!expanded)}
            >
              {expanded
                ? "Show less"
                : "+" + (options.length - visible.length) + " more"}
              <ChevronDown size={14} />
            </button>
          )}
        </div>
      ) : (
        <select
          aria-label={caption(f.key)}
          value={value}
          onChange={(e) => set(e.target.value)}
        >
          <option value="">Choose…</option>
          {options.map((o) => (
            <option key={o} value={o}>
              {caption(o)}
            </option>
          ))}
        </select>
      )}
    </Field>
  );
}
// A native range steps from min. Schema multiples are measured from zero, so
// shift the endpoints to the first and last valid values before using it.
function steppedEdge(
  bound: number | undefined,
  step: number | undefined,
  upper = false,
) {
  if (bound === undefined || !step) return bound;
  const tick = bound / step;
  const tolerance = Math.min(
    1e-8,
    Number.EPSILON * Math.max(1, Math.abs(tick)) * 4,
  );
  const index = upper
    ? Math.floor(tick + tolerance)
    : Math.ceil(tick - tolerance);
  return Number.isSafeInteger(index)
    ? Number((index * step).toPrecision(15))
    : bound;
}
// Only collapse metadata that the local media player can actually measure.
function measuredSource(bindings: Binding[]) {
  const sources = bindings.filter(({ field }) => field.file);
  if (bindings.filter(({ field }) => measurementScale(field)).length > 1)
    return;
  if (sources.length !== 1 || sources[0].field.many) return;
  const kind = sources[0].field.file;
  if (kind === "audio" || kind === "video") return sources[0];
}
function QuantityControl({ field: f, value, set, issue }: Binding) {
  const bindings = useContext(form);
  const source =
    measurementScale(f) &&
    bindings.some((b) => b.field === f) &&
    measuredSource(bindings);
  const [editing, edit] = useState(false);
  const scale = measurementScale(f) ?? 1;
  const step = f.step ? f.step / scale : f.kind === "integer" ? 1 : undefined;
  const min = steppedEdge(
      f.min === undefined ? undefined : f.min / scale,
      step,
    ),
    max = steppedEdge(
      f.max === undefined ? undefined : f.max / scale,
      step,
      true,
    );
  const rangeHint = useId();
  if (source && !editing && !issue && !source.value) {
    return (
      <div
        className="measured-value"
        data-field-index={bindings.findIndex((b) => b.field === f)}
      >
        <Timer size={16} aria-hidden="true" />
        <span>Duration</span>
        <button
          type="button"
          aria-label="Edit duration in seconds"
          onClick={() => edit(true)}
        >
          {value ? Number(value) + " s" : "Auto"} <Pencil size={13} />
        </button>
      </div>
    );
  }
  const stops = numericStops(f);
  const range = min !== undefined && max !== undefined && min < max;
  const attrs = {
    min,
    max,
    step: step ?? "any",
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => set(e.target.value),
  };
  const n = Number(value || min || 0);
  const adjust = (delta: number) =>
    set(
      String(
        Number(
          Math.max(
            min ?? -Infinity,
            Math.min(max ?? Infinity, n + delta * (step ?? 1)),
          ).toFixed(6),
        ),
      ),
    );
  return (
    <Field field={f}>
      <div
        className="studio-quantity"
        style={
          range
            ? ({
                "--level":
                  Math.max(0, Math.min(100, (100 * (n - min)) / (max - min))) +
                  "%",
              } as React.CSSProperties)
            : undefined
        }
      >
        {stops.length > 1 ? (
          <div
            className="studio-pills option-set"
            role="group"
            aria-label={"Set " + inputLabel(f)}
          >
            {stops.map((stop) => (
              <button
                key={stop}
                type="button"
                aria-pressed={value !== "" && Number(value) === Number(stop)}
                onClick={() =>
                  set(
                    f.optional && value !== "" && Number(value) === Number(stop)
                      ? ""
                      : stop,
                  )
                }
              >
                {stop}
              </button>
            ))}
          </div>
        ) : range ? (
          <input
            type="range"
            aria-label={"Adjust " + caption(f.key)}
            aria-describedby={f.step ? rangeHint : undefined}
            value={n}
            {...attrs}
            step={step ?? (max - min) / 100}
            onClick={(e) => {
              // Clicking the initial thumb is still an explicit choice.
              if (!value) set(e.currentTarget.value);
            }}
            onKeyDown={(e) => {
              const boundary =
                e.key === "Home" ? min : e.key === "End" ? max : undefined;
              if (boundary !== undefined) {
                e.preventDefault();
                set(String(boundary));
              }
            }}
          />
        ) : (
          <button
            type="button"
            aria-label={"Decrease " + inputLabel(f)}
            disabled={min !== undefined && n <= min}
            onClick={() => adjust(-1)}
          >
            <Minus size={15} />
          </button>
        )}
        <input
          type="number"
          aria-label={inputLabel(f)}
          placeholder={
            measurementScale(f)
              ? "Detected on upload"
              : f.optional
                ? "Auto"
                : "Value"
          }
          value={value}
          {...attrs}
        />
        {!range && (
          <button
            type="button"
            aria-label={"Increase " + inputLabel(f)}
            disabled={max !== undefined && n >= max}
            onClick={() => adjust(1)}
          >
            <Plus size={15} />
          </button>
        )}
      </div>
      {source && !source.value && (
        <button
          className="change-input"
          type="button"
          onClick={() => edit(false)}
        >
          Done
        </button>
      )}
      {(f.above !== undefined || f.below !== undefined) && (
        <small>
          {[
            f.above !== undefined ? "Greater than " + f.above / scale : "",
            f.below !== undefined ? "Less than " + f.below / scale : "",
          ]
            .filter(Boolean)
            .join(" · ")}
        </small>
      )}
      {range && f.step && stops.length <= 1 && (
        <small id={rangeHint}>
          {min} to {max}, in steps of {step}
        </small>
      )}
    </Field>
  );
}
function RequestChips({
  field,
  options,
  choose,
}: {
  field: Control;
  options?: string[];
  choose: (value: string) => void;
}) {
  if (!options?.length) return null;
  return (
    <div
      className="reuse"
      role="group"
      aria-label={"Reuse request for " + inputLabel(field)}
    >
      <small>From your request</small>
      {options.map((option) => (
        <button
          type="button"
          key={option}
          title={option}
          onClick={() => choose(option)}
        >
          <Plus size={14} />
          <span>{option}</span>
        </button>
      ))}
    </div>
  );
}
function EntryControl({ field: f, value, set, suggestions }: Binding) {
  const helpId = useId();
  const long =
    controlName(f) === "Composer" || ["object", "array"].includes(f.kind);
  const color = controlName(f) === "Swatches";
  const [working, work] = useState(false);
  const [undo, remember] = useState<{ before: string; after: string }>();
  const view = React.useMemo(
    () => (long && f.kind === "string" ? textView(value) : undefined),
    [long, f.kind, value],
  );
  const canUndo = undo && undo.after === value;
  const attrs = {
    "aria-label": caption(f.key),
    "aria-describedby": f.help ? helpId : undefined,
    value,
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      set(e.target.value),
    placeholder:
      f.kind === "array"
        ? "JSON list […]"
        : f.kind === "object"
          ? "JSON object {…}"
          : f.format === "uri"
            ? "https://"
            : caption(f.key),
    minLength: f.minLength,
    maxLength: f.maxLength,
  };
  return (
    <Field
      field={f}
      descriptionId={helpId}
      after={
        !value && <RequestChips field={f} options={suggestions} choose={set} />
      }
    >
      {long ? (
        <>
          <div className="writing">
            {(!working || !view) && <textarea rows={4} {...attrs} />}
            <div>
              <small>
                <span className="word-count">
                  {value.match(/\S+/g)?.length ?? 0} words ·{" "}
                </span>
                {Array.from(value).length}
                {f.maxLength ? " / " + f.maxLength : " characters"}
              </small>
              {view && (
                <button type="button" onClick={() => work(!working)}>
                  {working
                    ? "Edit source"
                    : view.kind === "RowTable"
                      ? "Choose rows"
                      : view.kind === "Outline"
                        ? "Choose sections"
                        : "View list"}
                </button>
              )}
              {canUndo && (
                <button
                  type="button"
                  onClick={() => {
                    set(undo.before);
                    remember(undefined);
                  }}
                >
                  Undo
                </button>
              )}
              <button
                type="button"
                disabled={!value}
                onClick={() => {
                  set("");
                  work(false);
                  remember(undefined);
                }}
              >
                Clear
              </button>
            </div>
          </div>
          {working && view && (
            <TextWorkspace
              view={view}
              key={
                view.kind === "RowTable" ? value : view.kind + view.items.length
              }
              apply={(after) => {
                remember({ before: value, after });
                set(after);
              }}
            />
          )}
        </>
      ) : color ? (
        <div className="studio-color">
          <input
            type="color"
            aria-label={"Choose " + caption(f.key)}
            value={/^#[a-f0-9]{6}$/i.test(value) ? value : "#000000"}
            onChange={(e) => set(e.target.value)}
          />
          <input {...attrs} />
        </div>
      ) : (
        <input
          type={
            f.format === "date" || f.format === "time"
              ? f.format
              : f.format === "uri"
                ? "url"
                : "text"
          }
          {...attrs}
        />
      )}
    </Field>
  );
}

function PairControl({ field: f, value, set }: Binding) {
  const parts: (number | null)[] = value ? JSON.parse(value) : [null, null];
  return (
    <Field field={f}>
      <div className="pair-input">
        {f.pair!.map((part, i) => {
          const label = f.ordered
            ? i
              ? "Maximum"
              : "Minimum"
            : i
              ? "Second"
              : "First";
          return (
            <label key={i}>
              <small>{label}</small>
              <input
                type="number"
                aria-label={inputLabel(f) + " " + label.toLowerCase()}
                min={part.min}
                max={part.max}
                step={part.step ?? (part.kind === "integer" ? 1 : "any")}
                value={parts[i] ?? ""}
                onChange={(e) => {
                  const next = [parts[0] ?? null, parts[1] ?? null];
                  next[i] =
                    e.target.value !== "" &&
                    Number.isFinite(e.target.valueAsNumber)
                      ? e.target.valueAsNumber
                      : null;
                  set(
                    next.every((n) => n === null) ? "" : JSON.stringify(next),
                  );
                }}
              />
            </label>
          );
        })}
        {value && (
          <button
            type="button"
            aria-label={"Clear " + inputLabel(f)}
            onClick={() => set("")}
          >
            <X size={16} />
          </button>
        )}
      </div>
    </Field>
  );
}

function Dictionary(binding: Binding) {
  const { field: f, value, set } = binding;
  const { tag, variants } = f.dictionary!;
  const rows: Record<string, unknown> = value ? JSON.parse(value) : {};
  const [name, rename] = useState("");
  const key = name.trim();
  const duplicate = Object.hasOwn(rows, key);
  const reserved =
    /^(?:__proto__|prototype|constructor)$|password|authorization|api[_-]?key|credential|access[_-]?token|cookie|secret|webhook/i.test(
      key,
    );
  const label = (v: Control) =>
    tag ? v.entries!.find((child) => child.key === tag)!.initial! : "";
  const update = (item: string, next: unknown) => {
    const copy = { ...rows, [item]: next };
    if (next === undefined) delete copy[item];
    set(Object.keys(copy).length ? JSON.stringify(copy) : "");
  };
  return (
    <Field field={f}>
      <div className="map-editor">
        {Object.entries(rows).map(([item, data]) => {
          const v = variants.find(
            (option) =>
              !tag ||
              label(option) === (data as Record<string, unknown>)?.[tag],
          );
          const child = v && {
            ...v,
            key: item,
            entries: v.entries?.filter((c) => c.key !== tag),
          };
          const Widget = child && widgets[controlName(child)];
          return (
            <div className="map-item" key={item}>
              <div>
                <small>{v && tag ? caption(label(v)) : ""}</small>
                <button
                  type="button"
                  aria-label={"Remove " + item}
                  onClick={() => update(item, undefined)}
                >
                  <X size={15} />
                </button>
              </div>
              {child && Widget ? (
                <Widget
                  {...binding}
                  field={child}
                  suggestions={undefined}
                  value={encodeControl(child, data)}
                  set={(text) => {
                    const next = text
                      ? decodeControl(child, text)
                      : tag
                        ? {}
                        : "";
                    update(
                      item,
                      tag ? { ...(next as object), [tag]: label(v!) } : next,
                    );
                  }}
                />
              ) : (
                <small>Remove this unsupported entry to continue.</small>
              )}
            </div>
          );
        })}
        <div className="map-new">
          <input
            aria-label={"New name in " + inputLabel(f)}
            placeholder="Entry name"
            maxLength={90}
            value={name}
            onChange={(e) => rename(e.target.value)}
          />
          <div>
            {variants.map((v) => (
              <button
                type="button"
                key={label(v)}
                disabled={!key || duplicate || reserved}
                title={v.help}
                onClick={() => {
                  update(key, tag ? { [tag]: label(v) } : "");
                  rename("");
                }}
              >
                <Plus size={14} />
                {tag ? caption(label(v)) : "Add"}
              </button>
            ))}
          </div>
          {duplicate || reserved ? <small>Choose another name.</small> : null}
        </div>
      </div>
    </Field>
  );
}

function Structured(binding: Binding) {
  const { field: f, value, set } = binding;
  const list = !!f.item;
  const data = value ? JSON.parse(value) : list ? [] : {};
  const fields: Control[] = list
    ? data.map((_: unknown, i: number) => ({
        ...f.item!,
        key: caption(f.key) + " " + (i + 1),
      }))
    : f.entries!;
  return (
    <Field field={f}>
      <div className="studio-group">
        {fields.map((child, i) => {
          const key = list ? i : child.key;
          // Nested schema defaults are metadata, not values in the object.
          const unset = data[key] == null;
          const render = widgets[controlName(child)];
          const update = (text: string) => {
            const copy = list ? [...data] : { ...data };
            if (!text && !list) delete copy[key];
            else {
              try {
                copy[key] = text ? decodeControl(child, text) : null;
              } catch {
                copy[key] = text;
              }
            }
            set(Object.keys(copy).length ? JSON.stringify(copy) : "");
          };
          return (
            <div className="group-row" key={String(key)}>
              {React.createElement(render, {
                ...binding,
                field: child,
                suggestions: undefined,
                value: unset ? "" : encodeControl(child, data[key]),
                set: update,
              })}
              {unset && !child.optional && child.initial !== undefined && (
                <small>Not set</small>
              )}
              {list && (
                <button
                  type="button"
                  aria-label={"Remove item " + (i + 1)}
                  onClick={() => {
                    data.splice(i, 1);
                    set(data.length ? JSON.stringify(data) : "");
                  }}
                >
                  <X size={14} />
                </button>
              )}
            </div>
          );
        })}
        {list && data.length < (f.maxItems ?? Infinity) && (
          <button
            type="button"
            className="add-item"
            onClick={() =>
              set(
                JSON.stringify([
                  ...data,
                  f.item?.initial
                    ? decodeControl(f.item, f.item.initial)
                    : null,
                ]),
              )
            }
          >
            <Plus size={14} />
            Add item
          </button>
        )}
      </div>
    </Field>
  );
}
const widgets: Record<string, React.ComponentType<Binding>> = {
  Attachment: FileControl,
  Dictionary,
  Pair: PairControl,
  Choices: ChoicesControl,
  Frames: FrameControl,
  Quantity: QuantityControl,
  Composer: EntryControl,
  Entry: EntryControl,
  Calendar: EntryControl,
  Swatches: EntryControl,
  Group: Structured,
  Collection: Structured,
  PickList,
};
const controls = Object.entries(widgets).map(([name, Widget]) =>
  defineComponent({
    name,
    description: "Typed " + name + " bound to the inspected schema",
    props: position(),
    component: ({ props }) => <Widget {...useBinding(props.index)} />,
  }),
);

// The generated node has no free-text props. Every change goes through
// the same field bindings as a manual edit, never an upload or a run.
const RequestFit = defineComponent({
  name: "RequestFit",
  description:
    "Apply verified details from the request, individually or together",
  props: z.object({}),
  component: function RequestFit() {
    const bindings = useContext(form);
    const [before, remember] = useState<Record<number, string>>({});
    const choices = bindings.flatMap(({ field, value }, i) => {
      const target = field.reuse;
      if (!target) return [];
      const active = value === target;
      const fresh = !value || value === field.initial;
      if (!active && !fresh) return [];
      return [{ field, i, target, active, value }];
    });
    if (!choices.length) return null;
    const waiting = choices.filter((c) => !c.active);
    const applied = choices.filter(
      (c) => c.active && Object.hasOwn(before, c.i),
    );
    function apply(items: typeof choices) {
      const next = { ...before };
      for (const c of items) {
        if (c.active) {
          if (!Object.hasOwn(before, c.i)) continue;
          bindings[c.i].set(before[c.i]);
          delete next[c.i];
        } else {
          next[c.i] = c.value;
          bindings[c.i].set(c.target);
        }
      }
      remember(next);
    }
    return (
      <div className="request-fit" role="group" aria-label="From your request">
        <div className="request-actions">
          <strong>From your request</strong>
          {waiting.length > 1 && (
            <button type="button" onClick={() => apply(waiting)}>
              Use all {waiting.length}
            </button>
          )}
          {!!applied.length && (
            <button type="button" onClick={() => apply(applied)}>
              <RotateCcw size={13} /> Undo
            </button>
          )}
        </div>
        <div className="request-options">
          {choices.map((c) => (
            <button
              type="button"
              key={c.i}
              aria-pressed={c.active}
              disabled={c.active && !Object.hasOwn(before, c.i)}
              onClick={() => apply([c])}
            >
              {c.active ? <Check size={15} /> : <Plus size={15} />}
              <span>
                <small>{inputLabel(c.field)}</small>{" "}
                {c.field.kind === "boolean"
                  ? c.target === "true"
                    ? "On"
                    : "Off"
                  : c.target}
              </span>
            </button>
          ))}
        </div>
      </div>
    );
  },
});
const Controls = defineComponent({
  name: "Controls",
  description:
    "Canvas with an input and settings rail, a compact parameter grid, or a focused vertical editor",
  props: z.object({
    children: z.array(z.any()),
    layout: z.enum(layouts).optional(),
    lead: z.string().optional(),
  }),
  component: ({ props }) => {
    const render = useRenderNode(),
      bindings = useContext(form);
    const [search, filter] = useState("");
    const { layout, hero, side, extra } = composition(
      bindings.map((b) => b.field),
      props.layout,
      props.lead?.split(",").map(Number),
    );
    const controlsFor = (indexes: number[]) =>
      render(indexes.map((i) => props.children[i]));
    // Respect the selected OpenUI layout without letting optional tweaks crowd out needed inputs.
    const need = (i: number) => !bindings[i].field.optional;
    const source = measuredSource(bindings);
    const automatic = (i: number) =>
      !!source && !!measurementScale(bindings[i].field);
    const primary = [
      ...hero.filter(need),
      ...hero.filter((i) => !need(i)),
    ].filter((i) => !automatic(i));
    primary.push(...[...hero, ...side].filter(automatic));
    const required = side.filter((i) => need(i) && !automatic(i));
    const optional = side.filter((i) => !need(i) && !automatic(i));
    const featured = optional.filter(
      (i, k) => k < 2 || bindings[i].field.reuse,
    );
    const more = [...optional.filter((i) => !featured.includes(i)), ...extra];
    const term = search.trim().toLowerCase();
    const issueIndex = bindings.findIndex((b) => b.issue);
    useEffect(() => {
      if (issueIndex >= 0) filter("");
    }, [issueIndex]);
    const matching = more.filter((i) => {
      const b = bindings[i],
        f = b.field;
      return (
        b.issue ||
        !term ||
        [inputLabel(f), f.key, f.help, ...(f.choices ?? [])]
          .join(" ")
          .toLowerCase()
          .includes(term)
      );
    });
    const changed = more.filter(
      (i) =>
        bindings[i].files?.length ||
        bindings[i].value !== (bindings[i].field.initial ?? ""),
    ).length;
    const split = layout === "canvas" && required.length + featured.length > 0;
    return (
      <div
        className="studio-controls"
        data-layout={layout}
        data-split={split}
        data-solo={
          !!source && bindings.every((b, i) => b === source || automatic(i))
        }
      >
        {props.children.length > bindings.length &&
          render(props.children[bindings.length])}
        <div className="studio-main">
          <div className="studio-lead">{controlsFor(primary)}</div>
          {required.length + featured.length > 0 && (
            <div className="studio-rail">
              {controlsFor(required)}
              {controlsFor(featured)}
            </div>
          )}
        </div>
        {!!more.length && (
          <details
            className="extras"
            onToggle={(e) => {
              if (e.currentTarget.open)
                e.currentTarget
                  .querySelector("summary")
                  ?.scrollIntoView({ block: "nearest" });
            }}
          >
            <summary>
              <SlidersHorizontal size={14} />
              <span className="settings-label">
                Advanced settings
                {changed > 0 && <small>{changed} changed</small>}
              </span>
              <span className="studio-extra-count">{more.length}</span>
              <ChevronDown size={14} />
            </summary>
            {more.length >= 6 && (
              <div className="setting-filter">
                <Search size={15} />
                <input
                  type="search"
                  placeholder="Find a setting"
                  aria-label="Find a setting"
                  value={search}
                  onChange={(e) => filter(e.target.value)}
                />
                <small>
                  {matching.length} / {more.length}
                </small>
              </div>
            )}
            <div className="optional-fields">
              {matching.length ? (
                controlsFor(matching)
              ) : (
                <small>No matching settings</small>
              )}
            </div>
          </details>
        )}
      </div>
    );
  },
});
const inputs = createLibrary({
  components: [Controls, RequestFit, ...controls],
  root: "Controls",
});
// A query is allowed to read the balance only after a deliberate tap.
// No user input, rates or provider instructions can change its destination.
const Balance = defineComponent({
  name: "Balance",
  description: "Check the available Monid balance without leaving setup",
  props: z.object({ open: reactive(z.boolean()), label: z.string() }),
  component: ({ props }) => {
    const open = useStateField("open", props.open);
    return (
      <button
        type="button"
        className="balance-check"
        aria-pressed={open.value}
        onClick={() => open.setValue(!open.value)}
      >
        <span aria-live="polite">
          {open.value ? props.label || "Checking…" : "Check balance"}
        </span>
      </button>
    );
  },
});
const balanceLibrary = createLibrary({
  components: [Balance],
  root: "Balance",
});
const balanceTools = {
  wallet: async ({ open }: Record<string, unknown>) => {
    if (open !== true) return { label: "" };
    const amount = await readBalance(true);
    return {
      label:
        amount === null
          ? "Balance unavailable"
          : dollars(amount) + " available",
    };
  },
};
const balanceProgram =
  'root = Balance($open, walletData.label)\n$open = false\nwalletData = Query("wallet", {open: $open}, {label: ""})';

export function StudioForm({
  studio,
  request = "",
  input = {},
  onReview,
}: {
  studio: Studio;
  request?: string;
  input?: ToolInput;
  onReview: (data: ToolInput) => void;
}) {
  const fields = studio.fields;
  const formRef = useRef<HTMLFieldSetElement>(null);
  const [values, change] = useState(() =>
    fields.map((f) => {
      const v = input[f.section]?.[f.key];
      if (
        /(?:expected|estimated).*duration|(?:input|source)_(?:width|height)/i.test(
          f.key,
        ) &&
        fields.some((a) => {
          const value = input[a.section]?.[a.key];
          return (
            a.file &&
            (isTemporary(value) ||
              (Array.isArray(value) && value.some(isTemporary)))
          );
        })
      )
        return "";
      if (
        f.file &&
        (isTemporary(v) || (Array.isArray(v) && v.some(isTemporary)))
      )
        return "";
      const scale = studio.provider ? measurementScale(f) : undefined;
      if (scale && typeof v === "number")
        return String(Number((v / scale).toFixed(6)));
      return encodeControl(f, v);
    }),
  );
  const [files, update] = useState<Record<number, FileItem[]>>({});
  const previews = useRef(new Set<string>());
  const invalidDuration = useRef(new Set<number>());
  const [error, setError] = useState("");
  const [invalidField, setInvalidField] = useState<number>();
  function fail(message: string, index?: number) {
    setError(message);
    setInvalidField(index);
  }
  const [uploading, start] = useState(false);
  const [progress, setProgress] = useState(0);
  const transfer = useRef<AbortController | undefined>(undefined);
  const totalBytes = Object.values(files)
    .flat()
    .reduce((sum, f) => sum + f.file.size, 0);
  useEffect(() => {
    const set = previews.current;
    return () => {
      transfer.current?.abort();
      for (const u of set) URL.revokeObjectURL(u);
    };
  }, []);
  const hints = React.useMemo(() => {
    const { hero } = composition(fields, studio.layout, studio.lead);
    return fields.map((f, i) => requestOptions(f, request, hero.includes(i)));
  }, [fields, request, studio.layout, studio.lead]);
  const bindings = fields.map((field, i) => ({
    field,
    value: values[i],
    suggestions: field.reuse ? undefined : hints[i],
    issue: i === invalidField ? error : undefined,
    files: files[i],
    set: (s: string) => {
      fail("");
      change((prev) => prev.map((v, k) => (k === i ? s : v)));
    },
    attach: (selected: File[]) => {
      fail("");
      const limit = Math.min(uploadLimit, field.maxBytes ?? uploadLimit);
      if (selected.length > (field.many ? (field.maxItems ?? Infinity) : 1)) {
        fail(
          "Choose up to " + (field.many ? field.maxItems : 1) + " file(s).",
          i,
        );
        return;
      }
      if (selected.some((f) => !f.size)) {
        fail("Choose a file that isn't empty.", i);
        return;
      }
      if (selected.some((f) => f.size > limit)) {
        fail(
          field.maxBytes == null
            ? "Taplet uploads are limited to " +
                limit / 1e6 +
                " MB. Provider limits may be lower."
            : "Choose a file up to " + limit / 1e6 + " MB.",
          i,
        );
        return;
      }
      if (
        field.accept?.length &&
        selected.some(
          (f) =>
            !field.accept!.some(
              (type) =>
                type === f.type ||
                (type.endsWith("/*") && f.type.startsWith(type.slice(0, -1))),
            ),
        )
      ) {
        fail("Choose a supported format: " + field.accept.join(", "), i);
        return;
      }
      invalidDuration.current.delete(i);
      for (const old of files[i] ?? []) {
        URL.revokeObjectURL(old.src);
        previews.current.delete(old.src);
      }
      const next = { ...files };
      delete next[i];
      if (selected.length)
        next[i] = selected.map((file) => {
          const src = URL.createObjectURL(file);
          previews.current.add(src);
          return { file, src };
        });
      const file = selected.length === 1 ? selected[0] : undefined;
      if (
        file?.type.startsWith("image/") &&
        fields.some((f) => /^(?:source|input)_(?:width|height)$/.test(f.key))
      ) {
        const img = new Image();
        img.onload = () =>
          previews.current.has(img.src) &&
          change((prev) =>
            prev.map((v, k) =>
              /^(?:source|input)_width$/.test(fields[k].key)
                ? String(img.naturalWidth)
                : /^(?:source|input)_height$/.test(fields[k].key)
                  ? String(img.naturalHeight)
                  : v,
            ),
          );
        img.src = next[i][0].src;
      }
      update(next);
      change((prev) =>
        prev.map((v, k) =>
          k === i ||
          /(?:expected|estimated).*duration|(?:source|input)_(?:height|width)/i.test(
            fields[k].key,
          )
            ? ""
            : v,
        ),
      );
    },
    measure: (seconds: number) => {
      if (!Number.isFinite(seconds) || seconds <= 0) return;
      if (field.maxDuration && seconds > field.maxDuration) {
        invalidDuration.current.add(i);
        fail("Choose media up to " + field.maxDuration + " seconds long.");
        return;
      }
      change((prev) =>
        prev.map((v, k) => {
          const f = fields[k],
            scale = durationScale(f.key);
          if (!scale || !/(estimated|expected|input|source)/i.test(f.key))
            return v;
          return String(
            f.kind === "integer"
              ? Math.ceil(seconds * scale)
              : Number(seconds.toFixed(6)),
          );
        }),
      );
    },
  }));
  async function review() {
    if (uploading) return;
    if (invalidDuration.current.size) {
      fail("Replace the file that exceeds the tool’s duration limit.");
      return;
    }
    fail("");
    let invalid: number | undefined;
    const controller = new AbortController();
    transfer.current = controller;
    setProgress(0);
    start(true);
    try {
      const data: ToolInput = {};
      for (const [i, f] of fields.entries()) {
        invalid = i;
        const text = values[i].trim();
        if (files[i]) {
          if (files[i].length < (f.minItems ?? 1))
            throw Error("Add at least " + f.minItems + " files.");
          continue;
        }
        if (!text) {
          if (f.optional) continue;
          throw Error("Add " + inputLabel(f) + ".");
        }
        let value;
        try {
          value = decodeControl(f, text);
        } catch {
          throw Error("Check " + caption(f.key) + ".");
        }
        const decoded =
          typeof value === "number" && studio.provider
            ? durationInput(f, value)
            : value;
        const issue = inputIssue(f, decoded);
        if (issue) throw Error(issue);
        (data[f.section] ??= {})[f.key] = decoded;
      }
      invalid = undefined;
      let sent = 0;
      for (const [i, f] of fields.entries()) {
        if (!files[i]) continue;
        const urls: string[] = [];
        for (const file of files[i]) {
          const url = await stageFile(
            file.file,
            controller.signal,
            (done, total) => {
              const uploaded = Math.min(done, total);
              setProgress(
                Math.min(
                  99,
                  Math.floor(((sent + uploaded) * 100) / totalBytes),
                ),
              );
            },
          );
          controller.signal.throwIfAborted();
          sent += file.file.size;
          urls.push(url);
        }
        (data[f.section] ??= {})[f.key] = f.many ? urls : urls[0];
      }
      onReview(data);
    } catch (e) {
      if (!controller.signal.aborted)
        fail(
          e instanceof Error ? e.message : "Check the fields and try again.",
          invalid,
        );
      if (invalid !== undefined && !controller.signal.aborted) {
        requestAnimationFrame(() => {
          const field = formRef.current?.querySelector<HTMLElement>(
            '[data-field-index="' + invalid + '"]',
          );
          if (field) {
            const details = field.closest("details");
            if (details) details.open = true;
            requestAnimationFrame(() => {
              if (!field.isConnected) return;
              field.scrollIntoView({ block: "center" });
              field
                .querySelector<HTMLElement>(
                  "textarea, input:not([hidden]), select, button:not(:disabled)",
                )
                ?.focus({ preventScroll: true });
            });
          }
        });
      }
    } finally {
      transfer.current = undefined;
      start(false);
    }
  }
  const required = fields.filter((field) => !field.optional);
  const filled = bindings.filter((b) => {
    if (b.field.optional) return false;
    if (b.files?.length) return b.files.length >= (b.field.minItems ?? 1);
    if (!b.value.trim()) return false;
    try {
      const v = decodeControl(b.field, b.value.trim());
      return !inputIssue(
        b.field,
        typeof v === "number" && studio.provider
          ? durationInput(b.field, v)
          : v,
      );
    } catch {
      return false;
    }
  }).length;
  const inputTone =
    required.find((field) => field.file)?.file ??
    fields.find((field) => field.file)?.file ??
    (fields.some((field) => controlName(field) === "Composer")
      ? "text"
      : "controls");
  return (
    <div
      className="studio studio-inputs"
      data-design={studio.designSource ?? "schema"}
      data-surface={inputTone}
    >
      {required.length > 2 && (
        <div className="studio-flow-heading">
          <div>
            <h3>
              {inputTone === "controls"
                ? "Choose settings"
                : inputTone === "text"
                  ? "Compose"
                  : "Add " +
                    (inputTone === "file" ? "your file" : "your " + inputTone)}
            </h3>
          </div>
          <div className="studio-readiness">
            <small>
              {filled} of {required.length} ready
            </small>
            <progress
              aria-label="Required inputs filled"
              value={filled}
              max={required.length}
            />
          </div>
        </div>
      )}
      <div className="studio-content">
        <fieldset ref={formRef} disabled={uploading}>
          <form.Provider value={bindings}>
            <Renderer
              response={studio.program}
              library={inputs}
              isStreaming={false}
            />
          </form.Provider>
        </fieldset>
      </div>
      {totalBytes > 0 &&
        (uploading ? (
          <div className="uploading">
            <progress aria-label="Upload progress" value={progress} max={100} />
            <small>{progress}%</small>
            <button type="button" onClick={() => transfer.current?.abort()}>
              Cancel upload
            </button>
          </div>
        ) : (
          <small>
            Requesting a quote stores your file on Monid for one hour. Approve
            to send it to {studio.provider}.
          </small>
        ))}
      {error && invalidField === undefined && <p role="alert">{error}</p>}
      <div className="studio-review">
        <div>
          {studio.rate && <strong>{studio.rate}</strong>}
          {studio.rate && (
            <Renderer
              response={balanceProgram}
              library={balanceLibrary}
              toolProvider={balanceTools}
              isStreaming={false}
            />
          )}
        </div>
        <button
          type="button"
          className="primary"
          disabled={uploading}
          onClick={review}
        >
          {uploading ? (
            <>
              <LoaderCircle size={16} />
              {totalBytes > 0 ? "Uploading…" : "Preparing…"}
            </>
          ) : (
            <>
              Review fresh quote <ArrowRight size={16} />
            </>
          )}
        </button>
      </div>
    </div>
  );
}

function PassagePicker({
  parts,
  apply,
  close,
}: {
  parts: string[];
  apply: (next: string) => void;
  close: () => void;
}) {
  const [picked, choose] = useState<number[]>([]);
  const excerpt = parts
    .filter((_, i) => picked.includes(i))
    .join("")
    .trim();
  return (
    <div className="passage-picker">
      <div className="passage-actions">
        <button type="button" onClick={close}>
          Edit text
        </button>
        <button
          type="button"
          disabled={!picked.length}
          onClick={() => choose([])}
        >
          Clear
        </button>
      </div>
      <div className="passage-list" role="group" aria-label="Pick passages">
        {parts.map((part, i) => {
          const on = picked.includes(i);
          return (
            <button
              key={i}
              type="button"
              aria-pressed={on}
              onClick={() =>
                choose((list) =>
                  on ? list.filter((n) => n !== i) : [...list, i],
                )
              }
            >
              <span aria-hidden>{on ? <Check size={14} /> : i + 1}</span>
              {part.trim()}
            </button>
          );
        })}
      </div>
      <div className="passage-actions">
        <small role="status">
          {picked.length} selected · {excerpt.match(/\S+/g)?.length ?? 0} words
        </small>
        <button
          type="button"
          disabled={!excerpt || picked.length === parts.length}
          onClick={() => apply(excerpt)}
        >
          Keep selected
        </button>
      </div>
    </div>
  );
}
function Player({
  asset,
  index,
  pickable,
  component,
}: {
  asset: Asset;
  index: number;
  pickable: boolean;
  component: string;
}) {
  const original = useContext(originalMedia);

  const assets = useContext(output);
  const comparing = Object.values(reviewKinds).some(
    (name) => component === name,
  );
  const before =
    comparing && original.kind === asset.kind ? original.url : undefined;
  const captioned = component === "CaptionStudio";
  const paired = captioned || component === "SourceEditor";

  const next = useContext(handoff);
  const editor = useRef<HTMLTextAreaElement>(null);
  const [query, find] = useState("");
  const [match, select] = useState(0);
  const [failed, fail] = useState(false);
  const [copied, setCopied] = useState(false);
  const { edits, update } = useContext(textEditor);
  const [picking, setPicking] = useState(false);
  const [previous, storePrevious] = useState<string>();
  const originalText = asset.text ?? "";
  const text = edits?.find((e) => e.index === index)?.text ?? originalText;
  const parts = React.useMemo(
    () => (pickable ? passages(text) : []),
    [pickable, text],
  );
  const cues = React.useMemo(
    () => (captioned ? timedCues(text) : []),
    [captioned, text],
  );

  const [raw, showRaw] = useState(false);
  const view = React.useMemo(
    () =>
      component === "SourceEditor" ||
      component === "TaskList" ||
      component === "Outline" ||
      component === "RowTable"
        ? textView(text)
        : undefined,
    [component, text],
  );
  const visual = view && !raw;
  if (asset.kind === "text") {
    function replaceText(next: string) {
      storePrevious(text);
      update(index, next);
      setPicking(false);
      find("");
      select(-1);
      setCopied(false);
    }
    const count = query ? text.split(query).length - 1 : 0;
    const words = text.match(/\S+/g)?.length ?? 0;
    function go(i: number) {
      if (!count || !editor.current) return;
      const target = (i + count) % count;
      const offset = text.split(query, target + 1).join(query).length;
      select(target);
      editor.current.focus();
      editor.current.setSelectionRange(offset, offset + query.length);
    }
    return (
      <div className="asset text-asset" data-kind={asset.kind}>
        <AssetHeading kind={asset.kind} title={workspaceName(view)} />
        <div className={paired ? "source-editor" : "text-workbench"}>
          {paired &&
            original.url &&
            (original.kind === "image" ? (
              <Picture key={original.url} src={original.url} label="Original" />
            ) : (
              <MediaDeck
                key={original.url}
                video={original.kind === "video"}
                src={original.url}
                label="Original"
                cues={cues}
              />
            ))}
          <div className="editor-pane">
            {picking && parts.length ? (
              <PassagePicker
                parts={parts}
                close={() => setPicking(false)}
                apply={replaceText}
              />
            ) : (
              <>
                <div className="editor-tools">
                  {view && (
                    <button
                      type="button"
                      className="text-action"
                      onClick={() => showRaw(!raw)}
                    >
                      {visual
                        ? "Edit source"
                        : view.kind === "RowTable"
                          ? "View table"
                          : view.kind === "Outline"
                            ? "View outline"
                            : "View list"}
                    </button>
                  )}
                  {!visual && parts.length > 0 && (
                    <button
                      type="button"
                      className="text-action"
                      onClick={() => setPicking(true)}
                    >
                      Pick passages
                    </button>
                  )}
                  {previous !== undefined && (
                    <button
                      type="button"
                      className="text-action"
                      onClick={() => {
                        replaceText(previous);
                        storePrevious(undefined);
                      }}
                    >
                      Undo
                    </button>
                  )}
                  {!visual && (
                    <>
                      <div className="text-find">
                        <Search size={14} />
                        <input
                          type="search"
                          aria-label="Find in result"
                          placeholder="Find text"
                          value={query}
                          onChange={(e) => {
                            find(e.target.value);
                            select(-1);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              go(
                                e.shiftKey
                                  ? match < 0
                                    ? count - 1
                                    : match - 1
                                  : match + 1,
                              );
                            }
                            if (e.key === "Escape") find("");
                          }}
                        />
                        {query && (
                          <small role="status">
                            {Math.max(0, match + 1)} / {count}
                          </small>
                        )}
                      </div>
                      {query && (
                        <>
                          <button
                            type="button"
                            aria-label="Previous match"
                            disabled={!count}
                            onClick={() =>
                              go(match < 0 ? count - 1 : match - 1)
                            }
                          >
                            <ArrowUp size={15} />
                          </button>
                          <button
                            type="button"
                            aria-label="Next match"
                            disabled={!count}
                            onClick={() => go(match + 1)}
                          >
                            <ArrowDown size={15} />
                          </button>
                        </>
                      )}
                    </>
                  )}
                  <button
                    type="button"
                    aria-label="Restore original text"
                    title="Restore original text"
                    disabled={text === originalText}
                    onClick={() => {
                      replaceText(originalText);
                    }}
                  >
                    <RotateCcw size={15} />
                  </button>
                </div>
                {visual ? (
                  <TextWorkspace
                    key={
                      view.kind === "RowTable"
                        ? text
                        : view.kind + view.items.length
                    }
                    view={view}
                    apply={replaceText}
                  />
                ) : (
                  <>
                    <textarea
                      ref={editor}
                      aria-label="Editable result"
                      rows={Math.min(
                        14,
                        Math.max(
                          5,
                          text.split("\n").length,
                          Math.ceil(text.length / 80),
                        ),
                      )}
                      value={text}
                      onChange={(e) => {
                        storePrevious(undefined);
                        setCopied(false);
                        update(index, e.target.value);
                        select(-1);
                      }}
                    />
                    <small>
                      {words} {words === 1 ? "word" : "words"} ·{" "}
                      {Array.from(text).length} characters
                    </small>
                  </>
                )}
                <div className="file-row">
                  <button
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(text);
                        fail(false);
                        setCopied(true);
                        setTimeout(() => setCopied(false), 1500);
                      } catch {
                        fail(true);
                        setCopied(false);
                      }
                    }}
                  >
                    {copied ? <Check size={16} /> : <Copy size={16} />}
                    {copied ? "Copied" : "Copy text"}
                  </button>
                  <button
                    onClick={() => {
                      const url = URL.createObjectURL(
                        new Blob([text], { type: "text/plain" }),
                      );
                      const a = document.createElement("a");
                      a.href = url;
                      a.download = cues.length
                        ? /^\s*WEBVTT/.test(text)
                          ? "captions.vtt"
                          : "captions.srt"
                        : "result.txt";
                      a.click();
                      setTimeout(() => URL.revokeObjectURL(url), 5000);
                    }}
                  >
                    <Download size={16} />
                    {cues.length ? "Save captions" : "Save text"}
                  </button>
                </div>
                {failed && (
                  <small role="alert">
                    Clipboard unavailable. Select the text to copy it manually.
                  </small>
                )}
              </>
            )}
          </div>
        </div>
        {!picking && next?.({ ...asset, text }, index)}
      </div>
    );
  }
  if (!asset.url) return null;
  return (
    <div className="asset" data-kind={asset.kind}>
      <AssetHeading kind={asset.kind} />
      {asset.kind === "document" ? (
        <div className="document-card">
          <span className="fan" aria-hidden>
            <i />
            <i />
            <i>
              <FileText size={26} />
            </i>
          </span>
          <div>
            <strong>
              {asset.mime?.split("/")[1]?.toUpperCase().slice(0, 18) ||
                "Document"}
            </strong>
            <small>
              {asset.expires
                ? "Available until " + new Date(asset.expires).toLocaleString()
                : "Ready to download"}
            </small>
          </div>
        </div>
      ) : asset.kind === "image" ? (
        <Picture
          key={asset.url}
          src={asset.url}
          label="Result"
          original={before}
          alternatives={
            comparing
              ? assets.flatMap((a, i) =>
                  a.kind === "image" && a.url && i !== index
                    ? [{ url: a.url, label: "Image " + (i + 1) }]
                    : [],
                )
              : []
          }
        />
      ) : (
        <MediaDeck
          key={asset.url}
          video={asset.kind === "video"}
          src={asset.url}
          label="Result"
          original={before}
        />
      )}
      {asset.kind === "document" && (
        <DocumentPreview key={asset.url} source={asset.url} mime={asset.mime} />
      )}
      <a
        className="primary"
        href={asset.url}
        download={
          asset.url.startsWith("data:")
            ? "result." + asset.mime?.split("/")[1]
            : undefined
        }
        target="_blank"
        rel="noreferrer"
      >
        <Download size={16} />
        {asset.url.startsWith("data:") ? "Download" : "Open or download"}{" "}
        {asset.kind}
      </a>
      {next?.(asset, index)}
    </div>
  );
}
const preview = (name: string) =>
  defineComponent({
    name,
    description: "Preview and save " + name,
    props: position(),
    component: ({ props }) => (
      <Player
        component={name}
        pickable={name === "PassageEditor" || name === "SourceEditor"}
        asset={useContext(output)[Number(props.index)]}
        index={Number(props.index)}
      />
    ),
  });
const refreshState = createContext(false);
const Results = defineComponent({
  name: "Outputs",
  description: "Provider results",
  props: z.object({
    children: z.array(z.any()),
    selection: reactive(z.string()),
    visible: z.string(),
    refresh: action().optional(),
  }),
  component: ({ props }) => {
    const trigger = useTriggerAction();
    const pending = useContext(refreshState);
    const selection = useStateField("selection", props.selection);
    const render = useRenderNode(),
      assets = useContext(output);
    const pick = (i: number) => selection.setValue(String(i));
    const active = assets[Number(props.visible)] ? Number(props.visible) : 0;
    const all = props.visible === "all";
    const focus = useRef<number | null>(null);
    const titles = React.useMemo(
      () =>
        assets.map(
          (asset) =>
            workspaceName(
              asset.kind === "text" ? textView(asset.text ?? "") : undefined,
            ) ?? outputStyles[asset.kind].item,
        ),
      [assets],
    );
    const indexPrefix = useId();
    const targets = useRef<(HTMLDivElement | null)[]>([]);
    useEffect(() => {
      if (focus.current === null || String(focus.current) !== props.visible)
        return;
      const target = targets.current[focus.current];
      target?.focus({ preventScroll: true });
      target?.scrollIntoView({ block: "nearest" });
      focus.current = null;
    }, [props.visible]);
    useEffect(() => {
      if (all) return;
      targets.current.forEach((node, i) => {
        if (i !== active)
          node
            ?.querySelectorAll("video,audio")
            .forEach((media) => (media as HTMLMediaElement).pause());
      });
    }, [active, all]);
    const gallery =
      assets.length > 1 && assets.every((a) => a.kind === "image");
    const current = Math.min(active, assets.length - 1);
    return (
      <div className="outputs">
        {!gallery && assets.length > 1 && (
          <nav className="studio-output-index" aria-label="Jump to an output">
            <button
              type="button"
              aria-pressed={all}
              onClick={() => {
                focus.current = null;
                selection.setValue("all");
              }}
            >
              All
            </button>
            {assets.map((asset, i) => {
              const { icon: Icon } = outputStyles[asset.kind];
              return (
                <button
                  type="button"
                  key={i}
                  aria-controls={indexPrefix + i}
                  aria-pressed={!all && i === active}
                  onClick={() => {
                    if (!all && i === active) targets.current[i]?.focus();
                    else {
                      focus.current = i;
                      pick(i);
                    }
                  }}
                >
                  <Icon size={14} aria-hidden="true" />
                  {i + 1}. {titles[i]}
                </button>
              );
            })}
          </nav>
        )}
        {gallery && (
          <div
            className="gallery-strip"
            role="group"
            aria-label="Generated images"
          >
            <button
              type="button"
              aria-label="Previous image"
              disabled={current === 0}
              onClick={() => pick(current - 1)}
            >
              <ChevronLeft size={16} />
            </button>
            <div>
              {assets.map((asset, i) => (
                <button
                  key={i}
                  aria-label={"Image " + (i + 1)}
                  aria-pressed={i === current}
                  onClick={() => pick(i)}
                >
                  <img
                    alt=""
                    src={asset.url}
                    loading="lazy"
                    referrerPolicy="no-referrer"
                  />
                </button>
              ))}
            </div>
            <small>
              {current + 1} / {assets.length}
            </small>
            <button
              type="button"
              aria-label="Next image"
              disabled={current === assets.length - 1}
              onClick={() => pick(current + 1)}
            >
              <ChevronRight size={16} />
            </button>
          </div>
        )}
        {gallery ? (
          <div key={current}>{render(props.children[current])}</div>
        ) : assets.length > 1 ? (
          <div className="studio-output-board">
            {assets.map((asset, i) => (
              <div
                key={i}
                id={indexPrefix + i}
                ref={(node) => {
                  targets.current[i] = node;
                }}
                className="studio-output-slot"
                hidden={!all && i !== active}
                data-kind={asset.kind}
                tabIndex={-1}
                role="group"
                aria-label={
                  "Output " + (i + 1) + ", " + outputStyles[asset.kind].item
                }
              >
                {render(props.children[i])}
              </div>
            ))}
          </div>
        ) : (
          render(props.children)
        )}
        {props.refresh && (
          <div className="file-row">
            <small>Download before the provider removes the file.</small>
            <button
              type="button"
              disabled={pending}
              onClick={() =>
                void trigger("Refresh links", undefined, props.refresh)
              }
            >
              <RefreshCw size={14} />
              {pending ? "Checking…" : "Refresh links"}
            </button>
          </div>
        )}
      </div>
    );
  },
});
const players = createLibrary({
  components: [
    Results,
    preview("PassageEditor"),
    preview("TaskList"),
    preview("RowTable"),
    preview("Outline"),
    preview("CaptionStudio"),
    preview("SourceEditor"),
    ...Object.values(reviewKinds).map(preview),
    ...Object.values(kinds).map(preview),
  ],
  root: "Outputs",
});
export function StudioResults({
  quote,
  result,
  onTextEdit,
  renderHandoff,
}: {
  quote: Quote;
  result: Result;
  onTextEdit: (index: number, text: string) => void;
  renderHandoff?: Handoff;
}) {
  const [files, setFiles] = useState(result.assets!);
  const [status, set] = useState("");
  const [pending, wait] = useState(false);
  const inputs = quote.studio?.fields.filter(
    (f) => f.file && quote.input[f.section]?.[f.key],
  );
  const original =
    inputs?.length === 1 &&
    typeof quote.input[inputs[0].section]?.[inputs[0].key] === "string"
      ? inputs[0]
      : undefined;
  const src = original
    ? String(quote.input[original.section]?.[original.key])
    : "";
  const sourceKind = src.startsWith("https://") ? original?.file : undefined;
  const { nodes, initial, paired, captions } = React.useMemo(
    () => outputPlan(files, sourceKind, result.program),
    [files, sourceKind, result.program],
  );
  const canRefresh =
    !!result.receiptId && files.some((f) => f.url?.startsWith("https://"));
  // Only trusted code supplies actions. Never expose discovery, approval,
  // upload, arbitrary URLs or paid execution to the language runtime.
  const program = [
    "root = Outputs([" +
      nodes.join(", ") +
      "], $selected, visible.index" +
      (canRefresh ? ", Action([@Run(renew)])" : "") +
      ")",
    '$selected = "' + initial + '"',
    'visible = Query("select_outputs", {index: $selected}, {index: "' +
      initial +
      '"})',
    ...(canRefresh ? ['renew = Mutation("refresh_links", {})'] : []),
  ].join("\n");

  const lock = useRef(false);
  async function refresh() {
    if (lock.current || !canRefresh) return;
    lock.current = true;
    wait(true);
    set("");
    try {
      const updated = await post<{ assets: Asset[] }>({
        action: "links",
        id: quote.id,
      });
      // Refreshing file links must not swap the outputs an editor is bound to.
      if (
        files.length !== updated.assets.length ||
        files.some(
          (file, i) =>
            file.kind !== updated.assets[i].kind ||
            (file.kind === "text" && file.text !== updated.assets[i].text),
        )
      )
        throw Error("These outputs changed. Run again to get new results.");
      setFiles(updated.assets);
      set("Links refreshed");
    } catch (e) {
      set(e instanceof Error ? e.message : "Could not refresh the result.");
    } finally {
      lock.current = false;
      wait(false);
    }
  }
  const tools = React.useMemo(
    () => ({
      select_outputs: async ({ index }: Record<string, unknown>) => ({
        index:
          typeof index === "string" && files.some((_, i) => String(i) === index)
            ? index
            : "all",
      }),
      refresh_links: async () => {
        await refresh();
        return { done: true };
      },
    }),
    [files, canRefresh, quote.id],
  );
  const singleTitle = React.useMemo(
    () =>
      files.length === 1 && files[0].text
        ? workspaceName(textView(files[0].text))
        : undefined,
    [files],
  );
  const resultTone =
    files.length && files.every((file) => file.kind === files[0].kind)
      ? files[0].kind
      : "mixed";
  return (
    <div className="studio studio-results" data-surface={resultTone}>
      <div className="studio-flow-heading">
        <div>
          <p className="studio-kicker">
            <span>03</span> Output
          </p>
          <h3>
            {captions
              ? "Review captions"
              : paired
                ? "Review text"
                : resultTone === "mixed"
                  ? "Results"
                  : resultTone === "text"
                    ? singleTitle
                      ? "Review " + singleTitle.toLowerCase()
                      : "Edit text"
                    : resultTone === "audio"
                      ? "Listen"
                      : resultTone === "video"
                        ? "Watch"
                        : resultTone === "image"
                          ? "Inspect images"
                          : "Documents"}
          </h3>
        </div>
        <small className="studio-output-count">
          {files.length} {files.length === 1 ? "output" : "outputs"}
        </small>
      </div>
      {original &&
        (original.file === "audio" ||
          original.file === "video" ||
          original.file === "image") &&
        !paired &&
        !files.some((a) => a.kind === original.file) &&
        src.startsWith("https://") && (
          <details>
            <summary>Compare with original</summary>
            {player(original.file!, src, "Original")}
            <small>Temporary uploads expire after an hour.</small>
          </details>
        )}
      <handoff.Provider value={renderHandoff}>
        <originalMedia.Provider
          value={{
            kind: original?.file,
            url: src.startsWith("https://") ? src : "",
          }}
        >
          <textEditor.Provider
            value={{ edits: result.textEdits, update: onTextEdit }}
          >
            <output.Provider value={files}>
              <refreshState.Provider value={pending}>
                <Renderer
                  library={players}
                  toolProvider={tools}
                  response={program}
                  isStreaming={false}
                />
              </refreshState.Provider>
            </output.Provider>
          </textEditor.Provider>
        </originalMedia.Provider>
      </handoff.Provider>
      {status && <small role="status">{status}</small>}
    </div>
  );
}
