import { useId } from "react";

const petals = [
  "#ff8c00",
  "#ffce00",
  "#88ca22",
  "#00b681",
  "#298fff",
  "#8945df",
  "#f23890",
  "#ff464f",
];
const levels = [
  4, 15, 8, 30, 77, 39, 55, 28, 63, 9, 14, 20, 9, 25, 14, 8, 4, 2, 1,
];

function Artwork({ icon }: { icon: Glyph }) {
  const id = useId();
  if (icon === "notes")
    return (
      <>
        <path d="M0 0h100v26H0z" fill="#ffd62c" />
        <path
          d="M6 29H94"
          stroke="#b49947"
          strokeWidth="2"
          opacity=".5"
          strokeLinecap="round"
          strokeDasharray=".2 5"
        />
        <path
          d="M13 50h74M13 75h74"
          stroke="#c4c4c6"
          strokeWidth="2"
          strokeLinecap="round"
        />
      </>
    );
  if (icon === "flower")
    return (
      <g className="petals">
        {petals.map((color, i) => (
          <rect
            transform={"rotate(" + i * 45 + " 50 50)"}
            key={color}
            x="39"
            y="9"
            rx="11"
            width="22"
            height="37"
            fill={color}
            opacity=".91"
            style={{ mixBlendMode: "multiply" }}
          />
        ))}
      </g>
    );
  if (icon === "play")
    return (
      <path
        d="M38 29 Q38 23 44 26 L77 46 Q83 50 77 54 L44 74 Q38 77 38 71Z"
        fill="#fff"
      />
    );
  if (icon === "levels")
    return (
      <>
        <g strokeLinecap="round">
          {levels.map((height, i) => (
            <path
              className="level"
              key={i}
              style={{ animationDelay: -i * 0.093 + "s" }}
              d={`M${9 + i * 4.55} ${50 - height / 2}v${height}`}
              strokeWidth="1.6"
              stroke={i < 9 ? "#ff5b47" : "#fff"}
            />
          ))}
        </g>
        <path d="M48 11v78" stroke="#4eabff" strokeWidth="1.5" />
        <circle cx="48" cy="11" r="3" fill="#4eabff" />
        <circle cx="48" cy="89" r="3" fill="#4eabff" />
      </>
    );
  return (
    <>
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2=".06" y2="1">
          <stop stopColor="#f4f8f8" />
          <stop offset=".27" stopColor="#fff" />
          <stop offset=".61" stopColor="#f7fcfa" />
          <stop
            offset=".88"
            stopColor={icon === "podcast" ? "#dfbbff" : "#b6efbf"}
          />
          <stop offset="1" stopColor="#fff" />
        </linearGradient>
      </defs>
      {icon === "podcast" && (
        <g
          className="broadcast"
          fill="#fff"
          fillOpacity=".16"
          stroke="#f9e5ff"
          strokeOpacity=".58"
          strokeWidth="1"
        >
          <circle cx="50" cy="45" r="35" />
          <circle cx="50" cy="45" r="22" />
        </g>
      )}
      <g className="symbol" fill={"url(#" + id + ")"}>
        {icon === "podcast" ? (
          <>
            <circle cx="50" cy="45" r="9" />
            <path d="M41 65Q41 56 50 56T59 65L55 85Q54 90 50 90T45 85Z" />
          </>
        ) : icon === "chat" ? (
          <path d="M13 47C13 29 29 17 50 17S87 29 87 47C87 65 69 78 48 78L31 85Q26 88 28 82L31 73Q13 64 13 47Z" />
        ) : (
          <>
            <rect x="14" y="29" width="48" height="43" rx="10" />
            <path d="M65 45 79 33Q84 29 84 36L85 65Q85 72 79 67L65 56Z" />
          </>
        )}
      </g>
    </>
  );
}

export type Glyph =
  "notes" | "chat" | "flower" | "play" | "levels" | "camera" | "podcast";

export function AppIcon({ icon }: { icon: Glyph }) {
  return (
    <span className={"tile " + icon} aria-hidden="true">
      <svg viewBox="0 0 100 100" fill="none">
        <Artwork icon={icon} />
      </svg>
    </span>
  );
}

export function Activity() {
  return (
    <div className="activity" aria-hidden="true">
      {Array.from({ length: 12 }, (_, i) => (
        <i
          key={i}
          style={{
            rotate: i * 30 + "deg",
            animationDelay: (i - 12) / 12 + "s",
          }}
        />
      ))}
    </div>
  );
}
