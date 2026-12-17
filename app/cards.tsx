import { ArrowUpRight, Bookmark, Mic, Search } from "lucide-react";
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

type Kind = "catalog" | "saved" | "voice";
const designs = {
  catalog: { title: "Tools", caption: "Browse catalog", Icon: Search },
  saved: { title: "Saved", caption: "Your apps", Icon: Bookmark },
  voice: { title: "Voice", caption: "Dictate task", Icon: Mic },
};

export function Cover({ kind }: { kind: Kind }) {
  const { title, caption, Icon } = designs[kind];
  return (
    <span className={"cover " + kind} aria-hidden="true">
      <span className="cover-title">
        {title}
        <Icon />
      </span>
      <span className="object" />
      <span className="cover-foot">
        {caption}
        <ArrowUpRight />
      </span>
    </span>
  );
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

export function Deck({
  disabled,
  listening,
  browse,
  library,
  dictate,
}: {
  disabled: boolean;
  listening: boolean;
  browse: () => void;
  library: () => void;
  dictate: () => void;
}) {
  return (
    <div className="deck" data-listening={listening || undefined}>
      <div className="orbits" aria-hidden="true" />
      {listening ? (
        <button
          className="listening"
          type="button"
          aria-label="Finish voice input"
          onClick={dictate}
        >
          <Signal />
          <span>Tap to finish</span>
        </button>
      ) : (
        <>
          <button
            className="case tools-case"
            aria-label="Browse tools"
            disabled={disabled}
            onFocus={() => void import("./guided").catch(() => {})}
            onPointerEnter={() => void import("./guided").catch(() => {})}
            type="button"
            onClick={() => moveCard(browse)}
          >
            <Cover kind="catalog" />
          </button>
          <button
            className="case saved-case"
            aria-label="Open saved apps"
            disabled={disabled}
            onClick={library}
            type="button"
          >
            <Cover kind="saved" />
          </button>
          <button
            className="case voice-case"
            aria-label="Start voice input"
            disabled={disabled}
            onClick={dictate}
            type="button"
          >
            <Cover kind="voice" />
          </button>
        </>
      )}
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
