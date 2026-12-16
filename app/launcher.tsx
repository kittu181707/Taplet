"use client";

import { useState, useLayoutEffect, useRef } from "react";
import type { RecentDockApp } from "./desktop";
import { product, tagline } from "./identity";
import { Flame } from "./scene";
import { TaskIcon } from "./art";

export function Brand({
  disabled,
  home,
}: {
  disabled: boolean;
  home: () => void;
}) {
  const [flare, ignite] = useState(0);
  return (
    <button
      className="brand"
      type="button"
      disabled={disabled}
      aria-label={product + " home"}
      onClick={() => {
        ignite((n) => n + 1);
        home();
      }}
    >
      <span className="flame" aria-hidden="true">
        <Flame />
        {flare > 0 && (
          <i
            key={flare}
            className="embers"
            onAnimationEnd={(e) => {
              if (e.target === e.currentTarget) ignite(0);
            }}
          >
            {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
              <i key={i} style={{ rotate: i * 45 + "deg" }} />
            ))}
          </i>
        )}
      </span>
      <strong>
        {product}
        <small>{tagline}</small>
      </strong>
    </button>
  );
}

function bounce(button: HTMLButtonElement) {
  const tile = button.querySelector(".tile");
  if (tile && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
    tile
      .getAnimations()
      .find((a) => a.id === "launch")
      ?.cancel();
    button.toggleAttribute("data-bouncing", true);
    const motion = tile.animate(
      ["0%", "-40%", "0%", "-15%", "0%", "-5%", "0%"].map((y, i) => ({
        translate: "0 " + y,
        rotate: [0, -10, 4, -3, 1, 0, 0][i] + "deg",
        scale: [0.9, 1.08, 0.93, 1.04, 0.99, 1, 1][i].toString(),
        offset: [0, 0.28, 0.53, 0.69, 0.84, 0.92, 1][i],
        easing: i % 2 ? "ease-in" : "ease-out",
      })),
      { duration: 730, id: "launch" },
    );
    motion.onfinish = () => button.removeAttribute("data-bouncing");
  }
}

export function Dock({
  apps,
  active,
  open,
  ready,
}: {
  apps: RecentDockApp[];
  active: number;
  open: (app: RecentDockApp) => void;
  ready: boolean;
}) {
  const bar = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const rail = bar.current;
    if (!rail) return;
    function size() {
      if (!rail) return;
      const last = rail.querySelector<HTMLElement>("button:last-child");
      if (!last) return;
      const overflow = last.offsetLeft + last.offsetWidth > rail.clientWidth;
      rail.toggleAttribute("data-overflow", overflow);
      if (!overflow) return;
      const activeButton = rail.querySelector<HTMLElement>(
        '[data-app="' + active + '"]',
      );
      rail.scrollLeft = activeButton
        ? activeButton.offsetLeft - rail.clientWidth / 2
        : rail.scrollWidth;
    }
    size();
    const observer = new ResizeObserver(size);
    observer.observe(rail);
    return () => observer.disconnect();
  }, [active, apps.length]);
  if (!apps.length) return null;
  return (
    <div
      role="group"
      ref={bar}
      aria-label="Recent apps"
      data-running={apps.length}
      style={{ "--count": apps.length } as React.CSSProperties}
      className="dock"
      onPointerMove={(e) => {
        if (e.pointerType === "touch" || !(e.target instanceof Element)) return;
        const button = e.target.closest("button");
        if (!button) return;
        button.toggleAttribute("data-tilt", true);
        const rect = button.getBoundingClientRect();
        const x = (e.clientX - rect.left) / rect.width - 0.5;
        const y = (e.clientY - rect.top) / rect.height - 0.5;
        button.style.setProperty("--turn", x * 34 + "deg");
        button.style.setProperty("--pitch", -y * 32 + "deg");
      }}
    >
      {apps.map((app) => (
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
          onClick={(e) => {
            bounce(e.currentTarget);
            open(app);
          }}
        >
          <TaskIcon app={app} />
          <span aria-hidden="true" className="dock-label">
            {app.title}
          </span>
        </button>
      ))}
    </div>
  );
}
