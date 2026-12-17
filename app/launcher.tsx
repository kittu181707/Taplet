"use client";

import { useState, useRef, useEffect, type CSSProperties } from "react";
import { ArrowUpRight } from "lucide-react";
import type { RecentDockApp } from "./desktop";
import { product } from "./identity";
import { TaskIcon } from "./lazy-icons";

// Pixel silhouettes share a 16-unit grid so the cursor and letters scale together.
const stamps = [
  "M2 2h2v1h2v1h2v1h2v1h2v1h2v2H9l3 5H9l-3-5-4 4Z",
  "M1 3h5l2 2h7v9H1z M2 7h12",
  "M2 2h10l2 2v10H2z M5 2v4h6V2M5 14V9h6v5",
  "M4 7V4l2-2h4l2 2v3M2 7h12v7H2z M8 9v3",
  "M1 2h14v10H1z M8 12v2m-4 0h8M3 4h4",
  "M1 4h14v10H1z M4 2v4m8-4v4M1 7h14M4 10h2m2 0h3",
  "M1 4h2V2h3v2h4V2h3v2h2v5h-2v2h-2v2H9v2H7v-2H5v-2H3V9H1z",
];
export function Brand({
  disabled,
  home,
}: {
  disabled: boolean;
  home: () => void;
}) {
  const [play, replay] = useState(0);
  return (
    <button
      type="button"
      className="brand"
      disabled={disabled}
      aria-label={product + " home"}
      onClick={home}
      onPointerEnter={(e) => {
        if (e.pointerType === "mouse") replay((n) => n + 1);
      }}
    >
      <strong key={play} aria-hidden>
        {Array.from(product + ".").map((letter, i) => (
          <span key={i} style={{ "--i": i } as CSSProperties}>
            <b>{letter}</b>
            <svg
              viewBox="0 0 16 16"
              fill="#5198fc"
              stroke="#171717"
              shapeRendering="crispEdges"
            >
              <path d={stamps[i]} />
            </svg>
          </span>
        ))}
      </strong>
    </button>
  );
}

type RecentProps = {
  apps: RecentDockApp[];
  restoring?: RecentDockApp;
  open: (app: RecentDockApp) => void;
};
function preview({ apps, restoring }: RecentProps) {
  return restoring && apps.includes(restoring)
    ? [restoring, ...apps.filter((a) => a !== restoring)]
    : apps;
}
function label(app: RecentDockApp) {
  return (app.id === undefined ? "Reopen " : "Restore ") + app.title;
}
export function Dock(props: RecentProps & { ready: boolean; active: number }) {
  if (!props.apps.length) return null;
  return (
    <section className="switcher" aria-label="App switcher">
      <div role="group" aria-label="Recent apps" className="dock">
        {preview(props).map((app) => (
          <button
            key={app.saved ? "saved:" + app.saved.appId : "live:" + app.id}
            data-app={app.id}
            data-reopen={app.id === undefined ? "" : undefined}
            aria-busy={app === props.restoring || undefined}
            aria-pressed={props.active === app.id}
            aria-label={
              props.active === app.id ? "Show " + app.title : label(app)
            }
            type="button"
            disabled={!props.ready}
            title={app.title}
            onClick={() => props.open(app)}
          >
            <TaskIcon app={app} />
            <span aria-hidden className="dock-label">
              {app.title}
            </span>
            {app === props.restoring && (
              <span className="app-state" role="status">
                Opening…
              </span>
            )}
          </button>
        ))}
      </div>
    </section>
  );
}

const cards = [
  ["create", "Describe a task"],
  ["shelf", "Open library"],
  ["search", "Explore tools"],
  ["log", "View account"],
  ["voice", "Voice input"],
] as const;
const positions = [0, 1, -1, 2, -2];
// Keep the five visible positions in the closed range -2 through 2.
const slot = (n: number) => ((((n + 2) % 5) + 5) % 5) - 2;
export function RecentWheel(
  props: RecentProps & {
    disabled: boolean;
    actions: Record<(typeof cards)[number][0], () => void>;
  },
) {
  const [{ offset, previous }, turn] = useState({ offset: 0, previous: 0 });
  function setOffset(offset: number) {
    turn((state) => ({ offset, previous: state.offset }));
  }
  const wheel = useRef<HTMLDivElement>(null);
  const touch = useRef<{ x: number; y: number } | null>(null);
  const moved = useRef(false);
  const ordered = preview(props);
  function rotate(direction: number) {
    turn((state) => ({
      offset: slot(state.offset + direction),
      previous: state.offset,
    }));
  }
  useEffect(() => {
    let sum = 0,
      last = -Infinity,
      previous = 0;
    function scroll(e: WheelEvent) {
      if (
        !wheel.current ||
        e.ctrlKey ||
        e.metaKey ||
        !e.deltaY ||
        document.querySelector("dialog[open]") ||
        !(e.target instanceof Element) ||
        e.target.closest(".open-windows-list,.action-card,.error") ||
        (e.target instanceof HTMLTextAreaElement &&
          e.target.scrollHeight > e.target.clientHeight) ||
        wheel.current.querySelector(".action-card:hover")
      )
        return;
      if (e.timeStamp - previous > 180 || sum * e.deltaY < 0) sum = 0;
      previous = e.timeStamp;
      if (e.timeStamp - last < 260) return;
      sum += e.deltaY * (e.deltaMode ? 32 : 1);
      if (Math.abs(sum) < 26) return;
      last = e.timeStamp;
      rotate(Math.sign(sum));
      sum = 0;
    }
    window.addEventListener("wheel", scroll, { passive: true });
    return () => window.removeEventListener("wheel", scroll);
  }, []);
  return (
    <div
      className={"workspace-actions" + (ordered.length ? " dock" : "")}
      ref={wheel}
      role="group"
      aria-label={ordered.length ? "Recent apps" : "Quick actions"}
      onTouchStart={(e) => {
        const p = e.touches[0];
        moved.current = false;
        touch.current =
          e.touches.length === 1 ? { x: p.clientX, y: p.clientY } : null;
      }}
      onTouchEnd={(e) => {
        const p = e.changedTouches[0],
          start = touch.current;
        touch.current = null;
        if (!start) return;
        const x = p.clientX - start.x,
          y = start.y - p.clientY;
        const change = Math.abs(x) > Math.abs(y) ? x : y;
        if (Math.abs(change) > 28) {
          moved.current = true;
          rotate(Math.sign(change));
        }
      }}
      onTouchCancel={() => {
        touch.current = null;
      }}
    >
      {cards.map(([kind, title], index) => {
        const app = ordered[index];
        const position = slot(positions[index] + offset);
        return (
          <button
            type="button"
            key={kind}
            className={"action-card " + kind}
            data-slot={position}
            data-wrap={
              Math.abs(slot(positions[index] + previous) - position) > 2 ||
              undefined
            }
            data-app={app?.id}
            data-reopen={app && app.id === undefined ? "" : undefined}
            aria-busy={(app && app === props.restoring) || undefined}
            aria-label={app ? label(app) : title}
            title={app?.title ?? title}
            disabled={props.disabled}
            onPointerDown={() => {
              moved.current = false;
            }}
            onClick={(e) => {
              if (moved.current && e.detail) {
                moved.current = false;
                return;
              }
              if (app) props.open(app);
              else props.actions[kind]();
            }}
            onFocus={(e) => {
              if (e.currentTarget.matches(":focus-visible"))
                setOffset(-positions[index]);
            }}
            onKeyDown={(e) => {
              if (
                !["ArrowLeft", "ArrowRight", "ArrowDown", "ArrowUp"].includes(
                  e.key,
                )
              )
                return;
              e.preventDefault();
              const next = positions.indexOf(
                slot(
                  positions[index] +
                    (["ArrowRight", "ArrowUp"].includes(e.key) ? 1 : -1),
                ),
              );
              wheel.current
                ?.querySelectorAll("button")
                [next].focus({ preventScroll: true });
            }}
          >
            <span className="print-label" aria-hidden>
              {app ? (
                <>
                  <TaskIcon app={app} />
                  <span className="dock-label">{app.title}</span>
                </>
              ) : (
                title
              )}
              {app && app === props.restoring ? (
                <small>Opening…</small>
              ) : (
                <ArrowUpRight size={14} />
              )}
            </span>
          </button>
        );
      })}
    </div>
  );
}
