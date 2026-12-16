"use client";

import { useState, useRef, useId, useEffect, type ReactNode } from "react";
import {
  Maximize2,
  Minimize2,
  Minus,
  Plus,
  X,
  PanelsTopLeft,
} from "lucide-react";

type Mode = "open" | "closed" | "minimized" | "zoomed";

export function AppWindow({
  title,
  source,
  count,
  edit,
  children,
}: {
  title: string;
  source: string;
  count: number;
  edit: () => void;
  children: ReactNode;
}) {
  const [mode, setMode] = useState<Mode>("open");
  const id = useId();
  const frame = useRef<HTMLDivElement>(null);
  const reopen = useRef<HTMLButtonElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  const closed = mode === "closed";
  const minimized = mode === "minimized";
  const zoomed = mode === "zoomed";
  const collapsed = closed || minimized;
  const toggleZoom = () => setMode(zoomed ? "open" : "zoomed");

  useEffect(() => {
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
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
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
      <div className="app-window" ref={frame} data-mode={mode} hidden={closed}>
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
              aria-label={minimized ? "Restore window" : "Minimize window"}
              title={minimized ? "Restore window" : "Minimize window"}
              aria-expanded={!collapsed}
              aria-controls={id}
              onClick={() => setMode(minimized ? "open" : "minimized")}
            >
              {minimized ? <Plus /> : <Minus />}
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
            <h2>{title}</h2>
            <span>
              {source} · {count} {count === 1 ? "result" : "results"}
            </span>
          </div>
          <button className="subtle" onClick={edit}>
            Edit task
          </button>
        </div>
        {/* Retain the renderer, including unsaved edits, across window actions. */}
        <div id={id} className="window-content" inert={collapsed}>
          <div>
            <div className="window-inset">{children}</div>
          </div>
        </div>
      </div>
    </>
  );
}
