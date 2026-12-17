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
      <span className="flame" aria-hidden="true" /> <strong>{product}</strong>
    </button>
  );
}

export function Catalog({
  browse,
  disabled,
}: {
  browse: () => void;
  disabled: boolean;
}) {
  return (
    <button
      type="button"
      className="catalog"
      onClick={browse}
      disabled={disabled}
      aria-label="Browse tools"
    >
      <svg
        className="catalog-art"
        viewBox="0 0 160 116"
        fill="none"
        aria-hidden="true"
      >
        <g stroke="#9bb6fc" strokeLinejoin="round">
          <path
            d="M8 72 80 108 152 72M8 60 80 96 152 60M80 4V110"
            strokeDasharray="3 4"
          />
          <path d="M24 66 80 38 136 66 80 94Z" fill="#d3e1ff" />
          <path d="M24 55 80 27 136 55 80 83Z" fill="#fff" />
          <path d="M24 44 80 16 136 44 80 72Z" fill="#eff5ff" />
        </g>
        <g transform="matrix(1 .5 -1 .5 80 22)" fill="#3062ea">
          <rect width="20" height="20" rx="4" />
          <rect y="24" width="20" height="20" rx="4" />
          <rect x="24" y="24" width="20" height="20" rx="4" />
          <rect x="22" y="-10" width="20" height="20" rx="4" fill="#729bff" />
        </g>
      </svg>
      <span className="catalog-copy">
        <b>Tool catalog</b>
        <span>Search by tool or provider.</span>
      </span>
      <span className="browse-link">
        Browse tools <ChevronRight size={16} />
      </span>
    </button>
  );
}

export function Dock({
  dashboard,
  apps,
  active,
  open,
  ready,
}: {
  dashboard: boolean;
  apps: RecentDockApp[];
  active: number;
  open: (app: RecentDockApp) => void;
  ready: boolean;
}) {
  const [filter, setFilter] = useState("All");
  const shown = apps.filter(
    (app) =>
      !dashboard ||
      filter === "All" ||
      (filter === "Open" ? app.id !== undefined : !!app.saved),
  );
  if (!dashboard && !apps.length) return null;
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
              {dashboard && (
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
