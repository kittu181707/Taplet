"use client";

import {
  useState,
  useRef,
  useId,
  useLayoutEffect,
  type ReactNode,
} from "react";
import { Maximize2, Minimize2, Minus, X, PanelsTopLeft } from "lucide-react";

import { AppMark } from "./lazy-icons";
import type { IconDesign } from "@/lib/dock-icon";
type Mode = "open" | "closed" | "zoomed";

export function AppWindow({
  title,
  design,
  source,
  count,
  edit,
  minimize,
  children,
}: {
  title: string;
  design?: IconDesign;
  source: string;
  count: number;
  edit: () => void;
  minimize: () => void;
  children: ReactNode;
}) {
  const [mode, setMode] = useState<Mode>("open");
  const id = useId();
  const frame = useRef<HTMLDivElement>(null);
  const reopen = useRef<HTMLButtonElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  const closed = mode === "closed";
  const zoomed = mode === "zoomed";
  const toggleZoom = () => setMode(zoomed ? "open" : "zoomed");

  useLayoutEffect(() => {
    if (!zoomed) return;
    const node = frame.current!;
    node.scrollIntoView({
      block: "start",
      behavior: matchMedia("(prefers-reduced-motion: reduce)").matches
        ? "instant"
        : "smooth",
    });
    function escape(e: KeyboardEvent) {
      if (
        e.key === "Escape" &&
        node.getClientRects().length &&
        !document.querySelector("dialog[open]")
      )
        setMode("open");
    }
    window.addEventListener("keydown", escape, true);
    return () => window.removeEventListener("keydown", escape, true);
  }, [zoomed]);

  return (
    <>
      {closed && (
        <button
          className="subtle reopen"
          ref={reopen}
          aria-controls={id}
          onClick={() => {
            setMode("open");
            requestAnimationFrame(() => close.current?.focus());
          }}
        >
          <PanelsTopLeft size={17} /> Reopen {title}
        </button>
      )}
      <div
        className="app-window"
        tabIndex={-1}
        ref={frame}
        data-mode={mode}
        hidden={closed}
      >
        <div className="resulthead">
          <div className="lights">
            <button
              ref={close}
              aria-label="Close window"
              title="Close window"
              onClick={() => {
                setMode("closed");
                requestAnimationFrame(() => reopen.current?.focus());
              }}
            >
              <X />
            </button>
            <button
              aria-label="Minimize window"
              title="Minimize into Dock"
              onClick={minimize}
            >
              <Minus />
            </button>
            <button
              aria-label={zoomed ? "Exit zoom" : "Zoom window"}
              title={zoomed ? "Exit zoom (Esc)" : "Zoom window"}
              aria-pressed={zoomed}
              onClick={toggleZoom}
            >
              {zoomed ? <Minimize2 /> : <Maximize2 />}
            </button>
          </div>
          <div className="window-title" onDoubleClick={toggleZoom}>
            <AppMark title={title} design={design} />
            <div>
              <h2>{title}</h2>
              <small>
                {source !== title && source + " · "}
                {count} {count === 1 ? "result" : "results"}
              </small>
            </div>
          </div>
          <button className="subtle" onClick={edit}>
            Edit task
          </button>
        </div>
        {/* Retain the renderer, including unsaved edits, across window actions. */}
        <div id={id} className="window-content" inert={closed}>
          <div>
            <div className="window-inset">{children}</div>
          </div>
        </div>
      </div>
    </>
  );
}
