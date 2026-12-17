"use client";

import { memo, useState, type CSSProperties } from "react";
import { positions, slot, useWheel, pitch, mirror } from "./use-wheel";
import { ArrowUpRight, ChevronLeft, ChevronRight } from "lucide-react";
import type { RecentDockApp } from "./desktop";
import { product } from "./identity";
import { TaskIcon } from "./lazy-icons";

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
      onFocus={(e) => {
        if (e.currentTarget.matches(":focus-visible")) replay((n) => n + 1);
      }}
      onPointerEnter={(e) => {
        if (e.pointerType === "mouse") replay((n) => n + 1);
      }}
    >
      <span className="taplet-lockup" key={play} aria-hidden>
        <svg viewBox="0 0 32 32">
          <rect width="32" height="32" rx="8" fill="#161513" />
          <rect x="18" y="4" width="10" height="10" rx="3" fill="#f09eb0" />
          <rect x="4" y="18" width="10" height="10" rx="3" fill="#96b9f2" />
          <rect x="4" y="4" width="10" height="10" rx="3" fill="#ffbf61" />
          <g className="taplet-window">
            <rect x="4" y="4" width="24" height="24" rx="4" fill="#ffbf61" />
            <path
              fill="#fffaf0"
              d="M4 11h24v13a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4Z"
            />
            <g fill="#161513">
              <circle cx="8" cy="7.5" r="1.2" />
              <circle cx="12" cy="7.5" r="1.2" />
              <rect x="8" y="15" width="14" height="2.5" rx="1.25" />
              <rect x="8" y="20" width="9" height="2.5" rx="1.25" />
            </g>
          </g>
          <path
            className="taplet-pointer"
            fill="#fffaf0"
            d="M14 14 29 19.5 23.6 21.7 28.6 26.7 26 29.3 21 24.3 19 29Z"
          />
        </svg>
        <strong>
          {Array.from(product).map((letter, i) => (
            <b key={i} style={{ "--i": i } as CSSProperties}>
              {letter}
            </b>
          ))}
        </strong>
      </span>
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
        <TaskIcon app={app} />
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
          {[...positions, ...positions].map((initial, i) => {
            const edge = i >= positions.length;
            const n = slot(initial + offset);
            const position = (edge ? mirror(n) : n) - offset;
            const index = i % positions.length;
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
                  key={i}
                  aria-hidden
                  className={classes + (edge ? " edge-print" : "")}
                  data-slot={edge ? undefined : n}
                  style={style}
                >
                  {caption}
                </div>
              );
            return (
              <button
                key={i}
                className={classes + " action-card"}
                data-slot={n}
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
