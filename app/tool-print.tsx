import { memo, useId } from "react";
import {
  Aperture,
  ArrowUpRight,
  AudioLines,
  BookOpen,
  Box,
  Braces,
  Brush,
  Camera,
  ChartColumn,
  CirclePlay,
  CodeXml,
  Compass,
  Database,
  FileText,
  Film,
  Focus,
  Globe,
  Grid2X2,
  Headphones,
  Image as Photo,
  Languages,
  Layers,
  MapPin,
  Maximize2,
  MessageCircle,
  Mic,
  Music,
  Network,
  Package,
  PenTool,
  Scan,
  Search,
  ShoppingBag,
  SlidersHorizontal,
  Sparkles,
  Star,
  WandSparkles,
  Waypoints,
  type LucideIcon,
} from "lucide-react";
import type { Preview } from "./catalog-cache";

// Match visual subjects only. Catalog ranking, providers and actions stay live.
export function subject({ name, category }: Preview) {
  const text = (name + " " + category).toLowerCase();
  if (/ask|chat|conversation|assistant/.test(text)) return "conversation";
  if (/keychain|keyring/.test(text)) return "keyring";
  if (/plaque|engrav|carv/.test(text)) return "engraving";
  if (/unwrap|mesh|texture/.test(text)) return "mesh";
  if (/3d|three dimensional/.test(text)) return "model";
  if (/review|rating|feedback/.test(text)) return "review";
  if (/location|maps?|geocod|address|route/.test(text)) return "map";
  if (/provider|benchmark|list models|analytics|statistics/.test(text))
    return "chart";
  if (/video|animation|movie|footage|film/.test(text)) return "film";
  if (/photo|image|picture|illustrat|portrait|camera/.test(text))
    return "photo";
  if (/audio|voice|music|speech|sound|transcri|podcast/.test(text))
    return "sound";
  return "page";
}

const symbols: [RegExp, LucideIcon][] = [
  [/motion blur|recover focus|refocus/, Focus],
  [/artifact|repair|restore|fix/, WandSparkles],
  [/sharpen/, Aperture],
  [/upscale|enlarge|resize/, Maximize2],
  [/image to video|photo to video/, Photo],
  [/video|film/, CirclePlay],
  [/edit|paint|draw/, Brush],
  [/unwrap|texture|mesh/, Grid2X2],
  [/3d|object/, Box],
  [/filter|setting/, SlidersHorizontal],
  [/provider|network/, Network],
  [/location|address/, MapPin],
  [/speech|voice|podcast/, Mic],
  [/transcri|document|pdf|extract text/, FileText],
  [/translate|language/, Languages],
  [/code|program|developer/, CodeXml],
  [/json|api/, Braces],
  [/scan|ocr/, Scan],
  [/search|find|lookup/, Search],
  [/data|table|records/, Database],
  [/product|catalog/, Package],
  [/shopping|commerce|store/, ShoppingBag],
  [/web|url|site|geo/, Globe],
  [/write|copy|text/, PenTool],
  [/music|song/, Music],
  [/audio|sound/, Headphones],
  [/chart|report|metric/, ChartColumn],
  [/read|book|article/, BookOpen],
  [/image|photo/, Camera],
];
const inks = [
  ["#ffcf86", "#e98663", "#a94d4b", "#492743"],
  ["#8dbccc", "#426684", "#2a4562", "#12253e"],
  ["#f8b3bd", "#dc7598", "#a3496c", "#522544"],
  ["#beb2e5", "#8675b6", "#62457c", "#352853"],
  ["#9fd9c7", "#529997", "#246771", "#173b4b"],
  ["#f6b284", "#bf6c75", "#90506c", "#412940"],
];
const paper = "#fff5d9";

export const ToolPrint = memo(function ToolPrint({
  tool,
  index,
  variant,
}: {
  tool: Preview;
  index: number;
  variant: number;
}) {
  const id = useId();
  const kind = subject(tool);
  const seed = Array.from(tool.name + tool.provider).reduce(
    (n, c) => (Math.imul(n, 31) + c.charCodeAt(0)) >>> 0,
    0,
  );
  const [sky, mid, shadow, ink] = inks[(index + variant) % inks.length];
  const tilt = (index % 2 ? 1 : -1) * (4 + (seed % 9));
  const accent =
    symbols.find(([re]) => re.test(tool.name.toLowerCase()))?.[1] ??
    symbols.find(([re]) => re.test(tool.category.toLowerCase()))?.[1];
  const Mark = accent ?? Layers;
  const x = 18 + (seed % 65);
  const y = 26 + ((seed >>> 8) % 52);
  const glyph = (
    Icon: LucideIcon,
    size = 26,
    cx = 50,
    cy = 59,
    color = ink,
  ) => (
    <Icon
      x={cx - size / 2}
      y={cy - size / 2}
      width={size}
      height={size}
      stroke={color}
      strokeWidth={2.1}
    />
  );
  function scene() {
    switch (kind) {
      case "conversation": {
        return (
          <>
            <path
              fill={ink}
              d="M39 49h39q12 0 12 12v13q0 11-11 11v12L64 85H39q-11 0-11-11V61q0-12 11-12"
            />
            <path
              stroke={sky}
              strokeWidth="3.5"
              strokeLinecap="round"
              d="M49 73h27"
            />
            <path
              fill={paper}
              d="M24 26h36q16 0 16 16v12q0 13-15 13H39L21 79V66Q9 64 9 51V41q0-15 15-15"
            />
            {variant % 4 === 0
              ? [29, 42, 55].map((cx) => (
                  <circle key={cx} cx={cx} cy="47" r="4" fill={shadow} />
                ))
              : variant % 4 === 1
                ? glyph(Sparkles, 26, 42, 47, shadow)
                : variant % 4 === 2
                  ? glyph(Braces, 27, 42, 47, shadow)
                  : glyph(MessageCircle, 27, 42, 47, shadow)}
          </>
        );
      }
      case "keyring":
        return (
          <>
            <circle
              cx="51"
              cy="31"
              r="16"
              fill="none"
              stroke={ink}
              strokeWidth="7"
            />
            <circle
              cx="50"
              cy="29"
              r="16"
              fill="none"
              stroke={paper}
              strokeWidth="4"
            />
            <rect x="29" y="43" width="45" height="54" rx="11" fill={ink} />
            <rect x="26" y="40" width="45" height="54" rx="11" fill={paper} />
            <path
              d="M49 37v11"
              stroke={shadow}
              strokeWidth="5"
              strokeLinecap="round"
            />
            {glyph(Photo, 28, 49, 70, shadow)}
          </>
        );
      case "engraving":
        return (
          <>
            <rect x="20" y="27" width="63" height="70" rx="10" fill={ink} />
            <rect x="16" y="22" width="63" height="70" rx="10" fill={paper} />
            <rect x="22" y="28" width="51" height="58" rx="6" fill={mid} />
            <circle cx="47" cy="48" r="11" fill={paper} />
            <path d="M30 76q2-15 17-15t18 15" fill={paper} />
            {glyph(PenTool, 26, 76, 34, ink)}
          </>
        );
      case "mesh":
        return (
          <>
            <path d="M15 34 48 22l38 14-4 53-36 9-31-18Z" fill={ink} />
            <path
              d="m15 34 31 10 40-8M15 56l31 12 38-7M48 22l-2 22v54M31 28l-2 58M68 30l-4 63M15 34l31 34 40-32M15 80l31-12 36 21"
              fill="none"
              stroke={paper}
              strokeWidth="2"
            />
            {glyph(Grid2X2, 19, 75, 79, sky)}
          </>
        );
      case "model":
        return (
          <>
            <path d="M50 20 85 40 50 61 15 40Z" fill={paper} />
            <path d="M15 40 50 61V99L15 78Z" fill={shadow} />
            <path d="M85 40 50 61V99L85 78Z" fill={ink} />
            <path
              d="M15 40 50 61 85 40M50 61V99"
              fill="none"
              stroke={sky}
              strokeWidth="2"
            />
            {glyph(/edit/i.test(tool.name) ? Brush : Photo, 21, 67, 68, paper)}
          </>
        );
      case "film":
        return (
          <>
            <rect x="9" y="29" width="82" height="62" rx="7" fill={ink} />
            <rect x="16" y="40" width="68" height="40" rx="3" fill={shadow} />
            {[0, 1, 2, 3, 4, 5, 6].map((i) => (
              <path
                key={i}
                d={`M${15 + i * 10.6} 33h6v4h-6z m0 50h6v4h-6z`}
                fill={paper}
              />
            ))}
            <path d="M42 47 64 60 42 73Z" fill={paper} />
          </>
        );
      case "photo":
        return (
          <>
            <rect
              x="19"
              y="28"
              width="69"
              height="70"
              rx="6"
              fill={ink}
              transform="rotate(9 50 60)"
            />
            <rect x="13" y="21" width="70" height="72" rx="6" fill={paper} />
            <rect x="19" y="27" width="58" height="50" rx="3" fill={mid} />
            <circle cx={30 + (seed % 31)} cy="42" r="9" fill={paper} />
            <path d="M19 66 36 50 56 67 77 45V77H19Z" fill={shadow} />
            <path d="M19 76 48 60 77 73V77H19Z" fill={ink} />
          </>
        );
      case "map":
        return (
          <>
            <path
              d="M10 33 37 24 64 35 90 25V85L64 96 37 85 10 95Z"
              fill={paper}
            />
            <path d="M37 24 64 35V96L37 85Z" fill={sky} />
            <path
              d="M15 75 32 52 58 77 86 48"
              stroke={shadow}
              strokeWidth="3"
              strokeDasharray="5 5"
              fill="none"
            />
            {glyph(MapPin, 34, 55, 47)}
          </>
        );
      case "chart":
        return (
          <>
            <rect x="12" y="27" width="76" height="65" rx="9" fill={ink} />
            {/provider/i.test(tool.name)
              ? glyph(Waypoints, 44, 50, 59, paper)
              : [24, 38, 52, 66].map((cx, i) => (
                  <rect
                    key={cx}
                    x={cx}
                    y={67 - i * 9}
                    width="9"
                    height={12 + i * 9}
                    rx="3"
                    fill={i % 2 ? paper : sky}
                  />
                ))}
          </>
        );
      case "review":
        return (
          <>
            <path
              d="M13 36Q13 26 24 26H76Q87 26 87 36V72Q87 82 76 82H42L24 96V82Q13 82 13 72Z"
              fill={paper}
            />
            {[29, 50, 71].map((cx) => (
              <Star
                key={cx}
                x={cx - 9}
                y="35"
                width="18"
                height="18"
                stroke={shadow}
                fill={mid}
              />
            ))}
            <path
              d="M26 63H71M26 71H54"
              stroke={ink}
              strokeWidth="3"
              strokeLinecap="round"
            />
          </>
        );
      case "sound":
        return (
          <>
            <circle cx="50" cy="60" r="39" fill={ink} />
            {Array.from({ length: 11 }, (_, i) => {
              const size = 6 + ((seed >>> (i * 2)) % 17);
              return (
                <path
                  key={i}
                  d={`M${20 + i * 6} ${60 - size}v${size * 2}`}
                  stroke={i % 2 ? paper : sky}
                  strokeWidth="3.5"
                  strokeLinecap="round"
                />
              );
            })}
          </>
        );
      default:
        return (
          <>
            <rect x="24" y="26" width="59" height="74" rx="7" fill={ink} />
            <rect x="17" y="20" width="59" height="74" rx="7" fill={paper} />
            {accent ? (
              glyph(Mark, 35, 46, 52, shadow)
            ) : (
              <text
                x="46"
                y="61"
                fontSize="23"
                fontWeight="700"
                textAnchor="middle"
                fill={shadow}
              >
                {tool.name
                  .split(/\s+/)
                  .slice(0, 2)
                  .map((w) => w[0])
                  .join("")
                  .toUpperCase()}
              </text>
            )}
            <path
              d="M32 78h28"
              stroke={ink}
              strokeWidth="4"
              strokeLinecap="round"
            />
          </>
        );
    }
  }
  const badges: Partial<Record<typeof kind, LucideIcon>> = {
    film: accent ?? Film,
    photo: accent ?? Camera,
    review: /product/i.test(tool.name) ? Package : ShoppingBag,
    sound: accent ?? Music,
    map: accent ?? Compass,
    chart: /provider/i.test(tool.name) ? Network : Layers,
    page: accent ? ArrowUpRight : MessageCircle,
  };
  const Badge = badges[kind];
  return (
    <i className="tool-print" aria-hidden>
      <svg viewBox="0 0 100 120" preserveAspectRatio="xMidYMid meet">
        <defs>
          <linearGradient id={id} x2=".4" y2="1">
            <stop stopColor={sky} />
            <stop offset="1" stopColor={mid} />
          </linearGradient>
        </defs>
        <rect
          x="-100"
          y="-140"
          width="300"
          height="400"
          fill={"url(#" + id + ")"}
        />
        <circle cx={x} cy={y} r={30 + (seed % 14)} fill={paper} opacity=".15" />
        <path
          d="M-20 99Q24 67 50 91T120 79V200H-20Z"
          fill={shadow}
          opacity=".35"
        />
        <ellipse cx="49" cy="100" rx="31" ry="5" fill={ink} opacity=".18" />
        <g className="print-subject">
          <g transform={`rotate(${tilt} 50 60)`}>{scene()}</g>
        </g>
        {Badge && (
          <g className="print-badge">
            <circle cx="75" cy="84" r="16" fill={ink} />
            <circle
              cx="74"
              cy="82"
              r="16"
              fill={paper}
              stroke={ink}
              strokeWidth="1.8"
            />
            {glyph(Badge, 19, 74, 82, ink)}
          </g>
        )}
      </svg>
    </i>
  );
});
