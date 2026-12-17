import { ChevronDown, ReceiptText } from "lucide-react";
import { dollars, type Quote } from "@/lib/workspace";
import type { Stage } from "./use-flow";

type ReceiptStep = {
  phase: Stage["phase"];
  quote: Pick<Quote, "step" | "source" | "provider" | "price">;
  result?: { cost?: number | null };
};

export function isReportedCost(value?: number | null): value is number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0)
    return false;
  const micros = Math.round(value * 1e6);
  return Number.isSafeInteger(micros) && micros / 1e6 === value;
}

function ReceiptIcon() {
  return (
    <span className="job-receipt-mark" aria-hidden="true">
      <ReceiptText className="receipt-icon" size={17} />
    </span>
  );
}

export function JobReceipt({ steps }: { steps: ReceiptStep[] }) {
  const completed = steps
    .filter(({ phase }) => phase === "done")
    .map(({ quote, result }) => ({
      quote,
      cost: isReportedCost(result?.cost) ? result.cost + 0 : null,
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
      <div
        className="bill job-receipt job-receipt-single"
        data-charge={cost === null || unresolved ? "pending" : "reported"}
      >
        <ReceiptIcon />
        <div className="job-receipt-headline">
          <span className="job-receipt-kicker">Monid receipt</span>
          <b role="status">
            {cost === null ? "Charge unconfirmed" : "Charged " + dollars(cost)}
          </b>
        </div>
        <div className="job-receipt-side">
          <span>
            Approved {dollars(quote.price)} · Step {quote.step}
          </span>
          {unresolved && <span role="status">Total pending</span>}
        </div>
      </div>
    );
  }

  // Only completed runs have a receipt. An unapproved quote is not a charge.
  const incomplete = completed.some(({ cost }) => cost === null);
  const sum = completed.reduce(
    (total, { cost }) => total + Math.round((cost ?? 0) * 1e6),
    0,
  );
  const pending =
    Boolean(unresolved) || incomplete || !Number.isSafeInteger(sum);
  return (
    <div
      className="bill job-receipt"
      data-charge={pending ? "pending" : "reported"}
    >
      <details className="job-receipt-details">
        <summary className="job-receipt-toggle">
          <ReceiptIcon />
          <span className="job-receipt-headline">
            <span className="job-receipt-kicker">
              Monid receipt · {completed.length} steps
            </span>
            <b role="status">
              {pending ? "Total pending" : "Task total " + dollars(sum / 1e6)}
            </b>
          </span>
          <span className="job-receipt-side">
            Details <ChevronDown size={15} aria-hidden="true" />
          </span>
        </summary>
        {pending && (
          <p className="receipt-note">
            {unresolved?.phase === "waiting"
              ? `Waiting for the result of step ${unresolved.quote.step}.`
              : unresolved
                ? `Step ${unresolved.quote.step} failed. Its charge is unconfirmed.`
                : incomplete
                  ? "A completed step has no confirmed charge."
                  : "The total couldn't be verified."}
          </p>
        )}
        <dl className="job-receipt-lines">
          {completed.map(({ quote, cost }) => (
            <div key={quote.step} className="job-receipt-line">
              <dt>
                <span>Step {quote.step}</span>
                <b>{quote.source}</b>
                {quote.provider && quote.source !== quote.provider && (
                  <span>{quote.provider}</span>
                )}
              </dt>
              <dd>
                Approved max {dollars(quote.price)} ·{" "}
                <b>
                  {cost === null
                    ? "Charge unconfirmed"
                    : "Charged " + dollars(cost)}
                </b>
              </dd>
            </div>
          ))}
        </dl>
      </details>
    </div>
  );
}
