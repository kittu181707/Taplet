import { useId } from "react";

function Wing() {
  return (
    <g className="flight-wing">
      <path
        fill="#292434"
        d="M112 51Q102 32 79 33L47 34Q21 32 2 15Q4 28 26 39L3 31Q9 44 29 48L10 46Q18 57 38 57L23 59Q32 67 50 64L39 69Q50 74 63 68L56 74Q69 77 80 70Q89 74 104 70Z"
      />
      <g fill="#503439">
        <path d="M106 51Q90 33 69 38L31 35Q39 44 58 48L37 44Q44 53 64 55L47 54Q53 60 73 61L62 64Q73 68 87 62L83 69L106 65Z" />
        <path d="M8 21Q15 32 37 39L45 36Q27 35 8 21M10 36Q22 46 44 47L39 44Z" />
      </g>
      <path
        fill="#83503b"
        d="M111 53Q98 29 73 32Q51 35 31 31Q39 40 62 42L50 43Q61 49 76 48L63 51Q76 56 89 53L80 58Q94 61 104 57L99 64L112 62Z"
      />
      <path
        fill="#bf7950"
        d="M105 44Q93 28 70 32Q50 35 36 32Q53 39 74 37Q91 35 105 44"
      />
      <path
        fill="#a46543"
        d="M59 40L84 39Q78 44 59 40M76 46Q85 41 95 45Q87 49 76 46M86 51L101 48Q98 54 86 51"
      />
    </g>
  );
}

export function Eagle() {
  return (
    <svg className="eagle" viewBox="0 0 240 118" fill="none" aria-hidden="true">
      <g className="flight-body">
        <path
          d="M111 78L98 102Q120 111 142 102L129 78Z"
          fill="#e0d3b7"
          stroke="#423039"
          strokeWidth="2"
        />
        <path d="M114 88L111 105L120 107L129 105L126 88Z" fill="#fff9e6" />
        <Wing />
        <g transform="translate(240 0) scale(-1 1)">
          <Wing />
        </g>
        <path d="M93 52Q95 91 120 95Q145 91 147 52L120 44Z" fill="#382737" />
        <path d="M101 64Q104 85 120 89Q136 85 139 64Z" fill="#724131" />
        <g className="flight-head">
          <path
            fill="#fff9e8"
            stroke="#462f2c"
            strokeWidth="2"
            strokeLinejoin="round"
            d="M99 62C97 41 108 35 120 35S143 41 141 62L145 71L136 68L135 77L128 73L120 81L112 73L105 77L104 68L95 71Z"
          />
          <path
            fill="#dfd2bd"
            d="M100 59L110 65L108 71L104 66L98 69ZM140 59L130 65L132 71L136 66L142 69Z"
          />
          <g className="flight-gaze">
            <path
              d="M103 51Q111 50 118 57Q105 62 103 51M137 51Q129 50 122 57Q135 62 137 51"
              fill="#2e2330"
            />
            <path
              d="M108 54L114 56Q109 59 108 54M132 54L126 56Q131 59 132 54"
              fill="#ffb327"
            />
            <path d="M111 63Q120 48 129 63L120 73Z" fill="#b65320" />
            <path d="M111 63Q120 48 129 63L120 61L120 70Z" fill="#ffb12c" />
            <path d="M114 60Q120 53 126 60L120 59Z" fill="#ffe291" />
          </g>
        </g>
      </g>
    </svg>
  );
}

export function SearchFlight() {
  const sky = useId();
  return (
    <div className="search-flight" aria-hidden="true">
      <svg className="flight-sky" viewBox="0 0 640 242" fill="none">
        <defs>
          <linearGradient id={sky} x2="0" y2="1">
            <stop stopColor="#ffcf80" />
            <stop offset="1" stopColor="#ed9374" />
          </linearGradient>
        </defs>
        <circle cx="320" cy="123" r="111" fill="#ffdaa0" opacity=".3" />
        <circle cx="320" cy="123" r="95" fill={"url(#" + sky + ")"} />
        <g fill="#fff6ce">
          <path d="M260 111h120l-24 3h-81zM267 128h112l-60 4z" />
          <path d="M315 43q1 9 9 10-8 1-9 10-1-9-9-10 8-1 9-10" />
        </g>
        <g className="sky-clouds" fill="#ffe6bc">
          <path d="M65 109Q70 99 94 99Q106 68 137 91Q161 84 173 101Q195 101 206 109Z" />
          <path d="M414 83Q421 75 441 75Q454 55 474 70Q491 67 500 78Q519 78 526 83Z" />
          <path d="M120 121H196L177 125H134ZM430 93H474L459 96H425Z" />
        </g>
        <path
          fill="#f2c397"
          d="M29 201L100 160L129 168L191 124L267 181L301 159L349 179L431 116L468 143L484 137L587 198Q293 228 29 201"
        />
        <path
          fill="#ffecd0"
          d="M147 155L191 124L229 153L197 141L185 149L181 141ZM393 145L431 116L468 143L440 134L431 139L424 132Z"
        />
        <path
          fill="#c48b80"
          d="M40 203L146 171L170 180L212 157L309 196L353 177L373 186L470 150L543 182L615 202Q314 242 40 203"
        />
        <path
          fill="#856379"
          d="M10 205Q114 172 189 191T346 202Q407 204 478 182Q511 168 623 204Q353 247 10 205"
        />
        <path
          fill="#414259"
          d="M7 204Q95 180 221 205T413 204T635 204Q320 263 7 204"
        />
        <g fill="#ffd490">
          <path d="M199 52Q200 64 210 65Q200 66 199 78Q198 66 188 65Q198 64 199 52M525 109Q526 118 533 119Q526 120 525 129Q524 120 517 119Q524 118 525 109" />
          <circle cx="148" cy="56" r="2" />
          <circle cx="396" cy="27" r="2.5" />
        </g>
      </svg>
      <div className="sky-patrol">
        <Eagle />
      </div>
    </div>
  );
}
