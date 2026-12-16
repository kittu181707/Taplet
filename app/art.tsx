import { memo, useId } from "react";
import {
  createLibrary,
  defineComponent,
  Renderer,
} from "@openuidev/react-lang";
import {
  iconProgram,
  iconSchema,
  resolveIcon,
  type IconDesign,
} from "@/lib/dock-icon";
import type { DockApp } from "./desktop";

// Derive the edge, face and reflected-light colors from the two OpenUI inks.
function tint(hex: string, amount: number) {
  const n = parseInt(hex.slice(1), 16);
  return (
    "rgb(" +
    [16, 8, 0]
      .map((shift) => {
        const c = (n >> shift) & 255;
        return Math.round(c + (amount > 0 ? 255 - c : c) * amount);
      })
      .join(" ") +
    ")"
  );
}

const surfaces = {
  paper: [0.18, 0, -0.06, -0.22],
  glass: [0.85, 0.25, 0, -0.23, 0.44],
  neon: [0.52, 0, -0.05, -0.45],
  candy: [0.79, 0.08, 0, -0.17, -0.36],
  satin: [0.48, 0.04, -0.21, -0.35],
  chrome: [0.86, 0.28, -0.49, 0.1, -0.58],
  ceramic: [0.95, 0.58, 0.12, -0.08],
};
function finishes({ subject, base, accent, finish }: IconDesign) {
  const face = (color: string) => surfaces[finish].map((v) => tint(color, v));
  const bevel = (color: string) =>
    [-0.42, 0.38, 0, -0.33, -0.57].map((v) => tint(color, v));
  const paper = subject === "books" ? "#f8e8bf" : accent;
  return {
    silver: face(paper),
    edge: bevel(accent),
    shadow: [tint(accent, -0.25), tint(accent, -0.83)],
    ink: face(accent),
    heat: face(base),
    copper: bevel(base),
    pearl: bevel("#ebf2ff"),
    highlight: [tint(base, 0.8), tint(base, 0.32)],
    third: [tint(base, 0.86), tint(base, 0.4), tint(accent, -0.3)],
  };
}
type Paint = Record<keyof ReturnType<typeof finishes>, string>;

function Books({ silver, edge, ink, heat, copper, highlight }: Paint) {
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
        <path d="M65 45 77 39V60L71 58 65 66Z" fill={ink} />
        <path
          d="M11 25 54 6 94 26 49 48Z"
          fill={heat}
          stroke={highlight}
          strokeWidth="1.6"
        />
        <path d="M19 22 57 43" stroke="#3e16066b" strokeWidth="2" />
        <path d="M40 21 58 13 71 20 53 28Z" fill="#ffefd0" />
      </g>
    </>
  );
}

function Discussion({ silver, edge, heat, copper, highlight }: Paint) {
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
          stroke="#155541"
          strokeLinecap="round"
          strokeWidth="5"
        />
      </g>
      <path d="M33 61V69Q34 91 71 87L88 94 85 82Q99 73 95 57Z" fill={copper} />
      <path
        d="M32 58C32 28 95 26 95 57Q95 68 84 75L88 88 71 81C52 84 32 76 32 58Z"
        fill={heat}
        stroke={highlight}
        strokeWidth="1.5"
      />
      {[48, 63, 78].map((x) => (
        <circle key={x} className="word" cx={x} cy="59" r="4.5" fill="#fff" />
      ))}
    </>
  );
}

function Weather({ heat, silver, edge, highlight }: Paint) {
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
          stroke={highlight}
          strokeWidth="2"
        />
        {Array.from({ length: 12 }, (_, i) => (
          <path
            key={i}
            transform={"rotate(" + i * 30 + " 62 36)"}
            d="M62 4V9"
            stroke="#ffad23"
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

function Watchlist({ edge, shadow, ink, heat, copper, highlight }: Paint) {
  return (
    <>
      <g className="frames">
        <g transform="rotate(-8 7 27)">
          <rect
            x="6"
            y="12"
            width="89"
            height="17"
            rx="4"
            fill={shadow}
            stroke="#ccc8dc"
            strokeWidth="2"
          />
          {[13, 34, 55, 76].map((x) => (
            <path key={x} d={`M${x} 13h11l7 15h-11Z`} fill="#fff5f1" />
          ))}
        </g>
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
      {[15, 85].map((x) => (
        <path
          key={x}
          d={`M${x} 38v36`}
          strokeWidth="5"
          stroke="#ffede8"
          strokeDasharray="5 5"
        />
      ))}
      <g className="playhead">
        <path
          d="M36 41Q36 35 43 38L70 54Q76 60 70 64L43 78Q36 82 36 75Z"
          fill={copper}
        />
        <path
          d="M36 40Q36 34 42 37L69 52Q75 55 69 59L42 73Q36 76 36 70Z"
          fill={heat}
          stroke={highlight}
          strokeWidth="1.6"
        />
      </g>
    </>
  );
}

function Compare({ edge, heat, silver, third, highlight }: Paint) {
  return (
    <g>
      {[44, 76, 57].map((height, i) => {
        const top = 87 - height;
        return (
          <g key={height} transform={"translate(" + (7 + i * 30) + " 0)"}>
            <g className="column">
              <path
                d={`M0 ${top}H25V84C25 95 0 95 0 84Z`}
                fill={[edge, heat, third][i]}
              />
              <ellipse
                cx="12.5"
                cy={top}
                rx="12.5"
                ry="6.5"
                fill={i === 1 ? highlight : silver}
                stroke="white"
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
        stroke="#c2d2ff"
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
        stroke="#cdc3ff"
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
            stroke="#ffe0f9"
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
            stroke={i === 2 ? "#ff86d9" : "#eee5ff"}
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

// The frame and the subject are independent. New tasks can use a pictograph
// even when there is no dedicated articulated model for their topic.
const frames = {
  free: "",
  disc: "M50 6a44 44 0 1 0 .01 0",
  ticket:
    "M6 23Q6 14 15 14H85Q94 14 94 23V38A12 12 0 0 0 94 62V75Q94 84 85 84H15Q6 84 6 75V62A12 12 0 0 0 6 38Z",
  gem: "M50 3 92 26V73L50 95 8 73V26Z",
  stack: "M8 22Q8 11 20 11H80Q92 11 92 22V76Q92 87 80 87H20Q8 87 8 76Z",
  seal: "M50 3 63 12 79 10 85 26 97 36 92 51 96 67 82 76 76 91 60 89 48 97 35 88 20 89 14 73 3 63 8 49 4 32 18 23 24 9 39 12Z",
};

function Illustration({ design }: { design: IconDesign }) {
  const id = useId();
  const colors = finishes(design);
  const paints = Object.fromEntries(
    Object.keys(colors).map((key) => [key, `url(#${id}-${key})`]),
  ) as Paint;
  const { subject, shape, base, accent } = design;
  const Model = Object.hasOwn(glyphs, subject)
    ? glyphs[subject as keyof typeof glyphs]
    : null;
  const outline = frames[shape];
  return (
    <svg viewBox="0 0 100 100" fill="none" strokeLinejoin="round">
      <defs>
        {Object.entries(colors).map(([key, stops]) => {
          const side = key === "edge" || key === "copper" || key === "pearl";
          return (
            <linearGradient
              key={key}
              id={id + "-" + key}
              x1="0"
              y1="0"
              x2={side ? 1 : 0.25}
              y2={side ? 0.08 : 1}
            >
              {stops.map((color, i) => (
                <stop
                  key={i}
                  offset={i / (stops.length - 1)}
                  stopColor={color}
                />
              ))}
            </linearGradient>
          );
        })}
      </defs>
      {outline && (
        <g transform={shape === "ticket" ? "rotate(-9 50 50)" : undefined}>
          {shape === "stack" && (
            <path
              d={outline}
              fill={paints.silver}
              transform="rotate(-12 50 50)"
            />
          )}
          <path d={outline} fill={paints.edge} transform="translate(0 5)" />
          <path
            d={outline}
            fill={paints.heat}
            stroke={tint(base, 0.68)}
            strokeWidth="2"
          />
          <path
            d={outline}
            transform="translate(4 4) scale(.92)"
            stroke={accent}
            strokeWidth="3"
            strokeDasharray={shape === "ticket" ? "5 4" : undefined}
          />
        </g>
      )}
      <g transform={outline ? "translate(16 16) scale(.68)" : undefined}>
        {Model ? (
          <Model {...paints} />
        ) : (
          <text
            className={/^[A-Z0-9]$/.test(subject) ? "initial" : "pictograph"}
            x="50"
            y="77"
            fontSize="80"
            textAnchor="middle"
            fill={accent}
          >
            {subject}
          </text>
        )}
      </g>
    </svg>
  );
}

const DockIcon = defineComponent({
  name: "DockIcon",
  description:
    "Draw a task object with its own silhouette, surface, colors and motion.",
  props: iconSchema,
  component: ({ props }) => <Illustration design={props} />,
});
const iconLibrary = createLibrary({ components: [DockIcon], root: "DockIcon" });

export const AppIcon = memo(function AppIcon({ design }: { design: unknown }) {
  const icon = iconSchema.parse(design);
  return (
    <span
      className="tile"
      data-finish={icon.finish}
      data-motion={icon.motion}
      style={{ "--glint": icon.base } as React.CSSProperties}
      aria-hidden="true"
    >
      <span className="miniature">
        <Renderer
          library={iconLibrary}
          response={iconProgram(icon)}
          isStreaming={false}
        />
      </span>
    </span>
  );
});

// Legacy and offline sessions keep a stable, title-derived monogram.
export function TaskIcon({ app }: { app: Pick<DockApp, "title" | "icon"> }) {
  return <AppIcon design={resolveIcon(app.title, app.icon)} />;
}

export const AppMark = memo(function AppMark({
  design,
}: {
  design: IconDesign;
}) {
  return (
    <span aria-hidden="true" className="app-mark">
      <AppIcon design={design} />
    </span>
  );
});

export function Activity({ design }: { design?: IconDesign }) {
  return (
    <div className="activity" aria-hidden="true">
      <i />
      <i />
      <i />
      {design ? <AppMark design={design} /> : <span className="brand-mark" />}
    </div>
  );
}
