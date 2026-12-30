import { useId } from "react";

// Silhouettes share a 60-unit grid and a common baseline. Local paint IDs
// keep multiple boards independent, including the hidden review workspace.
const profiles = {
  P: "M19 44Q19 39 25 31L22 29Q20 27 24 25A9 9 0 1 1 36 25Q40 27 38 29L35 31Q41 39 41 44Z",
  R: "M17 44L20 38V24L14 19V8H21V14H26V8H34V14H39V8H46V19L40 24V38L43 44Z",
  B: "M16 44Q18 40 25 35L21 33L22 30Q12 22 28 11A4 4 0 1 1 32 11L36 14L29 23L38 16Q47 24 38 30L39 33L35 35Q42 40 44 44Z",
  N: "M14 44Q15 36 26 29L30 23L24 26L16 33Q13 35 10 31L8 27L18 12L23 10L22 4L30 9L35 5L36 11C48 17 48 31 46 44Z",
  Q: "M17 44L19 38L10 17L22 26L20 12L28 24L30 8L33 24L41 12L38 26L50 17L41 38L43 44Z",
  K: "M16 44L19 38C-1 21 20 12 27 24L23 16L27 14V12H23V8H27V4H33V8H37V12H33V14L37 16L33 24C40 12 61 21 41 38L44 44Z",
};
const carving = {
  P: "M24 29Q30 30 36 29",
  R: "M16 20H44M21 24H39M21 38H39",
  B: "M22 30Q30 31 38 30M24 34H36",
  N: "M25 16L22 18H25ZM13 27L14 26M35 15Q43 22 42 35M31 23Q34 22 33 19",
  Q: "M18 34Q30 31 42 34M19 38Q30 35 41 38",
  K: "M19 37Q30 33 41 37M30 33V25M27 15H33",
};
function Piece({
  kind,
  white,
}: {
  kind: keyof typeof profiles;
  white: boolean;
}) {
  const id = useId();
  const ink = "#101820";
  const base = kind === "P" ? 6 : 0;
  return (
    <svg
      className="studio-piece"
      viewBox="0 0 60 60"
      width="100%"
      height="100%"
      aria-hidden="true"
      strokeLinejoin="round"
      strokeLinecap="round"
    >
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0.88" y2="0.65">
          <stop stopColor={white ? "#fffef8" : "#50606a"} />
          <stop offset=".53" stopColor={white ? "#fffef5" : "#222d37"} />
          <stop offset="1" stopColor={white ? "#d8dfda" : "#121b24"} />
        </linearGradient>
      </defs>
      <ellipse
        cx="30"
        cy="53"
        rx={20 - base}
        ry="2.5"
        fill="#102020"
        opacity=".18"
      />
      <g fill={`url(#${id})`} stroke={ink} strokeWidth="2.05">
        <path d={profiles[kind]} />
        {kind === "Q" &&
          [
            [10, 16],
            [20, 11],
            [30, 7],
            [41, 11],
            [50, 16],
          ].map(([x, y]) => <circle key={x} cx={x} cy={y} r="2.85" />)}
        <path d={`M${10 + base} 52v-3l4-4v-2h${32 - base * 2}v2l4 4v3Z`} />
      </g>
      <path
        d={
          carving[kind] +
          ` M${15 + base} 44H${45 - base} M${13 + base} 49H${47 - base}`
        }
        fill="none"
        stroke={white ? ink : "#aebfc2"}
        strokeWidth={white ? 1.6 : 1.25}
      />
    </svg>
  );
}
export const studioPieces = Object.fromEntries(
  (Object.keys(profiles) as (keyof typeof profiles)[]).flatMap((kind) =>
    ["w", "b"].map((color) => [
      color + kind,
      () => <Piece kind={kind} white={color === "w"} />,
    ]),
  ),
);
