"use client";

import { useState, useLayoutEffect, useRef } from "react";
import type { DockApp } from "./desktop";
import { product, tagline } from "./identity";
import { Flame } from "./scene";
import { AppIcon, TaskIcon } from "./art";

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

// Prompt starters only. Each choice uses the ordinary task input and planner.
const starters = [
  {
    name: "Explore books",
    icon: "books",
    preview: "Sort design books by year",
    goal: "Find books about the history of design and sort them by publication year.",
  },
  {
    name: "Find discussions",
    icon: "discussion",
    preview: "Find Reddit posts about standing desks",
    goal: "Make a shortlist of Reddit discussions about standing desks.",
  },
  {
    name: "Check the weather",
    icon: "weather",
    preview: "Check Lisbon’s five-day forecast",
    goal: "Compare the next 5 days of weather in Lisbon for outdoor photography.",
  },
  {
    name: "Build a watchlist",
    icon: "watchlist",
    preview: "Build a 20-minute Excel watchlist",
    goal: "Find Excel pivot table tutorials on YouTube that fit into 20 minutes.",
  },
  {
    name: "Compare videos",
    icon: "compare",
    preview: "Compare views and likes on baking videos",
    goal: "Compare views and likes on YouTube videos about baking sourdough.",
  },
  {
    name: "Find tutorials",
    icon: "tutorial",
    preview: "Find portrait lighting tutorials",
    goal: "Find beginner video tutorials on framing and lighting a portrait.",
  },
  {
    name: "Explore podcasts",
    icon: "podcasts",
    preview: "Find podcasts about design",
    goal: "Find podcast episodes about designing everyday objects.",
  },
] as const;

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
  goal,
  ready,
  preview,
  choose,
}: {
  apps: DockApp[];
  active: number;
  open: (id: number) => void;
  goal: string;
  ready: boolean;
  preview: (text: string) => void;
  choose: (text: string) => void;
}) {
  const [draft, saveDraft] = useState("");
  const bar = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const rail = bar.current;
    if (!rail) return;
    function size() {
      if (!rail) return;
      const last = rail.querySelector<HTMLElement>("button:last-child")!;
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
  const picked = starters.some((x) => x.goal === goal);
  return (
    <div
      role="group"
      ref={bar}
      aria-label={apps.length ? "Dock" : "Task ideas"}
      data-running={apps.length || undefined}
      style={{ "--count": apps.length + 8.2 } as React.CSSProperties}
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
      onPointerLeave={() => preview("")}
      onBlur={() => preview("")}
    >
      {starters.map((item) => (
        <button
          type="button"
          key={item.icon}
          disabled={!ready}
          aria-label={item.name}
          aria-pressed={goal === item.goal}
          onPointerEnter={(e) => {
            if (e.pointerType !== "touch") preview(item.preview);
          }}
          onFocus={(e) => {
            if (e.currentTarget.matches(":focus-visible"))
              preview(item.preview);
          }}
          onClick={(e) => {
            bounce(e.currentTarget);
            if (!picked) saveDraft(goal);
            preview("");
            choose(item.goal === goal ? draft : item.goal);
          }}
        >
          <AppIcon icon={item.icon} />
          <span className="dock-label" aria-hidden="true">
            {item.name}
          </span>
        </button>
      ))}
      {apps.length > 0 && <i aria-hidden="true" className="dock-divider" />}
      {apps.map((app) => (
        <button
          key={app.id}
          data-app={app.id}
          aria-pressed={active === app.id}
          aria-label={(active === app.id ? "Show " : "Restore ") + app.title}
          type="button"
          disabled={!ready}
          onClick={(e) => {
            bounce(e.currentTarget);
            open(app.id);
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
