"use client";

import { useState } from "react";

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
              <stop offset=".56" stopColor="#ff286d" />
              <stop offset=".86" stopColor="#b52af4" />
              <stop offset="1" stopColor="#5e44ff" />
            </linearGradient>
            <linearGradient id="core" x1=".5" y1="0" x2=".6" y2="1">
              <stop stopColor="#ffffcf" />
              <stop offset=".52" stopColor="#fff8ec" />
              <stop offset="1" stopColor="#ffd5fd" stopOpacity=".47" />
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
    name: "Build a watchlist",
    icon: "video",
    goal: "Find Excel pivot table tutorials on YouTube that fit into 20 minutes.",
  },
  {
    name: "Check the weather",
    icon: "sky",
    goal: "Compare the next 5 days of weather in Lisbon for an outdoor picnic.",
  },
  {
    name: "Find discussions",
    icon: "chat",
    goal: "Make a shortlist of Reddit discussions about standing desks.",
  },
  {
    name: "Compare videos",
    icon: "stats",
    goal: "Compare views and likes on YouTube videos about baking sourdough.",
  },
  {
    name: "Explore books",
    icon: "books",
    goal: "Find books about the history of design and sort them by publication year.",
  },
] as const;

function Tile({ icon }: { icon: (typeof starters)[number]["icon"] }) {
  return (
    <span className={"tile " + icon} aria-hidden="true">
      {icon === "video" && (
        <svg viewBox="0 0 64 64">
          <path
            d="M23 18Q23 13 28 16L49 29Q54 32 49 35L28 48Q23 51 23 46Z"
            fill="white"
          />
        </svg>
      )}
      {icon === "sky" && (
        <>
          <i />
          <svg viewBox="0 0 64 64">
            <path
              d="M20 49a9 9 0 1 1 1-18 14 14 0 0 1 27 1 8.5 8.5 0 1 1 0 17Z"
              fill="white"
            />
          </svg>
        </>
      )}
      {icon === "chat" && (
        <svg viewBox="0 0 64 64">
          <path
            fill="#fff"
            d="M11 29c0-21 42-21 42 0 0 11-10 18-22 18l-13 6 2-9q-9-5-9-15"
          />
          {[23, 32, 41].map((x) => (
            <circle cx={x} cy="30" r="2.65" key={x} />
          ))}
        </svg>
      )}
      {(icon === "stats" || icon === "books") && (
        <>
          <i />
          <i />
          <i />
        </>
      )}
    </span>
  );
}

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
            if (e.pointerType !== "touch") preview(item.goal);
          }}
          onFocus={(e) => {
            if (e.currentTarget.matches(":focus-visible")) preview(item.goal);
          }}
          onClick={() => {
            if (!picked) saveDraft(goal);
            preview("");
            choose(item.goal === goal ? draft : item.goal);
          }}
        >
          <Tile icon={item.icon} />
          <span className="caption" aria-hidden="true">
            {item.name}
          </span>
        </button>
      ))}
    </div>
  );
}
