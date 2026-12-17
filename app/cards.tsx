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
