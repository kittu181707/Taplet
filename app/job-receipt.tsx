import { Fragment } from "react";
import { ChevronDown, ReceiptText } from "lucide-react";
import { dollars, type Quote } from "@/lib/workspace";
import type { Stage } from "./use-flow";

type ReceiptStep = {
  phase: Stage["phase"];
  quote: Pick<Quote, "step" | "source" | "provider" | "price">;
  result?: { cost?: number | null };
};

export function isReportedCost(value?: number | null): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

export function JobReceipt({ steps }: { steps: ReceiptStep[] }) {
  const completed = steps
    .filter(({ phase }) => phase === "done")
    .map(({ quote, result }) => ({
      quote,
      cost: isReportedCost(result?.cost) ? result.cost : null,
    }));
  if (!completed.length) return null;

  const unresolved = steps.find(
    ({ phase, quote }) =>
      phase === "waiting" || (phase === "failed" && quote.price > 0),
  );
  if (completed.length === 1) {
    const { quote, cost } = completed[0];
    if (quote.price === 0 && cost === 0 && !unresolved) return null;
    return (
      <div className="bill" role="status">
        <b>
          <ReceiptText size={16} aria-hidden="true" />
          {cost === null ? "Charge unconfirmed" : "Charged " + dollars(cost)}
        </b>
        <span>
          Approved {dollars(quote.price)} · Step {quote.step}
        </span>
        {unresolved && <span>Total pending</span>}
      </div>
    );
  }

  // Only completed runs have a receipt. An unapproved quote is not a charge.
  let micros: number | null = unresolved ? null : 0;
  for (const { cost } of completed) {
    if (cost === null || micros === null) {
      micros = null;
      break;
    }
    micros += Math.round(cost * 1e6);
  }
  return (
    <div className="bill">
      <details style={{ width: "100%", minWidth: 0 }}>
        <summary>
          <b role="status">
            <ReceiptText
              className="receipt-icon"
              size={16}
              aria-hidden="true"
            />
            {micros === null
              ? "Total pending"
              : "Task total " + dollars(micros / 1e6)}
          </b>
          <span>
            Monid receipt · {completed.length} steps{" "}
            <ChevronDown size={15} aria-hidden="true" />
          </span>
        </summary>
        {micros === null && (
          <p className="receipt-note">
            {unresolved?.phase === "waiting"
              ? `Waiting for the result of step ${unresolved.quote.step}.`
              : unresolved
                ? `Step ${unresolved.quote.step} failed. Its charge is unconfirmed.`
                : "A completed step has no confirmed charge."}
          </p>
        )}
        <dl>
          {completed.map(({ quote, cost }) => (
            <Fragment key={quote.step}>
              <dt>Step {quote.step}</dt>
              <dd>
                <b>{quote.source}</b>
                {quote.provider && quote.source !== quote.provider
                  ? " · " + quote.provider
                  : null}
                <div>
                  Approved max {dollars(quote.price)} ·{" "}
                  {cost === null
                    ? "Charge unconfirmed"
                    : "Charged " + dollars(cost)}
                </div>
              </dd>
            </Fragment>
          ))}
        </dl>
      </details>
    </div>
  );
}
