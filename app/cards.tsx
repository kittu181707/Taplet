import { flushSync } from "react-dom";

// Keep navigation synchronous when the browser can't animate the two states.
export function moveCard(update: () => void, source?: Element | null) {
  if (
    !document.startViewTransition ||
    matchMedia("(prefers-reduced-motion: reduce)").matches
  ) {
    update();
    return;
  }
  if (source instanceof HTMLElement)
    source.style.viewTransitionName = "tool-mark";
  document.startViewTransition(() => {
    if (source instanceof HTMLElement) source.style.viewTransitionName = "";
    flushSync(update);
  });
}

const levels = [
  14, 21, 33, 46, 65, 73, 94, 100, 89, 72, 60, 56, 68, 78, 70, 54, 39, 27, 15,
];
function Signal() {
  return (
    <span className="signal" aria-hidden="true">
      {levels.map((height, i) => (
        <i
          key={i}
          style={
            {
              "--i": i,
              "--height": height + "%",
            } as React.CSSProperties
          }
        />
      ))}
    </span>
  );
}

export function Listening({ stop }: { stop: () => void }) {
  return (
    <div className="voice-stage">
      <button
        className="listening"
        type="button"
        aria-label="Finish voice input"
        onClick={stop}
      >
        <Signal />
        <span>Tap to finish</span>
      </button>
    </div>
  );
}

export function Ripple() {
  return (
    <div className="ripple" aria-hidden="true">
      <i />
      <i />
      <i />
      <i />
      <span />
    </div>
  );
}
