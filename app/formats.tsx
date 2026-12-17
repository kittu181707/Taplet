import { ArrowLeftRight, ArrowRight, RotateCcw, Search } from "lucide-react";
import type { Asset } from "@/lib/studio";

// These describe inputs and outputs, never specific providers or operations.
const formats = [
  "image",
  "audio",
  "video",
  "text",
  "document",
  "data",
] as const satisfies readonly (Asset["kind"] | "data")[];
type Format = (typeof formats)[number];
type Side = "input" | "output";
export type Pair = { input?: Format; output?: Format; editing: Side };
const title = (value: string) => value[0].toUpperCase() + value.slice(1);

export function FormatPicker({
  pair,
  change,
  search,
  disabled,
  free,
}: {
  pair: Pair;
  change: (pair: Pair) => void;
  search: (query: string) => void;
  disabled: boolean;
  free: boolean;
}) {
  const { input, output, editing } = pair;
  const complete = !!(input && output);
  function choose(format: Format) {
    change({
      ...pair,
      [editing]: format,
      editing:
        editing === "input" && !output
          ? "output"
          : editing === "output" && !input
            ? "input"
            : editing,
    });
  }
  function slot(side: Side) {
    const value = pair[side];
    return (
      <button
        type="button"
        className="format-slot"
        disabled={disabled}
        aria-pressed={editing === side}
        aria-label={
          title(side) + " format" + (value ? ", " + title(value) : "")
        }
        onClick={() => change({ ...pair, editing: side })}
      >
        <span className="format-slot-label">{title(side)}</span>
        <span key={value} className="format-slot-value">
          {value ? title(value) : "Choose"}
        </span>
      </button>
    );
  }
  return (
    <section className="formats" aria-label="Find tools by format">
      <div className="format-top">
        <div>
          <h2>Find by format</h2>
          <p>Choose what goes in and what you want back.</p>
        </div>
        <button
          type="button"
          className="format-reset"
          onClick={() => change({ editing: "input" })}
          disabled={disabled || (!input && !output && editing === "input")}
        >
          <RotateCcw size={14} /> Reset
        </button>
      </div>
      <div className="format-route">
        {slot("input")}
        <button
          className="reverse"
          type="button"
          aria-label="Swap formats"
          title="Swap formats"
          disabled={disabled || (!input && !output)}
          onClick={() =>
            change({
              input: output,
              output: input,
              editing: editing === "input" ? "output" : "input",
            })
          }
        >
          {input || output ? (
            <ArrowLeftRight size={17} />
          ) : (
            <ArrowRight size={17} />
          )}
        </button>
        {slot("output")}
      </div>
      <div
        className="format-choices"
        role="group"
        aria-label={"Choose " + editing + " format"}
      >
        {formats.map((format) => (
          <button
            key={format}
            type="button"
            disabled={disabled}
            onClick={() => choose(format)}
            aria-pressed={pair[editing] === format}
          >
            <span className={"format-art " + format} aria-hidden="true" />
            <span>{title(format)}</span>
          </button>
        ))}
      </div>
      <div className="format-footer">
        <p role="status" className="format-hint">
          {complete
            ? free
              ? "Free tools only"
              : "Compare tools and rates"
            : "Pick an " + editing + " format"}
        </p>
        <button
          type="button"
          className="format-go"
          disabled={disabled || !complete}
          aria-label={free ? "Find tools (free only)" : "Find tools by format"}
          onClick={() => {
            if (input && output) search(input + " to " + output);
          }}
        >
          <Search size={18} />
          <span>Find tools</span>
        </button>
      </div>
    </section>
  );
}
