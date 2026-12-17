"use client";

import { useEffect, useRef } from "react";

// Leave native editing, resize handles and touch interactions alone.
export function PlaneCursor() {
  const plane = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const node = plane.current!;
    const media = matchMedia(
      "(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference) and (forced-colors: none)",
    );
    function hide() {
      node.hidden = true;
      document.documentElement.removeAttribute("data-plane");
    }
    function follow(e: PointerEvent) {
      if (
        e.pointerType !== "mouse" ||
        !(e.target instanceof Element) ||
        e.target.closest(
          "input,textarea,[contenteditable],dialog,video,audio,iframe,[role=slider]",
        )
      ) {
        if (!node.hidden) hide();
        return;
      }
      if (node.hidden) {
        node.hidden = false;
        document.documentElement.setAttribute("data-plane", "");
      }
      node.style.transform =
        "translate3d(" + (e.clientX - 1) + "px," + (e.clientY - 1) + "px,0)";
      if (e.movementX)
        node.style.setProperty(
          "--bank",
          Math.max(-14, Math.min(e.movementX, 14)) + "deg",
        );
    }
    function configure() {
      hide();
      window.removeEventListener("pointermove", follow);
      if (media.matches)
        window.addEventListener("pointermove", follow, { passive: true });
    }
    configure();
    media.addEventListener("change", configure);
    document.documentElement.addEventListener("pointerleave", hide);
    window.addEventListener("blur", hide);
    return () => {
      hide();
      media.removeEventListener("change", configure);
      window.removeEventListener("pointermove", follow);
      document.documentElement.removeEventListener("pointerleave", hide);
      window.removeEventListener("blur", hide);
    };
  }, []);
  return <div className="plane-cursor" ref={plane} aria-hidden hidden />;
}
