// Original vector illustration. All layers are part of the page, with no video
// download and no animation timer competing with the engine workers.
export default function Detective() {
  return (
    <svg
      className="detective"
      viewBox="0 0 440 290"
      aria-hidden="true"
      fill="none"
    >
      <defs>
        <linearGradient id="coat" x1="0" x2="1" y1="0" y2="1">
          <stop stopColor="#b6d88f" />
          <stop offset=".5" stopColor="#648060" />
          <stop offset="1" stopColor="#283f34" />
        </linearGradient>
        <linearGradient id="lamp" x1="0" x2=".85" y1="0" y2=".95">
          <stop stopColor="#edffd5" />
          <stop offset="1" stopColor="#92c458" />
        </linearGradient>
        <pattern
          id="checks"
          width="42"
          height="42"
          patternUnits="userSpaceOnUse"
          patternTransform="rotate(12)"
        >
          <path
            d="M0 0H21V21H0ZM21 21H42V42H21Z"
            fill="#ceffaf"
            opacity=".19"
          />
        </pattern>
        <pattern
          id="hatch"
          width="5"
          height="5"
          patternUnits="userSpaceOnUse"
          patternTransform="rotate(29)"
        >
          <path d="M0 0V5" stroke="#d2efb6" opacity=".34" strokeWidth="2" />
        </pattern>
        <radialGradient id="glass" cx=".37" cy=".35" r=".85">
          <stop stopColor="#66a263" />
          <stop offset="1" stopColor="#172821" />
        </radialGradient>
        <clipPath id="round">
          <circle cx="132" cy="151" r="54" />
        </clipPath>
      </defs>
      <g stroke="#bce296" opacity=".35">
        <circle cx="239" cy="147" r="133" strokeDasharray="2 6" />
        <circle cx="239" cy="147" r="116" opacity=".36" />
        <path d="M19 113h67m244 83h87M167 12v43M35 79V64h16m354 5h-16V53M30 219v14h15m348-2h14v-15" />
        <path d="M58 175l97-119 104 160 109-97" strokeDasharray="5 5" />
      </g>
      <g fill="#d9fcac">
        <circle cx="155" cy="56" r="3" />
        <circle cx="58" cy="175" r="3" />
        <path d="M84 45l2 7 7 2-7 2-2 7-2-7-7-2 7-2zm275 102 2 6 6 2-6 2-2 6-2-6-6-2 6-2z" />
      </g>
      <path d="M93 282l74-61 58-25 82-45 85 66 42 65" fill="#101d1a" />
      <g className="sleuth">
        <path
          d="M205 157l-22 10 30 51 45-15-6-39z"
          fill="url(#coat)"
          stroke="#14221d"
          strokeWidth="4"
        />
        <path
          d="M211 110l17 33-6 16 13 4 12 32 23 4 39-42 19-51-57-35z"
          fill="#101b19"
          stroke="#101b19"
          strokeWidth="5"
        />
        <path
          d="M209 108l17 32-9 23 18-1 6 10 16-5-8 15 13 11 6-26-13-24 35-24-37 8-14-19z"
          fill="url(#lamp)"
        />
        <path d="M228 146l14-7 17-10-6 13-16 5z" fill="#13251e" />
        <path
          className="detect-eye"
          d="M231 142l17-5-4 6-8 1z"
          fill="#f7ffdf"
        />
        <path d="M290 137q15-18 19-3t-17 23l6-17z" fill="#6c8962" />
        <path
          d="M216 92l5-58q3-14 23-11l24 8 29-1q10 0 15 15l19 61z"
          fill="url(#coat)"
          stroke="#10201c"
          strokeWidth="5"
        />
        <path
          d="M257 38l30 10 18-12 24 66-57-8-36-13 16-15-25-14z"
          fill="#20332b"
        />
        <path d="M222 34l8 6 8 20-16 15z" fill="#d9efac" />
        <path d="M217 70q59 15 107 13l7 23-117-8z" fill="#111e1b" />
        <path d="M218 83l37 6-1 6-39-6z" fill="#dbb77c" />
        <path
          d="M169 83q4-6 27-1l153 20q43 6 27 18l-48 10-98-6q-46-9-61-41Z"
          fill="#0d1816"
          stroke="#19271f"
          strokeWidth="4"
        />
        <path d="M170 84q41 25 119 25l82 1-155-22z" fill="url(#coat)" />
        <path d="M180 89l34 20 31 5-33-9z" fill="#c1df93" />
      </g>
      <path d="M245 279l-39-77 43 19 26 57z" fill="#25362d" />
      <path
        d="M261 211l96-57-8 50 58 40 23 38H239z"
        fill="url(#coat)"
        stroke="#13211b"
        strokeWidth="5"
      />
      <path
        d="M257 217l98-59-19 25-61 45-36 52zm1 59 88-67-24-3z"
        fill="#d2e99e"
      />
      <path d="M256 281l96-62 32 21 21 42z" fill="url(#hatch)" />
      <path d="M216 283l-57-28 38-26 22 19-11-26 25 19 8 41" fill="#182822" />
      <g className="sleuth-lens">
        <path
          d="M173 192l60 60"
          stroke="#0a1412"
          strokeWidth="25"
          strokeLinecap="round"
        />
        <path
          d="M179 195l50 52"
          stroke="#d0a367"
          strokeWidth="15"
          strokeLinecap="round"
        />
        <path
          d="M185 195l49 50"
          stroke="#ffe9a1"
          strokeWidth="4"
          strokeLinecap="round"
        />
        <circle
          cx="132"
          cy="151"
          r="66"
          fill="#13221e"
          stroke="#b2d694"
          strokeWidth="2"
        />
        <circle
          cx="132"
          cy="151"
          r="60"
          fill="url(#glass)"
          stroke="url(#lamp)"
          strokeWidth="6"
        />
        <g clipPath="url(#round)">
          <circle cx="132" cy="151" r="55" fill="url(#checks)" />
          <path
            d="M103 176l9-8q23-5 22-32l-14 12-13-1-4-9 18-19 1-10 13 8q27 2 27 51l5 9z"
            fill="#101f1b"
            stroke="#efffd4"
            strokeWidth="2.5"
            strokeLinejoin="round"
          />
          <path
            d="M133 120q26 8 24 45l-7-7q7-16-17-38M108 140l9-1-4 4-5-1Z"
            fill="#bffa83"
          />
          <circle cx="124" cy="129" r="2.5" fill="#eeffc9" />
          <path
            d="M106 182h57M91 150h9m66 0h9m-43-47v8m0 78v8"
            stroke="#eeffbb"
            strokeWidth="2"
          />
          <path
            className="scan-ray"
            d="M68 151h128"
            stroke="#c8ff80"
            strokeWidth="2"
          />
          <path d="M81 175l42-81 18-3-49 99z" fill="white" opacity=".13" />
        </g>
        <path
          d="M85 141q5-28 37-37"
          stroke="white"
          strokeWidth="3"
          opacity=".85"
          strokeLinecap="round"
        />
        <path
          d="M183 240q-7-6 2-12l25-11q9-2 11 7l-5 5q16-4 12 10 12 0 9 11 15 2 2 16l-13 11-31-8z"
          fill="#1a3128"
          stroke="#a7c787"
          strokeWidth="2"
        />
        <path
          d="M190 242l26-13m-17 22 27-12m-18 22 29-11"
          stroke="#86aa6e"
          strokeWidth="3"
        />
      </g>
    </svg>
  );
}
