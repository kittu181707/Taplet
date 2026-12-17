import { ReceiptText } from "lucide-react";
import { inputLabel, isTemporary, measurementScale } from "@/lib/studio";
import { dollars, type Quote } from "@/lib/workspace";

function inputValue(value: unknown, scale?: number) {
  if (scale && typeof value === "number")
    return Number((value / scale).toFixed(6));
  if (isTemporary(value) || (Array.isArray(value) && value.some(isTemporary)))
    return "Temporary upload";
  if (typeof value === "string") return value;
  return JSON.stringify(value, (_key, part) =>
    isTemporary(part) ? "Temporary upload" : part,
  );
}

export function QuoteReview({ quote }: { quote: Quote }) {
  const paid = quote.price > 0;
  const repeatsHeading = quote.title === quote.source;
  const inputs = Object.entries(quote.input).flatMap(([section, params]) =>
    Object.entries(params).map(([key, value]) => {
      const field = quote.studio?.fields.find(
        (control) => control.key === key && control.section === section,
      );
      return {
        key: section + "." + key,
        label: field
          ? inputLabel(field)
          : key.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/[._-]/g, " "),
        value: inputValue(value, field ? measurementScale(field) : undefined),
      };
    }),
  );
  return (
    <section className="proposal quote-review" aria-label="Run quote">
      <div className="quote-review-top">
        <div className="quote-review-tool">
          <span className="quote-review-kicker">
            <ReceiptText size={15} aria-hidden="true" />
            Step {quote.step} · Review quote
          </span>
          <strong>
            {repeatsHeading ? quote.provider || "Monid tool" : quote.source}
          </strong>
          <small>
            {repeatsHeading
              ? "Run through Monid"
              : quote.provider
                ? quote.provider + " via Monid"
                : "Through Monid"}
          </small>
        </div>
        <div className="quote-review-limit">
          <span className="quote-review-kicker">
            {paid ? "Approval limit" : "Run charge"}
          </span>
          <b>{dollars(quote.price)}</b>
          {quote.usageEstimate != null && quote.usageEstimate < quote.price && (
            <small>Estimated usage {dollars(quote.usageEstimate)}</small>
          )}
        </div>
      </div>
      {quote.basis && (
        <p className="quote-review-basis">
          {quote.basis}
          {quote.studio?.metered
            ? " · Actual charge depends on provider usage."
            : ""}
        </p>
      )}
      {inputs.length > 0 ? (
        <dl className="inputs quote-review-inputs" aria-label="Inputs sent">
          {inputs.map((input) => (
            <div key={input.key}>
              <dt>{input.label}</dt>
              <dd>{input.value}</dd>
            </div>
          ))}
        </dl>
      ) : (
        <p className="quote-review-empty">No parameters required.</p>
      )}
      {quote.offer && (
        <details className="offer">
          <summary>{quote.offer.label} · Usage limits</summary>
          <p>{quote.offer.limits}</p>
        </details>
      )}
      {paid && (
        <div
          className="funding"
          data-unavailable={Boolean(quote.funding?.unavailable)}
        >
          <p>
            {quote.funding?.unavailable ??
              "Paid from the shared Monid wallet. Each step needs approval."}
          </p>
        </div>
      )}
    </section>
  );
}
