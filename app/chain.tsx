import { useState } from "react";
import { ArrowRight, Check, Link2, ChevronDown } from "lucide-react";
import { maxSteps, type Quote, type Row } from "@/lib/workspace";
import type { Stage } from "./use-flow";

export function Progress({
  steps,
  index,
  visit,
}: {
  steps: Stage[];
  index: number;
  visit: (i: number) => void;
}) {
  if (steps.length < 2 && !steps[0]?.quote.remaining) return null;
  return (
    <nav className="progress" aria-label="Task steps">
      {steps.map(({ quote, phase }, i) => (
        <button
          key={quote.id}
          aria-current={index === i ? "step" : undefined}
          onClick={() => visit(i)}
        >
          <span>{phase === "done" ? <Check size={15} /> : i + 1}</span>
          <div>
            <small>
              Step {i + 1} ·{" "}
              {phase === "done"
                ? "Complete"
                : phase === "failed"
                  ? "Needs attention"
                  : phase === "waiting"
                    ? "Pending"
                    : "Review"}
            </small>
            <b>{quote.source}</b>
          </div>
        </button>
      ))}
    </nav>
  );
}

export function Origin({ quote }: { quote: Quote }) {
  const data = quote.origin;
  if (!data) return null;
  return (
    <div className="origin">
      <strong>
        <Link2 size={16} />
        From step {quote.step - 1}
      </strong>
      <div>{data.title}</div>
      {data.bindings.map((b) => (
        <code key={b.to}>
          {b.from} → {b.to}
        </code>
      ))}
    </div>
  );
}

export function Handoff({
  quote,
  rows,
  selected,
  next,
  child,
  busy,
}: {
  quote: Quote;
  rows: Row[];
  selected: Row[];
  next: (id: string, goal: string) => void;
  child?: Stage;
  busy: boolean;
}) {
  const [goal, setGoal] = useState(child?.task ?? quote.remaining ?? "");
  const [chosen, choose] = useState(child?.quote.origin?.row ?? "");
  const [open, setOpen] = useState(!!quote.remaining && !child);
  const available = selected.length
    ? selected.map((s) => rows.find((r) => r.id === s.id)!)
    : rows;
  const row = available.find((r) => r.id === chosen) ?? available[0];
  if (quote.step >= maxSteps)
    return (
      <p className="notice">
        All {maxSteps} steps complete. Revisit any step above or export your
        results.
      </p>
    );
  return (
    <details
      className="handoff"
      open={open}
      onToggle={(e) => setOpen(e.currentTarget.open)}
    >
      <summary>
        <Link2 size={18} />
        {child
          ? "Change step " + (quote.step + 1)
          : quote.remaining
            ? "Continue to step " + (quote.step + 1)
            : "Use a result in another tool"}
        <ChevronDown size={17} />
      </summary>
      <div className="handoff-body">
        <label>
          {selected.length ? "From your shortlist" : "From all results"}
          <select value={row.id} onChange={(e) => choose(e.target.value)}>
            {available.map((r) => (
              <option value={r.id} key={r.id}>
                {r.id} · {r.title}
              </option>
            ))}
          </select>
        </label>
        <label>
          What should happen next?
          <textarea
            value={goal}
            onChange={(e) => setGoal(e.target.value)}
            maxLength={500}
            placeholder="Describe the next lookup using this record"
            rows={2}
          />
        </label>
        <button
          className="primary"
          disabled={busy || goal.trim().length < 3}
          onClick={() => next(row.id, goal)}
        >
          Find next tool <ArrowRight size={16} />
        </button>
      </div>
      <div className="handoff-note">
        <small>
          Uses the original record.{" "}
          {child ? "A new plan replaces later steps. " : ""}Review inputs before
          each run.
        </small>
        <button className="plain" onClick={() => setOpen(false)}>
          Stop here
        </button>
      </div>
    </details>
  );
}
