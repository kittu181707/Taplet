import { useId } from "react";

// The lens and the enlarged print inside it move in opposite directions.
// Keeping the drawing in one SVG lets both versions share the same artwork.
export function ToolSearchArt() {
  const id = useId();
  const paint = (name: string) => "url(#" + id + name + ")";
  return (
    <svg
      className="tool-search-art"
      viewBox="0 0 480 230"
      aria-hidden="true"
      fill="none"
    >
      <defs>
        <linearGradient id={id + "dawn"} x2="0.25" y2="1">
          <stop stopColor="#ffd581" />
          <stop offset="1" stopColor="#df856c" />
        </linearGradient>
        <linearGradient id={id + "rose"} x2=".8" y2="1">
          <stop stopColor="#fac2b8" />
          <stop offset="1" stopColor="#be6589" />
        </linearGradient>
        <linearGradient id={id + "night"} x2=".4" y2="1">
          <stop stopColor="#4f7180" />
          <stop offset="1" stopColor="#18283e" />
        </linearGradient>
        <linearGradient id={id + "glass"} x2=".65" y2="1">
          <stop stopColor="white" stopOpacity=".48" />
          <stop offset=".55" stopColor="#d9f8ff" stopOpacity=".08" />
          <stop offset="1" stopColor="#9cd8ff" stopOpacity=".3" />
        </linearGradient>
        <clipPath id={id + "lens"}>
          <circle r="42" />
        </clipPath>
        <path
          id={id + "star"}
          d="M0-12Q1-1 10 0Q1 1 0 12Q-1 1-10 0Q-1-1 0-12"
        />
        <g id={id + "prints"}>
          <g transform="translate(-105 9) rotate(-13)">
            <rect
              x="-54"
              y="-68"
              width="108"
              height="140"
              rx="15"
              fill="#703753"
              opacity=".15"
            />
            <rect
              x="-54"
              y="-72"
              width="108"
              height="140"
              rx="15"
              fill={paint("dawn")}
            />
            <circle cx="21" cy="-30" r="19" fill="#fff3c3" />
            <path d="M-54 7Q-31-20 3 4T54 0V51H-54Z" fill="#ae6464" />
            <path d="M-54 26Q-26 35 0 15T54 3V52H-54Z" fill="#674655" />
            <path
              d="M-54 25Q-15 17 11 36T54 38V53Q54 68 39 68H-39Q-54 68-54 53Z"
              fill="#303249"
            />
            <use href={"#" + id + "star"} x="-26" y="-36" fill="#fff7d6" />
            <circle cx="-14" cy="-52" r="2" fill="#fff7d6" />
          </g>
          <g transform="translate(105 9) rotate(13)">
            <rect
              x="-54"
              y="-68"
              width="108"
              height="140"
              rx="15"
              fill="#703753"
              opacity=".15"
            />
            <rect
              x="-54"
              y="-72"
              width="108"
              height="140"
              rx="15"
              fill={paint("rose")}
            />
            <rect
              x="-31"
              y="-39"
              width="65"
              height="87"
              rx="7"
              fill="#893754"
              opacity=".48"
            />
            <path
              d="M-34-36Q-34-44-26-44H10L31-23V35Q31 43 23 43H-26Q-34 43-34 35Z"
              fill="#fff4dc"
            />
            <path d="M10-44V-30Q10-23 17-23H31Z" fill="#e89786" />
            <path
              d="M-20-19H-7M-20-5H16M-20 8H16M-20 21H2"
              stroke="#bb5b69"
              strokeWidth="5"
              strokeLinecap="round"
            />
          </g>
          <rect
            x="-64"
            y="-78"
            width="128"
            height="163"
            rx="19"
            fill="#482937"
            opacity=".12"
          />
          <rect
            x="-64"
            y="-83"
            width="128"
            height="162"
            rx="19"
            fill={paint("night")}
          />
          <circle r="46" fill="#ffe7a1" opacity=".07" />
          <g stroke="#ffe1a2" strokeWidth="5" strokeLinecap="round">
            {[8, 22, 13, 42, 26, 57, 35, 14, 30, 17, 6].map((h, i) => (
              <path d={"M" + (i - 5) * 7 + " " + -h / 2 + "v" + h} key={i} />
            ))}
          </g>
          <use href={"#" + id + "star"} x="36" y="-54" fill="#fff1c8" />
          <use href={"#" + id + "star"} x="-38" y="49" fill="#fff1c8" />
          <circle cx="-33" cy="-46" r="2" fill="#fff3d3" />
          <circle cx="24" cy="49" r="2" fill="#fff3d3" />
        </g>
      </defs>
      <g transform="translate(240 106)">
        <use href={"#" + id + "prints"} />
        <g fill="#f5b668" className="search-glints">
          <use href={"#" + id + "star"} x="-184" y="-30" />
          <use href={"#" + id + "star"} x="180" y="18" />
          <circle cx="-173" cy="-52" r="3" />
          <circle cx="196" cy="-3" r="2.5" />
        </g>
        <g className="search-lens">
          <path
            d="M32 32L72 72"
            stroke="#272430"
            strokeWidth="16"
            strokeLinecap="round"
          />
          <path d="M45 45L51 51" stroke="#e6a264" strokeWidth="16" />
          <path
            d="M56 52L73 69"
            stroke="#797381"
            strokeWidth="3"
            strokeLinecap="round"
          />
          <circle r="48" cy="3" fill="#291932" opacity=".18" />
          <g clipPath={paint("lens")}>
            <g transform="scale(1.32)">
              <use className="lens-print" href={"#" + id + "prints"} />
            </g>
          </g>
          <circle
            r="44"
            stroke="#292634"
            strokeWidth="8"
            fill={paint("glass")}
          />
          <circle r="40" stroke="#ffe4b0" strokeWidth="2.5" />
          <path
            d="M-30-13A33 33 0 0 1-12-30M-4-32H0"
            stroke="white"
            strokeWidth="4"
            strokeLinecap="round"
            opacity=".85"
          />
        </g>
      </g>
    </svg>
  );
}
