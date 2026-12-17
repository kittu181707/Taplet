"use client";

import { useState } from "react";
import { ChevronRight, PanelsTopLeft } from "lucide-react";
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
  return (
    <button
      type="button"
      className="brand"
      aria-label={product + " home"}
      disabled={disabled}
      onClick={home}
    >
      <strong>{product}</strong>
    </button>
  );
}

export function Dock({
  dashboard,
  restoring,
  apps,
  active,
  open,
  ready,
}: {
  dashboard: boolean;
  restoring?: RecentDockApp;
  apps: RecentDockApp[];
  active: number;
  open: (app: RecentDockApp) => void;
  ready: boolean;
}) {
  const [filter, setFilter] = useState("All");
  // Preview recency while fetching a saved version. The committed dock order
  // stays intact if opening fails.
  const ordered =
    restoring && apps.includes(restoring)
      ? [restoring, ...apps.filter((a) => a !== restoring)]
      : apps;
  const shown = ordered.filter(
    (app) =>
      !dashboard ||
      filter === "All" ||
      (filter === "Open" ? app.id !== undefined : !!app.saved),
  );
  if (!apps.length) return null;
  return (
    <section
      className={dashboard ? "recents" : "switcher"}
      aria-label="App switcher"
    >
      {dashboard && (
        <div className="between recent-heading">
          <h2>Recent apps</h2>
          <div
            role="group"
            aria-label="Filter recent apps"
            className="recent-filters"
          >
            {["All", "Open", "Saved"].map((label) => (
              <button
                key={label}
                aria-label={label + " recent apps"}
                type="button"
                aria-pressed={filter === label}
                onClick={() => setFilter(label)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      )}
      {shown.length ? (
        <div role="group" aria-label="Recent apps" className="dock">
          {shown.map((app) => (
            <button
              key={app.saved ? "saved:" + app.saved.appId : "live:" + app.id}
              data-app={app.id}
              aria-busy={app === restoring || undefined}
              data-reopen={app.id === undefined ? "" : undefined}
              aria-pressed={active === app.id}
              aria-label={
                (active === app.id
                  ? "Show "
                  : app.id === undefined
                    ? "Reopen "
                    : "Restore ") + app.title
              }
              type="button"
              disabled={!ready}
              title={app.title}
              onClick={() => open(app)}
            >
              <TaskIcon app={app} />
              <span aria-hidden="true" className="dock-label">
                {app.title}
              </span>
              {app === restoring ? (
                <span className="app-state" role="status">
                  Opening…
                </span>
              ) : (
                dashboard && (
                  <>
                    <span className="app-state">
                      {app.id !== undefined ? "Open" : ""}
                      {app.saved
                        ? (app.id !== undefined ? " · " : "") +
                          "Saved v" +
                          app.saved.version
                        : ""}
                    </span>
                    <ChevronRight size={16} />
                  </>
                )
              )}
            </button>
          ))}
        </div>
      ) : (
        <div className="no-apps" role="status">
          <PanelsTopLeft size={26} aria-hidden="true" />
          <b>
            {filter === "All"
              ? "No recent apps"
              : filter === "Open"
                ? "No open apps"
                : "No saved apps in recents"}
          </b>
          <p>
            {filter === "Saved"
              ? "Open an app from Saved apps to see it here."
              : "Apps you open will appear here for quick access."}
          </p>
        </div>
      )}
    </section>
  );
}
