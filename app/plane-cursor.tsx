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
        viewBox="0 0 24 24"
        fill="currentColor"
        shapeRendering="crispEdges"
      >
        <path d="M0 0H4V1H7V2H10V4H15V6H20V8H24V10H20V11H17V12H15V11H13V9H10V7H8V6H6V8H8V11H10V14H12V16H13V19H12V22H11V24H9V21H8V18H6V13H4V9H2V5H1V3H0Z" />
      </svg>
    </div>
  );
}
