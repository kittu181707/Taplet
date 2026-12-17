"use client";

import { useState, useRef, useEffect, type CSSProperties } from "react";
import { flushSync } from "react-dom";
import { ArrowUpRight } from "lucide-react";
import type { RecentDockApp } from "./desktop";
import { product } from "./identity";
import { TaskIcon } from "./lazy-icons";

// The six small drawings give way to the letters of the wordmark.
const stamps = [
  <path
    key="sun"
    fill="#ffbf59"
    d="M12 1L15 5L20 4L19 9L23 12L19 15L20 20L15 19L12 23L9 19L4 20L5 15L1 12L5 9L4 4L9 5Z"
  />,
  <path
    key="heart"
    fill="#ed8b91"
    d="M12 21Q1 13 2 8Q4 0 12 6Q20 0 22 8Q23 13 12 21Z"
  />,
  <path
    key="note"
    fill="#91b8d8"
    d="M10 16V4L21 2V8L14 9V17C14 24 2 24 2 18Q2 13 10 16Z"
  />,
  <g key="flower" fill="#e8abc1">
    <path d="M8 7C7 0 17 0 16 7C24 4 25 15 18 14C23 21 13 24 12 17C10 24 1 21 6 14C-1 15 0 4 8 7Z" />
    <circle cx="12" cy="11" r="3" fill="#ffe59d" />
  </g>,
  <path
    key="star"
    fill="#ffcf56"
    d="M12 1Q15 1 16 8Q29 8 19 15Q22 26 12 19Q2 26 5 15Q-5 8 8 8Q9 1 12 1Z"
  />,
  <path key="moon" fill="#baacdb" d="M20 15A10 10 0 1 1 10 2Q6 17 20 15Z" />,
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
              viewBox="0 0 24 24"
              stroke="#492f32"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              {stamps[i]}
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
                  <span className="recent-caption">
                    <small>{app.saved ? "Saved app" : "Recently used"}</small>
                    <span className={edge ? "edge-label" : "dock-label"}>
                      {app.title}
                    </span>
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
