"use client";
import { useEffect, useState, useRef } from "react";
import {
  ArrowRight,
  ChevronDown,
  Layers,
  Link2,
  LoaderCircle,
  Search,
} from "lucide-react";
import type { Guide, Quote, ToolInput } from "@/lib/workspace";
import { surface, inputLabel, type Asset, type Control } from "@/lib/studio";
import {
  canReceive,
  measurements,
  needsCopy,
  type Measurements,
} from "@/lib/handoff";
import { uploadLimit, stageFile } from "@/lib/upload";
import { catalogQuery, maxSteps } from "@/lib/workspace";
import { post, type Stage, type useFlow } from "./use-flow";
import { StudioForm } from "./studio";

async function measure(asset: Asset): Promise<Measurements> {
  if (!asset.url || !["audio", "video", "image"].includes(asset.kind))
    return {};
  return new Promise((resolve) => {
    const media =
      asset.kind === "image"
        ? new Image()
        : document.createElement(asset.kind === "audio" ? "audio" : "video");
    const timer = setTimeout(() => done({}), 4500);
    function done(info: Measurements) {
      clearTimeout(timer);
      media.onload = media.onerror = null;
      if (media instanceof HTMLMediaElement) media.onloadedmetadata = null;
      media.removeAttribute("src");
      resolve(info);
    }
    if (media instanceof HTMLImageElement) {
      media.referrerPolicy = "no-referrer";
      media.onload = () =>
        done({ width: media.naturalWidth, height: media.naturalHeight });
    } else {
      media.preload = "metadata";
      media.onloadedmetadata = () => done({ duration: media.duration });
    }
    media.onerror = () => done({});
    media.src = asset.url!;
  });
}

// Never forward the original provider's query string, or inline bytes, to a
// second provider. Copy only after the user explicitly requests the quote.
async function copyFile(asset: Asset, target: Control, signal: AbortSignal) {
  const limit = Math.min(uploadLimit, target.maxBytes ?? uploadLimit);
  const message =
    "The source blocked copying. Download the file and upload it in a new app.";
  const res = await fetch(asset.url!, {
    credentials: "omit",
    redirect: "error",
    referrerPolicy: "no-referrer",
    signal,
  }).catch(() => {
    throw Error(message);
  });
  if (!res.ok || !res.body) throw Error(message);
  const reader = res.body.getReader(),
    chunks: ArrayBuffer[] = [];
  let size = 0;
  while (true) {
    const part = await reader.read();
    if (part.done) break;
    size += part.value.byteLength;
    if (size > limit) {
      await reader.cancel();
      throw Error("The file is too large for a temporary copy.");
    }
    chunks.push(part.value.slice().buffer);
  }
  const file = new Blob(chunks, {
    type: asset.mime || res.headers.get("content-type") || "",
  });
  return stageFile(file, signal);
}

type Option = Guide["options"][number];
type Match = { option: Option; fields: Control[] };
type Props = {
  asset: Asset;
  original?: Asset;
  position: number;
  parent: Quote;
  child?: Stage;
  disabled: boolean;
  budget: "all" | "free";
  transfer: ReturnType<typeof useFlow>["transferAsset"];
};
export function AssetHandoff({
  asset,
  original,
  position,
  parent,
  child,
  budget,
  transfer,
  disabled,
}: Props) {
  const active = child?.quote.origin?.row === String(position);
  const next = active
    ? (child.task ?? child.quote.operation)
    : parent.remaining;
  const plannedQuery = catalogQuery(next ?? "");
  const [query, write] = useState(plannedQuery);
  const [matches, list] = useState<{
    options: Match[];
    unverified?: boolean;
  }>();
  const [chosen, pick] = useState<Match>();
  const [field, choose] = useState(0);
  const [info, setInfo] = useState<Measurements>({});
  const [pending, wait] = useState(false);
  const [error, fail] = useState("");
  const controller = useRef<AbortController | null>(null);
  const focus = useRef<HTMLInputElement>(null);
  useEffect(() => () => controller.current?.abort(), []);
  if (parent.step >= maxSteps) return null;
  const selected = chosen?.option,
    studio = selected?.studio,
    target = chosen?.fields[field];
  const copy =
    asset.kind !== "text" && (needsCopy(asset) || asset.url !== original?.url);
  const expired = asset.expires && Date.parse(asset.expires) <= Date.now();
  const remaining = studio?.fields.filter((f) => f !== target) ?? [];
  const errorText =
    asset.kind === "text" &&
    target &&
    asset.text &&
    asset.text.length > Math.min(32000, target.maxLength ?? 32000)
      ? "Shorten the text in the editor to fit the selected input."
      : undefined;
  async function perform(action: (signal: AbortSignal) => Promise<void>) {
    if (disabled || controller.current) return;
    const handle = new AbortController();
    controller.current = handle;
    fail("");
    wait(true);
    try {
      await action(handle.signal);
    } catch (e) {
      if (!handle.signal.aborted)
        fail(e instanceof Error ? e.message : "Could not connect these tools.");
    } finally {
      controller.current = null;
      wait(false);
    }
  }
  function search() {
    if (query.trim().length < 3) return;
    pick(undefined);
    list(undefined);
    void perform(async (signal) => {
      // Search uses only the requested operation, never a result or a link.
      const guide = await post<Guide>(
        { action: "guide", query: query.trim(), budget },
        signal,
      );
      const found = guide.options
        .flatMap((option) => {
          const fields = option.studio?.fields.filter((f) =>
            canReceive(asset, f),
          );
          return fields?.length ? [{ option, fields }] : [];
        })
        .slice(0, 3);
      list({ options: found, unverified: guide.unverified });
    });
  }
  function review(data: ToolInput) {
    if (!studio || !target || !selected || errorText) return;
    void perform(async (signal) => {
      if (expired) throw Error("Refresh this result before continuing.");
      const value =
        asset.kind === "text"
          ? asset.text?.trim()
          : copy
            ? await copyFile(asset, target, signal)
            : asset.url;
      if (!value) throw Error("Choose a nonempty result.");
      if (signal.aborted) return;
      (data[target.section] ??= {})[target.key] = target.many ? [value] : value;
      await transfer(
        parent.id,
        next && query.trim() === plannedQuery ? next : query.trim(),
        { index: position, section: target.section, field: target.key },
        {
          query: selected.query ?? query.trim(),
          key: selected.key,
          input: data,
          studio: {
            provider: studio.provider,
            endpoint: studio.endpoint,
            presentation: {
              remaining: studio.remaining,
              icon: studio.icon,
              layout: studio.layout,
              lead: studio.lead,
              expanded: studio.fields.flatMap((f, i) =>
                f.expanded ? [i] : [],
              ),
              featured: studio.fields.flatMap((f, i) =>
                f.featured ? [i] : [],
              ),
            },
          },
        },
      );
    });
  }
  return (
    <details
      className="asset-link"
      open={Boolean(parent.remaining && !child && position === 0)}
    >
      <summary>
        <Link2 size={15} />
        {active
          ? "Change next tool"
          : parent.remaining
            ? "Continue to step " + (parent.step + 1)
            : "Use this " + asset.kind + " in another tool"}
        <ChevronDown size={14} />
      </summary>
      <fieldset disabled={disabled || pending} className="relay">
        {next && next.length > 120 && query.trim() === plannedQuery && (
          <small>Planned next step: {next}</small>
        )}
        {!chosen ? (
          <>
            <form
              className="relay-search"
              onSubmit={(e) => {
                e.preventDefault();
                search();
              }}
            >
              <input
                ref={focus}
                aria-label="Next operation"
                value={query}
                maxLength={120}
                onChange={(e) => {
                  write(e.target.value);
                  list(undefined);
                  fail("");
                }}
                placeholder="What should happen next?"
              />
              <button
                type="submit"
                className="subtle"
                disabled={query.trim().length < 3}
              >
                <Search size={14} />
                Find tools
              </button>
            </form>
            {matches?.unverified && (
              <small role="status">
                {matches.options.length
                  ? "Catalog suggestions only. We couldn't check which tool fits this task."
                  : "We couldn't check which tool fits this task. Try another search."}
              </small>
            )}
            {matches?.options.map((m) => (
              <button
                type="button"
                key={m.option.key}
                className="relay-option"
                onClick={() =>
                  void perform(async () => {
                    setInfo(await measure(asset));
                    choose(0);
                    pick(m);
                  })
                }
              >
                <span>
                  {m.option.name}
                  <small>{m.option.studio!.provider}</small>
                </span>
                <b>{m.option.studio!.rate}</b>
                <ArrowRight size={15} />
              </button>
            ))}
            {matches && !matches.unverified && !matches.options.length && (
              <small role="status">
                No match with a compatible {asset.kind} input. Try a different
                operation.
              </small>
            )}
          </>
        ) : (
          selected &&
          studio &&
          target && (
            <>
              <div className="relay-picked">
                <Layers size={17} />
                <span>
                  {selected.name}
                  <small>
                    {studio.provider} · {studio.rate}
                  </small>
                </span>
                <button
                  type="button"
                  className="subtle"
                  onClick={() => {
                    pick(undefined);
                    fail("");
                    requestAnimationFrame(() => focus.current?.focus());
                  }}
                >
                  Change
                </button>
              </div>
              <div className="relay-bind">
                <span>
                  Step {parent.step} · {asset.kind}
                </span>
                <ArrowRight size={15} />
                {chosen.fields.length === 1 ? (
                  <b>{inputLabel(target)}</b>
                ) : (
                  <select
                    aria-label="Destination field"
                    value={field}
                    onChange={(e) => choose(+e.target.value)}
                  >
                    {chosen.fields.map((f, i) => (
                      <option key={f.section + f.key} value={i}>
                        {inputLabel(f)}
                      </option>
                    ))}
                  </select>
                )}
              </div>
              <small>
                {copy
                  ? "Review stages a temporary copy on Monid for one hour. "
                  : asset.kind === "text"
                    ? "Uses the current text from the editor. "
                    : ""}
                {child ? "Continuing replaces later steps. " : ""}Review before
                sending to {studio.provider}.
              </small>
              <fieldset disabled={!!errorText}>
                {remaining.length ? (
                  <StudioForm
                    key={target.section + target.key}
                    studio={{
                      ...studio,
                      fields: remaining,
                      program: surface(remaining),
                    }}
                    input={measurements(remaining, info)}
                    onReview={review}
                  />
                ) : (
                  <button
                    type="button"
                    className="primary"
                    onClick={() => review({})}
                  >
                    Review fresh quote <ArrowRight size={15} />
                  </button>
                )}
              </fieldset>
            </>
          )
        )}
      </fieldset>
      {pending && (
        <small role="status">
          <LoaderCircle className="spin" size={14} /> Preparing the next step…
        </small>
      )}
      {(error || errorText) && <small role="alert">{error || errorText}</small>}
    </details>
  );
}
