/** A cut-paper knight. The same profile serves as a crest and as the
 * two opposing pieces in the match artwork. */
function Knight({ dark = false }: { dark?: boolean }) {
  const [rim, lit, mid, shade, deep] = dark
    ? ["#98c7f3", "#678db9", "#324a71", "#1c2d48", "#111d32"]
    : ["#f2ffd2", "#c3f59a", "#81d99b", "#419e82", "#165958"];
  return (
    <g strokeLinejoin="round">
      <path
        fill={deep}
        stroke={rim}
        strokeWidth="1.3"
        d="M31 15 43 21 58 19 84 32 103 58 109 85 107 108 30 108 37 89 53 76 60 59 47 63 28 76 14 73 9 61 26 38 29 27Z"
      />
      <path
        fill={mid}
        d="M42 23 59 20 82 33 95 53 104 90 95 103 84 61 71 42Z"
      />
      <path fill={rim} d="M44 23 58 19 84 32 103 58 89 46 79 35Z" />
      <path
        fill={lit}
        d="M31 15 49 27 63 30 78 47 85 76 78 101 35 101 39 89 55 76 61 57 45 63 28 75 15 72 10 61 27 38 29 27Z"
      />
      <path
        fill={rim}
        d="M31 15 38 31 29 39 10 61 26 38 29 27ZM45 27 63 30 78 47 62 37Z"
      />
      <path fill={mid} d="M10 61 32 50 48 39 33 61 26 66 28 75 15 72Z" />
      <path fill={shade} d="M28 75 33 61 47 54 68 42 59 57 45 63Z" />
      <path
        fill={deep}
        d="M31 44 35 38 45 37 38 43ZM14 62 19 58 18 63ZM16 69 26 67 21 70ZM36 22 44 29 38 30Z"
      />
      <path fill={mid} d="M70 43 78 47 85 76 78 101 35 101 53 89 69 68Z" />
      <path fill={shade} d="M78 47 85 76 78 101 57 101 76 79Z" />
      <path fill={rim} d="M62 57 70 43 63 72 50 85 36 100 39 89 54 76Z" />
      <path
        fill={deep}
        d="M93 54 105 63 104 70ZM98 71 108 80 108 87ZM101 88 107 96 107 101Z"
      />
      <path
        fill={shade}
        stroke={rim}
        strokeWidth="1.2"
        d="M28 103H108L114 114H21Z"
      />
      <path fill={lit} d="M28 103H85L79 109H24Z" />
      <path fill={deep} d="M20 115H115V120H20Z" />
    </g>
  );
}
export function Crest() {
  return (
    <svg aria-hidden="true" viewBox="0 8 124 118" width="100%" height="100%">
      <Knight />
    </svg>
  );
}
export function MatchArt() {
  return (
    <svg viewBox="0 0 480 288" className="duel-art" aria-hidden="true">
      <g stroke="#93c5c6" fill="none">
        {[86, 116, 144, 179].map((r, i) => (
          <circle
            key={r}
            cx="240"
            cy="149"
            r={r}
            opacity=".27"
            strokeDasharray={i % 2 ? "2 6" : undefined}
          />
        ))}
        <path
          opacity=".2"
          d="M0 146H480M240 0V288M30 253H450M0 78H480M100 0V280M380 0V280"
        />
      </g>
      <g className="duel-orbit" fill="#d7ffc6">
        <circle cx="240" cy="33" r="3" />
        <circle cx="419" cy="149" r="3" />
        <circle cx="96" cy="149" r="3" />
      </g>
      <g className="duel-side">
        <g transform="translate(239 40) scale(-1.73 1.73)">
          <Knight />
        </g>
      </g>
      <g className="duel-side rival">
        <g transform="translate(241 40) scale(1.73)">
          <Knight dark />
        </g>
      </g>
      <path
        fill="#f6ffc7"
        className="duel-spark"
        d="M240 96 244 130 261 134 244 138 240 173 236 138 219 134 236 130Z"
      />
      <path
        fill="#ccffe8"
        d="m90 46 2 10 10 2-10 2-2 10-2-10-10-2 10-2zm291 8 2 7 7 2-7 2-2 7-2-7-7-2 7-2z"
      />
    </svg>
  );
}
const icons = {
  games: "M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z",
  moves: "M4 18h5v-6h6V6h5m-3-3 3 3-3 3M4 15v6",
  review: "M3 20h18M6 16V9m6 7V4m6 12v-5",
  scan: "M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0zm-2 5 6 6M7 10h2l1-3 2 6 1-3h1",
  predict:
    "M4 4l16 16M4 4v4m0-4h4m7 15 4-4M4 20l5-5m6-6 5-5m0 0v4m0-4h-4M5 15l4 4",
  upload: "M12 16V3m-5 5 5-5 5 5M4 15v5h16v-5",
  paste: "M8 5H5v16h14V5h-3M9 3h6v4H9zM9 12h6m-6 4h4",
  link: "M10 14l4-4M9 7l2-2a5.65 5.65 0 0 1 8 8l-2 2M15 17l-2 2a5.65 5.65 0 0 1-8-8l2-2",
  file: "M5 3h10l4 4v14H5zM14 3v5h5M9 12h6m-6 4h4",
};
export function StudioIcon({ name }: { name: keyof typeof icons }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      width="16"
      height="16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={icons[name]} />
    </svg>
  );
}
