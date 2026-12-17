import { memo } from "react";

// Mirror one still engraving at opposite corners. No per-frame drawing.
export const Landscape = memo(function Landscape() {
  return (
    <div className="landscape" aria-hidden="true">
      <svg viewBox="0 0 460 800" fill="none">
        <defs>
          <linearGradient
            id="filament"
            gradientUnits="userSpaceOnUse"
            x1="115"
            y1="63"
            x2="205"
            y2="790"
          >
            <stop stopColor="#08080a" />
            <stop offset=".24" stopColor="#5c4036" />
            <stop offset=".39" stopColor="#ff8746" />
            <stop offset=".46" stopColor="#ffdebc" />
            <stop offset=".54" stopColor="#bfc1d3" />
            <stop offset=".74" stopColor="#393b46" />
            <stop offset="1" stopColor="#060609" />
          </linearGradient>
          <g id="filaments" stroke="url(#filament)" strokeWidth="1">
            {Array.from({ length: 26 }, (_, i) => (
              <path
                key={i}
                opacity={0.24 + i * 0.018}
                d={`M${-45 + i * 13} -10 C${-175 + i * 8} ${350 - i * 2} ${485 - i * 14} ${330 + i * 7} ${160 - i * 10} 830`}
              />
            ))}
          </g>
        </defs>
        <use href="#filaments" />
      </svg>
      <svg viewBox="0 0 460 800" fill="none">
        <use href="#filaments" />
      </svg>
    </div>
  );
});

export function SearchField() {
  return (
    <div className="search-field" aria-hidden="true">
      <div className="search-rings">
        <i />
        <i />
        <i />
        <i />
        <i />
      </div>
      <span className="brand-mark" />
    </div>
  );
}
