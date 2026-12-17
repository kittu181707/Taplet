import { useId } from "react";
import type { Preview } from "./catalog-cache";

// A series of miniature travel prints in the launcher's inks. Each category
// shares a palette and each listing gets a stable scene, even after filtering.
const inks = [
  ["#ffc875", "#ee9e80", "#b46466", "#653e60", "#33304b"],
  ["#142c43", "#698e99", "#436679", "#243e56", "#19293d"],
  ["#ed9db4", "#ffceaf", "#cf6986", "#914364", "#552d52"],
  ["#494472", "#ef9c94", "#955f80", "#534068", "#292941"],
  ["#779aab", "#ffe7aa", "#658584", "#355969", "#18394a"],
  ["#b09dd5", "#f7baa0", "#937692", "#614f75", "#3c385e"],
];
function seed(value: string) {
  let n = 0;
  for (const c of value) n = (Math.imul(n, 31) + c.charCodeAt(0)) >>> 0;
  return n;
}

export function ToolPrint({
  tool,
  palette,
}: {
  tool: Preview;
  palette: number;
}) {
  const id = useId();
  const [top, horizon, far, near, ink] = inks[palette % inks.length];
  const key = seed(tool.provider + tool.name);
  const x = 33 + (key % 35);
  const y = 40 + ((key >>> 7) % 20);
  const radius = 15 + ((key >>> 12) % 13);
  const mirrored = (key & 1) !== 0;
  return (
    <i className="tool-print" aria-hidden>
      <svg viewBox="0 0 100 120" preserveAspectRatio="xMidYMid slice">
        <defs>
          <linearGradient id={id} x1="0" x2="0.2" y2="1">
            <stop stopColor={top} />
            <stop offset=".74" stopColor={horizon} />
          </linearGradient>
        </defs>
        <rect width="100" height="120" fill={"url(#" + id + ")"} />
        <g transform={mirrored ? "translate(100 0) scale(-1 1)" : undefined}>
          <g fill="#fff3c9">
            <path d="M18 26q0 6 5 6-5 0-5 6 0-6-5-6 5 0 5-6M77 15q0 4 4 4-4 0-4 4 0-4-4-4 4 0 4-4" />
            <circle cx="32" cy="17" r="1" />
            <circle cx="88" cy="36" r="1.2" />
            <circle cx={x} cy={y} r={radius + 6} opacity=".18" />
            <circle cx={x} cy={y} r={radius} />
          </g>
          {(key >>> 10) % 3 === 0 ? (
            <ellipse
              cx={x}
              cy={y}
              rx={radius * 1.65}
              ry={radius * 0.29}
              fill="none"
              stroke="#fff2c1"
              transform={"rotate(-27 " + x + " " + y + ")"}
            />
          ) : (
            <path
              d="M60 45q5-1 8 3 1-6 8-8-5 3-7 11-3-4-9-6m13 8q4 0 6 2 1-4 6-5l-6 7z"
              fill={ink}
            />
          )}
          {key & 2 ? (
            <path
              fill={far}
              d="M0 82 23 60 32 65 46 52 74 81 91 65 100 71V120H0Z"
            />
          ) : (
            <path fill={far} d="M0 72Q23 52 55 72T100 65V120H0Z" />
          )}
          <path fill={near} d="M0 90Q20 75 48 81T100 58V120H0Z" />
          <path fill={ink} d="M0 74Q24 77 46 95T100 88V120H0Z" />
          {key & 4 ? (
            <path d="M0 85Q29 82 52 102T100 108V120H0Z" fill={near} />
          ) : (
            <path
              d="M10 83l9-29 9 32-5-1 7 9H6l8-12zM27 91l7-22 7 25z"
              fill={ink}
            />
          )}
        </g>
      </svg>
    </i>
  );
}
