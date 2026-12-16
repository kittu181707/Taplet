"use client";
import {
  createContext,
  useContext,
  useEffect,
  useState,
  useRef,
  type ReactNode,
} from "react";
import {
  createLibrary,
  defineComponent,
  Renderer,
  useRenderNode,
} from "@openuidev/react-lang";
import { z } from "zod";
import {
  ArrowRight,
  Upload,
  Download,
  Copy,
  Check,
  LoaderCircle,
  FileText,
  Link2,
  X,
  SlidersHorizontal,
  RefreshCw,
} from "lucide-react";
import {
  caption,
  inputLabel,
  measurementScale,
  durationInput,
  kinds,
  resultSurface,
  durationScale,
  isTemporary,
  type Control,
  type Asset,
  type Studio,
} from "@/lib/studio";
import type { ToolInput, Quote, Result } from "@/lib/workspace";
import { post } from "./use-flow";

type FileItem = { file: File; src: string };
type Binding = {
  field: Control;
  value: string;
  set: (s: string) => void;
  file?: FileItem;
  attach: (f?: File) => void;
  measure: (n: number) => void;
};
const form = createContext<Binding[]>([]);
const output = createContext<Asset[]>([]);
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
  const props = {
    src: url,
    controls: true,
    preload: "metadata",
    "aria-label": label,
    onLoadedMetadata: (e: React.SyntheticEvent<HTMLMediaElement>) =>
      onMeasure?.(e.currentTarget.duration),
  };
  if (kind === "audio") return <audio {...props} />;
  if (kind === "video") return <video {...props} playsInline />;
  if (kind === "image")
    return <img src={url} alt={label} referrerPolicy="no-referrer" />;
  return null;
}
function Field({ field, children }: { field: Control; children: ReactNode }) {
  return (
    <div className="studio-field">
      <strong>
        {inputLabel(field)}
        {!field.optional && <span aria-label="required"> *</span>}
      </strong>
      {children}
    </div>
  );
}
function FileControl({ field: f, value, set, file, attach, measure }: Binding) {
  const [link, toggle] = useState(!!value);
  const input = useRef<HTMLInputElement>(null);
  const accept =
    f.file === "document"
      ? ".pdf,.txt,.csv"
      : f.file === "file"
        ? undefined
        : f.file + "/*";
  return (
    <Field field={f}>
      <div className="file-box">
        <input
          hidden
          ref={input}
          type="file"
          aria-label={"Upload " + caption(f.key)}
          accept={accept}
          onChange={(e) => {
            attach(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
        {file ? (
          <>
            <div className="file-row">
              <span>{file.file.name}</span>
              <small>{(file.file.size / 1e6).toFixed(2)} MB</small>
              <button
                type="button"
                aria-label="Remove file"
                onClick={() => attach()}
              >
                <X size={16} />
              </button>
            </div>
            {player(
              file.file.type.split("/")[0],
              file.src,
              "Original",
              measure,
            )}
          </>
        ) : link ? (
          <input
            aria-label={caption(f.key)}
            type="url"
            placeholder="https://"
            value={value}
            onChange={(e) => set(e.target.value)}
          />
        ) : (
          <button
            type="button"
            className="file-drop"
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              attach(e.dataTransfer.files[0]);
            }}
            onClick={() => input.current?.click()}
          >
            <Upload size={22} />
            Choose {f.file === "file" ? "a file" : f.file}
            <small>Drop a file here · up to 4 MB</small>
          </button>
        )}
        {!file && (
          <button
            type="button"
            className="change-input"
            onClick={() => {
              toggle(!link);
              set("");
            }}
          >
            <Link2 size={14} />
            {link ? "Choose a file instead" : "Use an HTTPS link"}
          </button>
        )}
      </div>
    </Field>
  );
}
const Attachment = defineComponent({
  name: "Attachment",
  description: "Local file or hosted media, with preview",
  props: position(),
  component: ({ props }) => <FileControl {...useBinding(props.index)} />,
});
const Choices = defineComponent({
  name: "Choices",
  description: "Settings from a provider enumeration",
  props: position(),
  component: ({ props }) => {
    const { field: f, value, set } = useBinding(props.index);
    const options = f.choices ?? ["true", "false"];
    return (
      <Field field={f}>
        {options.length <= 4 && options.every((o) => o.length <= 22) ? (
          <div className="studio-pills">
            {options.map((o) => (
              <button
                key={o}
                type="button"
                aria-pressed={value === o}
                onClick={() => set(f.optional && value === o ? "" : o)}
              >
                {f.kind === "boolean"
                  ? o === "true"
                    ? "On"
                    : "Off"
                  : caption(o)}
              </button>
            ))}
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
  },
});
const Quantity = defineComponent({
  name: "Quantity",
  description: "Measured or numeric value",
  props: position(),
  component: ({ props }) => {
    const { field: f, value, set } = useBinding(props.index);
    const attrs = {
      min: f.min === undefined ? undefined : f.min / (measurementScale(f) ?? 1),
      max: f.max === undefined ? undefined : f.max / (measurementScale(f) ?? 1),
      step: f.kind === "integer" ? 1 : "any",
      onChange: (e: React.ChangeEvent<HTMLInputElement>) => set(e.target.value),
    };
    return (
      <Field field={f}>
        <div className="studio-quantity">
          {f.min !== undefined && f.max !== undefined && f.max > f.min && (
            <input
              type="range"
              aria-label={"Adjust " + caption(f.key)}
              value={value || f.min}
              {...attrs}
            />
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
        </div>
      </Field>
    );
  },
});
const Entry = defineComponent({
  name: "Entry",
  description: "Text, dates, URLs and structured inputs",
  props: position(),
  component: ({ props }) => {
    const { field: f, value, set } = useBinding(props.index);
    const attrs = {
      "aria-label": caption(f.key),
      value,
      onChange: (
        e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>,
      ) => set(e.target.value),
      placeholder:
        f.kind === "array"
          ? "JSON list […]"
          : f.kind === "object"
            ? "JSON object {…}"
            : (f.help?.slice(0, 85) ?? caption(f.key)),
    };
    return (
      <Field field={f}>
        {/prompt|text|script|content|description/i.test(f.key) ||
        ["object", "array"].includes(f.kind) ? (
          <textarea rows={4} {...attrs} />
        ) : (
          <input
            type={
              f.format === "date" ? "date" : f.format === "uri" ? "url" : "text"
            }
            {...attrs}
          />
        )}
      </Field>
    );
  },
});
const Controls = defineComponent({
  name: "Controls",
  description: "Ordered input surface",
  props: z.object({ children: z.array(z.any()) }),
  component: ({ props }) => {
    const render = useRenderNode(),
      bindings = useContext(form);
    const first = bindings.findIndex(
      ({ field: f }) => f.optional && !durationScale(f.key),
    );
    const split = first === -1 ? bindings.length : Math.max(1, first);
    return (
      <div className="studio-controls">
        {render(props.children.slice(0, split))}
        {split < bindings.length && (
          <details>
            <summary>
              <SlidersHorizontal size={14} />
              More options · {bindings.length - split}
            </summary>
            {render(props.children.slice(split))}
          </details>
        )}
      </div>
    );
  },
});
const inputs = createLibrary({
  components: [Controls, Entry, Choices, Attachment, Quantity],
  root: "Controls",
});
export function StudioForm({
  studio,
  input = {},
  onReview,
}: {
  studio: Studio;
  input?: ToolInput;
  onReview: (data: ToolInput) => void;
}) {
  const fields = studio.fields;
  const [values, change] = useState(() =>
    fields.map((f) => {
      const v = input[f.section]?.[f.key];
      if (
        /(expected|estimated).*duration/i.test(f.key) &&
        fields.some((a) => a.file && isTemporary(input[a.section]?.[a.key]))
      )
        return "";
      if (
        f.file &&
        (isTemporary(v) || (Array.isArray(v) && v.some(isTemporary)))
      )
        return "";
      const scale = measurementScale(f);
      if (scale && typeof v === "number")
        return String(Number((v / scale).toFixed(6)));
      if (v == null) return f.initial ?? "";
      if (f.many && Array.isArray(v)) return v.join("\n");
      return typeof v === "string" ? v : JSON.stringify(v);
    }),
  );
  const [files, update] = useState<Record<number, FileItem>>({});
  const previews = useRef(new Set<string>());
  const [error, fail] = useState("");
  const [uploading, start] = useState(false);
  useEffect(() => {
    const set = previews.current;
    return () => {
      for (const u of set) URL.revokeObjectURL(u);
    };
  }, []);
  const bindings = fields.map((field, i) => ({
    field,
    value: values[i],
    file: files[i],
    set: (s: string) => change((prev) => prev.map((v, k) => (k === i ? s : v))),
    attach: (file?: File) => {
      fail("");
      if (file && (!file.size || file.size > 4e6)) {
        fail("Choose a file up to 4 MB or use an HTTPS link.");
        return;
      }
      if (files[i]) URL.revokeObjectURL(files[i].src);
      const next = { ...files };
      delete next[i];
      if (file) {
        const src = URL.createObjectURL(file);
        previews.current.add(src);
        next[i] = { file, src };
      }
      if (
        file?.type.startsWith("image/") &&
        fields.some((f) => /^(?:source|input)_(?:width|height)$/.test(f.key))
      ) {
        const img = new Image();
        img.onload = () =>
          change((prev) =>
            prev.map((v, k) =>
              /^(?:source|input)_width$/.test(fields[k].key)
                ? String(img.naturalWidth)
                : /^(?:source|input)_height$/.test(fields[k].key)
                  ? String(img.naturalHeight)
                  : v,
            ),
          );
        img.src = next[i].src;
      }
      update(next);
      change((prev) =>
        prev.map((v, k) =>
          k === i || /(expected|estimated).*duration/i.test(fields[k].key)
            ? ""
            : v,
        ),
      );
    },
    measure: (seconds: number) => {
      if (!Number.isFinite(seconds) || seconds <= 0) return;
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
    fail("");
    start(true);
    try {
      const data: ToolInput = {};
      for (const [i, f] of fields.entries()) {
        const text = values[i].trim();
        if (files[i]) continue;
        if (!text) {
          if (f.optional) continue;
          throw Error("Add " + caption(f.key) + ".");
        }
        let value;
        try {
          value = f.many
            ? text.split(/\s+/)
            : f.kind === "string"
              ? text
              : JSON.parse(text);
        } catch {
          throw Error("Check " + caption(f.key) + ".");
        }
        (data[f.section] ??= {})[f.key] =
          typeof value === "number" ? durationInput(f, value) : value;
      }
      for (const [i, f] of fields.entries()) {
        if (!files[i]) continue;
        const r = await fetch("/api/upload", {
          method: "POST",
          body: files[i].file,
        });
        const info = await r.json();
        if (!r.ok || !info.url) throw Error(info.error || "Upload failed.");
        (data[f.section] ??= {})[f.key] = f.many ? [info.url] : info.url;
      }
      onReview(data);
    } catch (e) {
      fail(e instanceof Error ? e.message : "Check the fields and try again.");
    } finally {
      start(false);
    }
  }
  return (
    <div className="studio">
      <fieldset disabled={uploading}>
        <form.Provider value={bindings}>
          <Renderer
            response={studio.program}
            library={inputs}
            isStreaming={false}
          />
        </form.Provider>
      </fieldset>
      {Object.keys(files).length > 0 && (
        <small>
          Review uploads your file to Monid for one hour. Only upload files you
          may share with {studio.provider}.
        </small>
      )}
      {error && <p role="alert">{error}</p>}
      <button
        type="button"
        className="primary"
        disabled={uploading}
        onClick={review}
      >
        {uploading ? (
          <>
            <LoaderCircle size={16} />
            Preparing…
          </>
        ) : (
          <>
            Review fresh quote <ArrowRight size={16} />
          </>
        )}
      </button>
    </div>
  );
}

function Player({ asset }: { asset: Asset }) {
  const [copied, setCopied] = useState(false);
  const [text, edit] = useState(asset.text ?? "");
  if (asset.kind === "text")
    return (
      <div className="asset">
        <textarea
          aria-label="Editable result"
          rows={9}
          value={text}
          onChange={(e) => edit(e.target.value)}
        />
        <div className="file-row">
          <button
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(text);
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              } catch {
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
              a.download = "result.txt";
              a.click();
              setTimeout(() => URL.revokeObjectURL(url), 5000);
            }}
          >
            <Download size={16} />
            Save text
          </button>
        </div>
      </div>
    );
  if (!asset.url) return null;
  return (
    <div className="asset">
      {asset.kind === "document" ? (
        <FileText size={38} />
      ) : (
        player(asset.kind, asset.url, "Result")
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
    </div>
  );
}
const preview = (name: string) =>
  defineComponent({
    name,
    description: "Preview and save " + name,
    props: position(),
    component: ({ props }) => (
      <Player asset={useContext(output)[Number(props.index)]} />
    ),
  });
const Results = defineComponent({
  name: "Outputs",
  description: "Provider results",
  props: z.object({ children: z.array(z.any()) }),
  component: ({ props }) => (
    <div className="outputs">{useRenderNode()(props.children)}</div>
  ),
});
const players = createLibrary({
  components: [Results, ...Object.values(kinds).map(preview)],
  root: "Outputs",
});
export function StudioResults({
  quote,
  result,
}: {
  quote: Quote;
  result: Result;
}) {
  const [files, setFiles] = useState(result.assets!);
  const [status, set] = useState("");
  const [pending, wait] = useState(false);
  const original = quote.studio?.fields.find(
    (f) => f.file && typeof quote.input[f.section]?.[f.key] === "string",
  );
  const src = original
    ? String(quote.input[original.section]?.[original.key])
    : "";
  const program = resultSurface(files);
  async function refresh() {
    wait(true);
    set("");
    try {
      const updated = await post<{ assets: Asset[] }>({
        action: "links",
        id: quote.id,
      });
      setFiles(updated.assets);
      set("Links refreshed");
    } catch (e) {
      set(e instanceof Error ? e.message : "Could not refresh the result.");
    } finally {
      wait(false);
    }
  }
  return (
    <div className="studio studio-results">
      {original && src.startsWith("https://") && (
        <details>
          <summary>Compare with original</summary>
          {player(original.file!, src, "Original")}
          <small>Temporary uploads expire after an hour.</small>
        </details>
      )}
      <output.Provider value={files}>
        <Renderer library={players} response={program} isStreaming={false} />
      </output.Provider>
      {result.receiptId && files.some((f) => f.url?.startsWith("https://")) && (
        <div className="file-row">
          <small>Download before the provider removes the file.</small>
          <button type="button" disabled={pending} onClick={refresh}>
            <RefreshCw size={14} />
            {pending ? "Checking…" : "Refresh links"}
          </button>
        </div>
      )}
      {status && <small role="status">{status}</small>}
    </div>
  );
}
