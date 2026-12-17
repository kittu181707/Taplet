"use client";

import { memo, useState, type CSSProperties } from "react";
import { positions, slot, useWheel, pitch } from "./use-wheel";
import { ArrowUpRight, ChevronLeft, ChevronRight } from "lucide-react";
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

const prints = ["create", "shelf", "search", "log", "voice"];
const Cover = memo(function Cover({
  app,
  edge,
  opening,
}: {
  app: RecentDockApp;
  edge: boolean;
  opening: boolean;
}) {
  return (
    <span className="app-cover" aria-hidden>
      <span className="cover-meta">
        {edge ? <span className="tile" /> : <TaskIcon app={app} />}
        <span>
          {opening ? "Opening…" : app.saved ? "Saved app" : "In this tab"}
        </span>
        <ArrowUpRight size={16} />
      </span>
      <span className={edge ? "edge-label" : "dock-label"}>{app.title}</span>
    </span>
  );
});
export function RecentWheel(props: RecentProps & { disabled: boolean }) {
  const { root, offset, turn } = useWheel();
  const apps = props.apps;
  const current = apps[positions.indexOf(slot(-offset))];
  return (
    <section className="recent-wheel" aria-label="Recently used apps">
      <div className="wheel-nav">
        <button
          type="button"
          aria-label="Previous card"
          disabled={props.disabled}
          onClick={() => turn.current(1)}
        >
          <ChevronLeft size={16} />
        </button>
        <h2>Recent apps</h2>
        <button
          type="button"
          aria-label="Next card"
          disabled={props.disabled}
          onClick={() => turn.current(-1)}
        >
          <ChevronRight size={16} />
        </button>
        <span className="sr-only" aria-live="polite">
          {current?.title ?? "Empty slot"}
        </span>
      </div>
      <div
        className={"workspace-actions" + (apps.length ? " dock" : "")}
        style={{ "--pitch": pitch + "deg" } as CSSProperties}
        ref={root}
        role="group"
        aria-label={apps.length ? "Recent apps" : "No recent apps yet"}
      >
        <div className="wheel-rotor">
          {[...positions, -3, 3].map((initial, i) => {
            const edge = i >= positions.length;
            const position = edge ? initial : slot(initial + offset);
            const index = edge ? positions.indexOf(slot(initial - offset)) : i;
            const app = apps[index];
            const style = { "--position": position } as CSSProperties;
            const kind = prints[index];
            const caption = app ? (
              <Cover app={app} edge={edge} opening={app === props.restoring} />
            ) : null;
            const classes =
              "wheel-print " + kind + (app ? " used-print" : " empty-print");
            if (edge || !app)
              return (
                <div
                  key={initial}
                  aria-hidden
                  className={classes + (edge ? " edge-print" : "")}
                  data-slot={edge ? undefined : position}
                  style={style}
                >
                  {caption}
                </div>
              );
            return (
              <button
                key={initial}
                className={classes + " action-card"}
                data-slot={position}
                style={style}
                data-app={app.id}
                data-reopen={app.id === undefined ? "" : undefined}
                aria-busy={app === props.restoring || undefined}
                aria-label={label(app)}
                title={app.title}
                disabled={props.disabled}
                onClick={() => props.open(app)}
                onFocus={(e) => {
                  if (e.currentTarget.matches(":focus-visible"))
                    turn.current(-initial, true);
                }}
                onKeyDown={(e) => {
                  if (
                    ![
                      "ArrowLeft",
                      "ArrowRight",
                      "ArrowDown",
                      "ArrowUp",
                    ].includes(e.key)
                  )
                    return;
                  e.preventDefault();
                  const direction = ["ArrowRight", "ArrowUp"].includes(e.key)
                    ? 1
                    : -1;
                  for (let d = 1; d <= 5; d++) {
                    const next = positions.indexOf(
                      slot(initial + direction * d),
                    );
                    if (!apps[next]) continue;
                    root.current
                      ?.querySelectorAll("button")
                      [next]?.focus({ preventScroll: true });
                    break;
                  }
                }}
              >
                {caption}
              </button>
            );
          })}
        </div>
        {!apps.length && (
          <p className="empty-recents">Your apps will appear here</p>
        )}
      </div>
    </section>
  );
}
