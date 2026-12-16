"use client";

import { useState } from "react";
import { Flame } from "./scene";
import { AppIcon } from "./art";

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
      aria-label="Burn the Subscription home"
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
      Burn the Subscription
    </button>
  );
}

// Prompt starters only. Each choice uses the ordinary task input and planner.
const starters = [
  {
    name: "Explore books",
    icon: "notes",
    preview: "Sort design books by year",
    goal: "Find books about the history of design and sort them by publication year.",
  },
  {
    name: "Find discussions",
    icon: "chat",
    preview: "Find Reddit posts about standing desks",
    goal: "Make a shortlist of Reddit discussions about standing desks.",
  },
  {
    name: "Check the weather",
    icon: "flower",
    preview: "Check Lisbon’s five-day forecast",
    goal: "Compare the next 5 days of weather in Lisbon for outdoor photography.",
  },
  {
    name: "Build a watchlist",
    icon: "play",
    preview: "Build a 20-minute Excel watchlist",
    goal: "Find Excel pivot table tutorials on YouTube that fit into 20 minutes.",
  },
  {
    name: "Compare videos",
    icon: "levels",
    preview: "Compare views and likes on baking videos",
    goal: "Compare views and likes on YouTube videos about baking sourdough.",
  },
  {
    name: "Find tutorials",
    icon: "camera",
    preview: "Find portrait lighting tutorials",
    goal: "Find beginner video tutorials on framing and lighting a portrait.",
  },
  {
    name: "Explore podcasts",
    icon: "podcast",
    preview: "Find podcasts about design",
    goal: "Find podcast episodes about designing everyday objects.",
  },
] as const;

export function Dock({
  goal,
  ready,
  preview,
  choose,
}: {
  goal: string;
  ready: boolean;
  preview: (text: string) => void;
  choose: (text: string) => void;
}) {
  const [draft, saveDraft] = useState("");
  const picked = starters.some((x) => x.goal === goal);
  return (
    <div
      role="group"
      aria-label="Task ideas"
      className="dock"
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
            const tile = e.currentTarget.querySelector(".tile");
            if (
              tile &&
              !matchMedia("(prefers-reduced-motion: reduce)").matches
            ) {
              tile
                .getAnimations()
                .find((a) => a.id === "launch")
                ?.cancel();
              tile.animate(
                ["0%", "-52%", "0%", "-19%", "0%", "-5%", "0%"].map((y, i) => ({
                  translate: "0 " + y,
                  offset: [0, 0.28, 0.53, 0.69, 0.84, 0.92, 1][i],
                  easing: i % 2 ? "ease-in" : "ease-out",
                })),
                { duration: 730, id: "launch" },
              );
            }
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
    </div>
  );
}
