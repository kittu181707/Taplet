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
    // A native dialog sits above every z-index. Raise the pointer into the
    // same top layer without stealing focus or closing an existing popover.
    function layer() {
      if (!node.showPopover) return;
      if (document.querySelector("dialog:modal")) {
        node.popover = "manual";
        if (!node.matches(":popover-open")) node.showPopover();
      } else if (node.hasAttribute("popover")) {
        node.hidePopover();
        node.removeAttribute("popover");
      }
    }
    function dialogChanged(e: Event) {
      if (!node.hidden && e.target instanceof HTMLDialogElement) layer();
    }
    function hide() {
      node.hidden = true;
      document.documentElement.removeAttribute("data-plane");
    }
    function follow(e: PointerEvent) {
      if (
        e.pointerType !== "mouse" ||
        !(e.target instanceof Element) ||
        e.target.closest(
          "input:not([type=checkbox],[type=radio]),textarea,[contenteditable],video,audio,iframe,[role=slider]",
        )
      ) {
        if (!node.hidden) hide();
        return;
      }
      if (node.hidden) {
        layer();
        node.hidden = false;
        document.documentElement.setAttribute("data-plane", "");
      }
      if (node.hasAttribute("popover") !== !!e.target.closest("dialog"))
        layer();
      if (node.hasAttribute("popover")) {
        node.classList.toggle(
          "inverse",
          !!e.target.closest('.primary,.resume-open,[aria-pressed="true"]'),
        );
      }
      node.style.transform =
        "translate3d(" + (e.clientX - 1) + "px," + (e.clientY - 1) + "px,0)";
      if (e.movementX)
        node.style.setProperty(
          "--bank",
          Math.max(-10, Math.min(e.movementX, 10)) + "deg",
        );
    }
    function configure() {
      hide();
      window.removeEventListener("pointermove", follow);
      if (media.matches)
        window.addEventListener("pointermove", follow, { passive: true });
    }
    configure();
    document.addEventListener("toggle", dialogChanged, true);
    media.addEventListener("change", configure);
    document.documentElement.addEventListener("pointerleave", hide);
    window.addEventListener("blur", hide);
    return () => {
      hide();
      document.removeEventListener("toggle", dialogChanged, true);
      media.removeEventListener("change", configure);
      window.removeEventListener("pointermove", follow);
      document.documentElement.removeEventListener("pointerleave", hide);
      window.removeEventListener("blur", hide);
    };
  }, []);
  return (
    <div className="plane-cursor" ref={plane} aria-hidden hidden>
      <svg
        width="24"
        height="24"
        viewBox="0 0 12 12"
        fill="currentColor"
        shapeRendering="crispEdges"
      >
        <path d="M0 0H2V1H4V2H6V3H8V4H10V5H12V6H10V7H8V6H7V5H6V4H5V3H4V4H3V5H4V6H5V7H6V8H7V10H6V12H5V10H4V8H3V6H2V4H1V2H0Z" />
        <path
          className="pixel-wake"
          d="M9 8h1v1H9zM8 10h1v1H8zM11 10h1v1h-1z"
        />
      </svg>
    </div>
  );
}
