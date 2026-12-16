import { memo, useId } from "react";
import type { DockApp } from "./desktop";

// Shared lighting for the small objects, with a separate paint server per SVG.
// A dock can appear in multiple mounted sessions at the same time.
const finishes = {
  silver: ["#ffffff", "#e6e9f0", "#adb1bc", "#6c707d"],
  edge: ["#9a9ba4", "#ffffff", "#838692", "#32343b", "#737680"],
  shadow: ["#51525c", "#22242c", "#101116"],
  ink: ["#191922", "#53555f", "#2a2b34", "#08090e", "#272831"],
  heat: ["#ffdf91", "#ff9a38", "#ff611b", "#e23108"],
  copper: ["#a52603", "#ff7723", "#fd4507", "#922100", "#ee4607"],
  pearl: ["#fafbfc", "#e6e7ed", "#777b88", "#d5d7dd", "#60616d"],
};
type Paint = Record<keyof typeof finishes, string>;

function Books({ silver, edge, ink, heat, copper }: Paint) {
  return (
    <>
      <path
        d="M8 54 53 34 93 59V74L47 96 8 74Q2 68 8 54"
        fill={ink}
        stroke="#80838e"
        strokeWidth="2"
      />
      <path d="M9 53 53 33 93 55 47 78Z" fill={silver} />
      <path d="M12 58 46 77V91L12 72Q8 65 12 58" fill={edge} />
      <path d="M46 77 89 56Q86 65 89 71L46 91Z" fill={silver} />
      <path d="M49 83 86 65" stroke="#80808a" strokeWidth="1.3" />
      <g className="book-top">
        <path
          d="M9 31Q7 24 15 22L53 6 92 26V49L50 70 11 49Q5 46 9 31Z"
          fill={copper}
        />
        <path d="M48 48 91 27Q86 36 90 45L48 65Z" fill={silver} />
        <path d="M50 56 87 38" stroke="#999ba4" strokeWidth="1.6" />
        <path d="M65 45 77 39V60L71 58 65 66Z" fill="#fe5213" />
        <path
          d="M11 25 54 6 94 26 49 48Z"
          fill={heat}
          stroke="#ffbb8d"
          strokeWidth="1.6"
        />
        <path d="M19 22 57 43" stroke="#9b300f" strokeWidth="2" />
        <path d="M40 21 58 13 71 20 53 28Z" fill="#fff2d9" />
      </g>
    </>
  );
}

function Discussion({ silver, edge, heat, copper }: Paint) {
  return (
    <>
      <g className="reply">
        <path
          d="M78 34V45Q78 70 36 70L16 81 18 63C-4 50 0 21 25 15Z"
          fill={edge}
        />
        <path
          d="M78 35C78 55 56 65 34 62L14 73 18 57C-9 40 8 8 42 8Q76 9 78 35"
          fill={silver}
          stroke="#fff"
          strokeWidth="1.5"
        />
        <path
          d="M23 28H52M23 39H38"
          stroke="#646571"
          strokeLinecap="round"
          strokeWidth="5"
        />
      </g>
      <path d="M33 61V69Q34 91 71 87L88 94 85 82Q99 73 95 57Z" fill={copper} />
      <path
        d="M32 58C32 28 95 26 95 57Q95 68 84 75L88 88 71 81C52 84 32 76 32 58Z"
        fill={heat}
        stroke="#ff9c5a"
        strokeWidth="1.5"
      />
      {[48, 63, 78].map((x) => (
        <circle
          key={x}
          className="word"
          cx={x}
          cy="59"
          r="4.5"
          fill="#fff6e7"
        />
      ))}
    </>
  );
}

function Weather({ heat, silver, edge }: Paint) {
  const cloud =
    "M21 83C-1 80 0 50 20 48C25 20 65 18 70 49C100 44 103 83 78 83Z";
  return (
    <>
      <g className="sun">
        <circle
          cx="62"
          cy="36"
          r="22"
          fill={heat}
          stroke="#ffcf70"
          strokeWidth="2"
        />
        {Array.from({ length: 12 }, (_, i) => (
          <path
            key={i}
            transform={"rotate(" + i * 30 + " 62 36)"}
            d="M62 4V9"
            stroke="#ff8b30"
            strokeWidth="5"
            strokeLinecap="round"
          />
        ))}
      </g>
      <g className="cloud">
        <path d={cloud} transform="translate(1 6)" fill={edge} />
        <path d={cloud} fill={silver} stroke="#edeef3" strokeWidth="1.6" />
        <path
          d="M10 65Q11 51 27 51M26 48Q32 29 50 32M65 56Q78 47 87 59"
          stroke="white"
          opacity=".84"
          strokeWidth="4"
          fill="none"
          strokeLinecap="round"
        />
      </g>
    </>
  );
}

function Watchlist({ silver, edge, shadow, ink, heat, copper }: Paint) {
  return (
    <>
      <g className="frames">
        <rect
          x="22"
          y="9"
          width="60"
          height="41"
          rx="8"
          fill={edge}
          stroke="#9799a2"
          strokeWidth="2"
        />
        <rect
          x="13"
          y="18"
          width="75"
          height="48"
          rx="10"
          fill={silver}
          stroke="#eaeaf3"
          strokeWidth="2"
        />
      </g>
      <rect
        x="5"
        y="31"
        width="90"
        height="58"
        rx="12"
        fill={edge}
        stroke="#999ca7"
        strokeWidth="1.5"
      />
      <rect
        x="5"
        y="27"
        width="90"
        height="57"
        rx="12"
        fill={ink}
        stroke="#c2c5cd"
        strokeWidth="2.5"
      />
      <rect x="11" y="33" width="78" height="45" rx="8" fill={shadow} />
      <g className="playhead">
        <path
          d="M36 41Q36 35 43 38L70 54Q76 60 70 64L43 78Q36 82 36 75Z"
          fill={copper}
        />
        <path
          d="M36 40Q36 34 42 37L69 52Q75 55 69 59L42 73Q36 76 36 70Z"
          fill={heat}
          stroke="#ffb875"
          strokeWidth="1.6"
        />
      </g>
    </>
  );
}

function Compare({ edge, copper, heat, silver }: Paint) {
  return (
    <g>
      {[44, 76, 57].map((height, i) => {
        const top = 87 - height;
        return (
          <g key={height} transform={"translate(" + (7 + i * 30) + " 0)"}>
            <g className="column">
              <path
                d={`M0 ${top}H25V84C25 95 0 95 0 84Z`}
                fill={i === 1 ? copper : edge}
              />
              <ellipse
                cx="12.5"
                cy={top}
                rx="12.5"
                ry="6.5"
                fill={i === 1 ? heat : silver}
                stroke={i === 1 ? "#ffbe83" : "white"}
                strokeWidth="1.3"
              />
              <path
                d={`M2 ${top + 6}V84`}
                stroke="white"
                opacity=".4"
                strokeWidth="1.5"
              />
              {i === 1 && (
                <path
                  d="M7 32Q7 30 9 31L20 38Q22 40 20 41L9 48Q7 49 7 47Z"
                  fill="#fff8ef"
                />
              )}
            </g>
          </g>
        );
      })}
    </g>
  );
}

function Tutorial({ silver, ink, edge, heat, copper }: Paint) {
  return (
    <>
      <path
        d="M19 43V71Q50 94 80 70V43Z"
        fill={ink}
        stroke="#a9a9b2"
        strokeWidth="2"
      />
      <path d="M19 62Q51 84 80 61V71Q50 95 19 71Z" fill={edge} />
      <path
        d="M4 33 50 11 96 33V40L50 65 4 41Z"
        fill={ink}
        stroke="#606271"
        strokeWidth="1.5"
      />
      <path
        d="M4 33 50 10 96 33 50 57Z"
        fill={silver}
        stroke="#f3f3fc"
        strokeWidth="2"
      />
      <path d="M5 33H95L50 57Z" fill={edge} opacity=".6" />
      <path
        d="M50 34 84 49V60"
        fill="none"
        stroke={heat}
        strokeWidth="5"
        strokeLinecap="round"
      />
      <ellipse cx="50" cy="33" rx="7" ry="4.5" fill={heat} />
      <g className="tassel">
        <path d="M79 64Q83 59 89 64L94 84Q86 91 75 86Z" fill={copper} />
        <circle cx="84" cy="61" r="6" fill={heat} />
      </g>
    </>
  );
}

function Podcasts({ edge, pearl, ink, copper }: Paint) {
  return (
    <>
      <path
        d="M11 62V48C11 -1 89 -1 89 48V62"
        fill="none"
        stroke={edge}
        strokeWidth="12"
      />
      <path
        d="M7 53V46C7 -7 93 -7 93 46V53"
        fill="none"
        stroke="#ecedf0"
        strokeWidth="2.5"
      />
      {[false, true].map((flip) => (
        <g
          key={String(flip)}
          transform={flip ? "translate(100) scale(-1 1)" : undefined}
        >
          <rect x="4" y="52" rx="9" width="20" height="30" fill={pearl} />
          <rect
            x="10"
            y="46"
            rx="9"
            width="18"
            height="42"
            fill={copper}
            stroke="#ff9752"
            strokeWidth="2"
          />
          <rect
            x="17"
            y="44"
            rx="7"
            width="13"
            height="46"
            fill={ink}
            stroke="#868791"
            strokeWidth="1.6"
          />
        </g>
      ))}
      <g strokeWidth="5" strokeLinecap="round">
        {[11, 29, 42, 23, 10].map((h, i) => (
          <path
            className="sound"
            key={h}
            stroke={i === 2 ? "#ff7c32" : "#fff4e8"}
            d={`M${36 + i * 7} ${61 - h / 2}v${h}`}
          />
        ))}
      </g>
    </>
  );
}

const glyphs = {
  books: Books,
  discussion: Discussion,
  weather: Weather,
  watchlist: Watchlist,
  compare: Compare,
  tutorial: Tutorial,
  podcasts: Podcasts,
};
type Glyph = keyof typeof glyphs;

function ObjectArt({
  children,
}: {
  children: (paint: Paint) => React.ReactNode;
}) {
  const id = useId();
  const paints = Object.fromEntries(
    Object.keys(finishes).map((key) => [key, `url(#${id}-${key})`]),
  ) as Paint;
  return (
    <svg viewBox="0 0 100 100" fill="none" strokeLinejoin="round">
      <defs>
        {Object.entries(finishes).map(([key, colors]) => {
          const side = key === "edge" || key === "ink" || key === "copper";
          return (
            <linearGradient
              key={key}
              id={id + "-" + key}
              x1="0"
              y1="0"
              x2={side ? 1 : 0.23}
              y2={side ? 0.08 : 1}
            >
              {colors.map((color, i) => (
                <stop
                  key={i}
                  offset={i / (colors.length - 1)}
                  stopColor={color}
                />
              ))}
            </linearGradient>
          );
        })}
      </defs>
      {children(paints)}
    </svg>
  );
}

export const AppIcon = memo(function AppIcon({ icon }: { icon: Glyph }) {
  const Model = glyphs[icon];
  return (
    <span className={"tile " + icon} aria-hidden="true">
      <ObjectArt>{(paint) => <Model {...paint} />}</ObjectArt>
    </span>
  );
});

// A generated app gets a folder with its own OpenUI view symbol and initial.
const symbols = {
  Bars: "M25 66V55M35 66V45M45 66V50",
  Editor: "M25 63 42 46 47 51 30 68 24 69Z",
  Timeline: "M23 47H48V68H23ZM23 54H48M29 43V50M41 43V50",
  Compare: "M23 46H31V67H23ZM39 46H47V67H39Z",
  Results: "M24 48H46M24 57H46M24 66H39",
};
export function TaskIcon({ app }: { app: DockApp }) {
  const symbol =
    Object.entries(symbols).find(([kind]) =>
      app.view.includes(kind + "("),
    )?.[1] ?? "M22 45H48V67H22ZM22 53H48";
  return (
    <span className="tile task-tile" aria-hidden="true">
      <ObjectArt>
        {({ heat, ink, silver }) => (
          <>
            <path
              d="M8 78V22Q8 13 18 13H39L48 22H82Q90 22 90 30V78Z"
              fill={heat}
            />
            <rect x="14" y="27" width="69" height="47" rx="6" fill={silver} />
            <g className="folder">
              <rect
                x="6"
                y="34"
                width="88"
                height="51"
                rx="10"
                fill={ink}
                stroke="#dedfe7"
                strokeWidth="2"
              />
              <path
                d={symbol}
                fill="none"
                stroke="white"
                strokeWidth="4"
                strokeLinecap="round"
              />
            </g>
          </>
        )}
      </ObjectArt>
      <b>{Array.from(app.title.trim())[0]?.toUpperCase()}</b>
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
