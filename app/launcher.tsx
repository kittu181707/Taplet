"use client";

import { useState } from "react";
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
        <svg viewBox="0 0 48 52" fill="none">
          <defs>
            <linearGradient id="fire" x1=".6" x2=".34" y1="0" y2="1">
              <stop stopColor="#ffba25" />
              <stop offset=".28" stopColor="#ff6833" />
              <stop offset=".56" stopColor="#ff4b1d" />
              <stop offset=".86" stopColor="#f53711" />
              <stop offset="1" stopColor="#db2d11" />
            </linearGradient>
            <linearGradient id="core" x1=".5" y1="0" x2=".6" y2="1">
              <stop stopColor="#ffffcf" />
              <stop offset=".52" stopColor="#fff8ec" />
              <stop offset="1" stopColor="#ffc231" stopOpacity=".47" />
            </linearGradient>
          </defs>
          <path
            className="fire"
            d="M19 2C29 5 37 13 36 23Q40 20 40 15C51 30 43 50 24 50C6 50 -2 33 8 17Q9 24 13 25C10 15 23 14 19 2Z"
            fill="url(#fire)"
          />
          <path
            className="core"
            d="M24 48C10 44 15 34 21 29Q26 24 24 18C39 30 35 43 24 48Z"
            fill="url(#core)"
          />
        </svg>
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
          onClick={() => {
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
