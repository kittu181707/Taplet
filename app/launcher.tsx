"use client";

import { useState, useRef, useEffect, type CSSProperties } from "react";
import { flushSync } from "react-dom";
import { ArrowUpRight } from "lucide-react";
import type { RecentDockApp } from "./desktop";
import { Eagle } from "./eagle";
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
        {Array.from(product).map((letter, i) => (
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
      <i aria-hidden className="brand-eagle">
        <Eagle />
      </i>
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
  const [offset, setOffset] = useState(0);
  const wheel = useRef<HTMLDivElement>(null);
  const touch = useRef<{ x: number; y: number } | null>(null);
  const moved = useRef(false);
  const ordered = preview(props);
  const rotate = useRef((_direction: number, _absolute = false) => {});
  useEffect(() => {
    const root = wheel.current!;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    const rotor = root.querySelector<HTMLElement>(".wheel-rotor")!;
    let motion: Animation | undefined;
    let settled = 0,
      target = 0,
      from = 0,
      to = 0;

    // Spin one composited layer. Recycle the edge prints only at a detent.
    function settle(next: number) {
      settled = next;
      flushSync(() => setOffset(slot(settled)));
    }
    function move(start: number) {
      from = start;
      to = settled + Math.sign(target - settled);
      if (Math.abs(to - start) < 0.001) {
        settle(to);
        return;
      }
      const angle = (position: number) => ({
        transform: "rotate(calc(" + (position - settled) + " * var(--pitch)))",
      });
      const turn = rotor.animate([angle(from), angle(to)], {
        duration: 260,
        easing: "cubic-bezier(.2,.66,.28,1)",
        fill: "forwards",
      });
      motion = turn;
      turn.onfinish = () => {
        if (motion !== turn) return;
        motion = undefined;
        turn.cancel();
        settle(to);
        if (target !== settled) move(settled);
      };
    }
    rotate.current = (direction, absolute = false) => {
      const progress = motion?.effect?.getComputedTiming().progress ?? 0;
      const position = motion ? from + (to - from) * progress : settled;
      const nearest = Math.round(position);
      target = absolute
        ? nearest + slot(direction - nearest)
        : target + direction;
      if (!absolute)
        target = Math.max(nearest - 1, Math.min(nearest + 1, target));
      motion?.cancel();
      motion = undefined;
      if (reduced.matches) {
        settle(target);
        return;
      }
      if (nearest !== settled) settle(nearest);
      move(position);
    };
    let sum = 0,
      previous = -Infinity,
      consumed = false;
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
      // A trackpad keeps emitting smaller deltas after the fingers lift.
      // Count the whole burst once, but accept a deliberate reversal at once.
      if (e.timeStamp - previous > 145 || sum * e.deltaY < 0) {
        sum = 0;
        consumed = false;
      }
      previous = e.timeStamp;
      if (consumed) return;
      sum += e.deltaY * (e.deltaMode ? 36 : 1);
      if (Math.abs(sum) < 24) return;
      consumed = true;
      rotate.current(Math.sign(sum));
    }
    window.addEventListener("wheel", scroll, { passive: true });
    return () => {
      window.removeEventListener("wheel", scroll);
      motion?.cancel();
    };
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
          rotate.current(Math.sign(change));
        }
      }}
      onTouchCancel={() => {
        touch.current = null;
      }}
    >
      <div className="wheel-rotor">
        {[...positions, -3, 3].map((initial, i) => {
          const edge = i >= positions.length;
          const position = edge ? initial : slot(initial + offset);
          const index = edge ? positions.indexOf(slot(initial - offset)) : i;
          const [kind, title] = cards[index];
          const app = ordered[index];
          const style = { "--position": position } as CSSProperties;
          const caption = (
            <span className="print-label" aria-hidden>
              {app ? (
                <>
                  <TaskIcon app={app} />
                  <span className={edge ? "edge-label" : "dock-label"}>
                    {app.title}
                  </span>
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
          );
          if (edge)
            return (
              <div
                key={initial}
                className={"wheel-print edge-print " + kind}
                style={style}
                aria-hidden
              >
                {caption}
              </div>
            );
          return (
            <button
              type="button"
              key={kind}
              className={"wheel-print action-card " + kind}
              data-slot={position}
              style={style}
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
                  rotate.current(-positions[index], true);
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
              {caption}
            </button>
          );
        })}
      </div>
    </div>
  );
}
