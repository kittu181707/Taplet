// Original two-ink illustrations, printed directly onto the ticket stock.
const drawings = {
  video: (
    <g transform="translate(6 4) rotate(-7 54 42)">
      <path d="M14 33h80v43H14z" fill="var(--ink)" />
      <path d="M14 33h80v12H14z" fill="var(--paper)" />
      <path d="M15 32 12 21 88 3l3 11z" fill="var(--paper)" />
      <path
        d="m23 18 10 8 9-2-10-8zm22-5 10 8 9-2-10-8zm22-5 10 8 9-2-10-8zM22 34l-6 10h10l6-10zm21 0-6 10h10l6-10zm21 0-6 10h10l6-10zm21 0-6 10h10l5-10z"
        fill="var(--ink)"
        stroke="none"
      />
      <path d="M49 51v19l17-10z" fill="var(--paper)" stroke="none" />
      <path d="m98 19 8-4m-8 10 9 2m-12-14 3-8" />
    </g>
  ),
  sky: (
    <g>
      <g className="sun-rays">
        {Array.from({ length: 18 }, (_, i) => (
          <path
            d="M69 1v7"
            key={i}
            transform={"rotate(" + i * 20 + " 69 34)"}
          />
        ))}
      </g>
      <circle cx="69" cy="34" r="19" fill="var(--ink)" />
      <path
        d="M28 66c-20 0-21-27-1-28 7-22 38-18 40 2 22-2 24 26 4 26Z"
        fill="var(--paper)"
      />
      <path d="M22 60h54m-56-5h59m-58-5h53" strokeWidth="1.25" />
      <path className="rain" d="m32 73-4 6m19-6-6 9m21-9-4 6" />
    </g>
  ),
  chat: (
    <g>
      <path
        d="M48 40h44a13 13 0 0 1 13 13v7a13 13 0 0 1-13 13h-2l4 11-19-11H48a16 16 0 0 1 0-33Z"
        fill="var(--paper)"
      />
      <path d="M58 64h36m-26-5h26m-21-5h21m-18-5h14" strokeWidth="1.6" />
      <path
        d="M13 33C13 3 85 2 85 33c0 16-18 25-38 25L25 70l5-16Q13 48 13 33Z"
        fill="var(--ink)"
      />
      {[35, 49, 63].map((x) => (
        <circle
          key={x}
          cx={x}
          cy="34"
          r="4.5"
          fill="var(--paper)"
          stroke="none"
        />
      ))}
      <path d="m90 20 9-6m-16-1 4-9m6 25 11-2" />
    </g>
  ),
  stats: (
    <g>
      {[0, 1, 2].map((i) => (
        <g key={i} transform={"translate(" + (15 + i * 29) + " 0)"}>
          <path
            d={`M0 74v-${17 + i * 16}l10-6 18 5v${17 + i * 16}l-10 7Z`}
            fill="var(--paper)"
          />
          <path
            d={`M18 80v-${17 + i * 16}l10-7v${17 + i * 16}z`}
            fill="var(--ink)"
          />
          <path d={`M0 ${57 - i * 16}l18 6`} />
          {Array.from({ length: 4 + i * 4 }, (_, j) => (
            <path key={j} d={`M3 ${72 - j * 4}l12 4`} strokeWidth="1.3" />
          ))}
        </g>
      ))}
      <path d="M14 40 60 11m-16-2 17 1-5 16" strokeWidth="4" />
    </g>
  ),
  books: (
    <g transform="rotate(5 60 44)">
      {[2, 1, 0].map((i) => (
        <g key={i} transform={`translate(${i === 1 ? 5 : 0} ${i * 19 + 4})`}>
          <path d="M17 17 63 1l36 9-48 18Z" fill="var(--ink)" />
          <path
            d="m17 17 34 11q-4 5 0 11L17 29q-6-5 0-12Z"
            fill="var(--paper)"
          />
          <path
            d="m51 28 48-18q-5 6-1 12L51 39q-4-6 0-11Z"
            fill="var(--paper)"
          />
          <path d="m54 31 40-15M54 35l40-15" strokeWidth="1" />
          <path d="m20 22 23 7" strokeWidth="2" />
        </g>
      ))}
    </g>
  ),
};
export type Illustration = keyof typeof drawings;
export function Print({ icon }: { icon: Illustration }) {
  return (
    <svg
      className={"print " + icon}
      aria-hidden="true"
      viewBox="0 0 120 90"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.7"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {drawings[icon]}
    </svg>
  );
}

export function Printer() {
  return (
    <div className="printer" aria-hidden="true">
      <div>
        <span>Burn the Subscription</span>
        <i />
        <i />
        <i />
        <b className="barcode" />
      </div>
    </div>
  );
}
