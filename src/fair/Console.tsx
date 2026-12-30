import type { Row } from "./scan";
import { useState } from "react";
import "./console.css";

const demo = [1, 2, 0, 1, 3, 1, 1, 0, 2, 1, 0, 3, 1, 1, 1, 2, 1, 0, 2, 1];
const times = [
  4, 7, 2, 12, 6, 9, 3, 4, 17, 13, 5, 3, 9, 4, 11, 5, 2, 13, 16, 6,
];
const piece: Record<string, string> = {
  p: "♟",
  r: "♜",
  n: "♞",
  b: "♝",
  k: "♚",
  q: "♛",
};
function position(fen: string) {
  return [
    ...fen
      .split(" ")[0]
      .split("/")
      .join("")
      .replace(/\d/g, (n) => " ".repeat(+n)),
  ];
}
function xy(square: string) {
  return [square.charCodeAt(0) - 97, 8 - Number(square[1])];
}
export default function Console({
  rows,
  live = false,
  open,
}: {
  rows?: Row[];
  live?: boolean;
  open?: (index: number) => void;
}) {
  const [picked, pick] = useState<number>();
  const matches = rows?.map((r) => r.rank) ?? demo;
  const clock = rows?.map((r) => r.seconds) ?? times;
  const top = Math.max(1, ...clock.map((s) => s ?? 0));
  const index =
    picked ?? (live ? matches.length - 1 : Math.max(0, matches.indexOf(1)));
  const start = live
    ? Math.max(0, clock.length - 20)
    : Math.floor(index / 20) * 20;
  const visible = clock.slice(start, start + 20);
  const row = rows?.[index];
  const from = xy(row?.played.slice(0, 2) ?? "f3"),
    to = xy(row?.played.slice(2, 4) ?? "e5");
  const cells = position(
    row?.fen ?? "r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R",
  );
  const rates = [1, 2, 3].map((k) =>
    Math.round(
      (100 * matches.filter((r) => r && r <= k).length) / (matches.length || 1),
    ),
  );
  const [x, y] = to.map((v) => v * 20 + 10);
  const noData = rows && !row;
  return (
    <div className={"lab" + (live ? " active" : "")}>
      <div className="lab-title">
        <span>
          ◉ &nbsp;{" "}
          {live ? "Live scan" : rows ? "Evidence board" : "Sample evidence"}
        </span>
        <i />
        {rows ? matches.length + " moves" : "Illustration"}
      </div>
      <div className="lab-body">
        <div className="lab-board">
          <svg
            viewBox="-6 -6 172 172"
            aria-label="Position before the selected move"
            role="img"
          >
            {!noData &&
              cells.map((p, i) => (
                <g
                  key={i}
                  transform={
                    "translate(" +
                    (i % 8) * 20 +
                    "," +
                    Math.floor(i / 8) * 20 +
                    ")"
                  }
                >
                  <rect
                    width="20"
                    height="20"
                    fill={
                      ((i % 8) + Math.floor(i / 8)) % 2 ? "#28483f" : "#507064"
                    }
                  />
                  <text
                    x="10"
                    y="16"
                    textAnchor="middle"
                    fontSize="18"
                    fontFamily="DejaVu Sans,serif"
                    fill={p === p.toLowerCase() ? "#071211" : "#f4f8de"}
                  >
                    {piece[p.toLowerCase()]}
                  </text>
                </g>
              ))}
            {!noData && (
              <>
                <path
                  d={
                    "M" +
                    (from[0] * 20 + 10) +
                    " " +
                    (from[1] * 20 + 10) +
                    "L" +
                    x +
                    " " +
                    y
                  }
                  stroke="#ffbd58"
                  strokeWidth="3"
                />
                <circle
                  cx={x}
                  cy={y}
                  r="11"
                  fill="#ffab3640"
                  stroke="#ffbd58"
                  strokeWidth="2"
                />
              </>
            )}
            <path
              d="M-4 12V-4H12M148 -4H164V12M164 148V164H148M12 164H-4V148"
              fill="none"
              stroke="#c3fa95"
              strokeWidth="2"
            />
          </svg>
          <div>
            <label>Position trace</label>
            <b>{row?.move ?? (noData ? "Waiting…" : "Nxe5")}</b>
            <span>
              {row
                ? "vs " + row.opponent
                : noData
                  ? "Checking games"
                  : "Knight · f3 → e5"}
            </span>
            {open && <button onClick={() => open(index)}>Replay ↗</button>}
          </div>
        </div>
        <div className="lab-wave">
          <label>
            Move timing{" "}
            <em>
              {clock[index] != null ? clock[index]?.toFixed(1) + " s" : "—"}
            </em>
          </label>
          <svg
            viewBox="0 0 320 86"
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            {visible.map((s, i) =>
              s == null ? null : (
                <path
                  key={i}
                  stroke={start + i === index ? "#ffc268" : "#80dfcd"}
                  strokeWidth={Math.max(0.65, 185 / visible.length)}
                  d={
                    "M" +
                    ((i + 0.5) * 320) / visible.length +
                    " 84v-" +
                    (3 + (s * 78) / top)
                  }
                />
              ),
            )}
          </svg>
          <div className="lab-track">
            {Array.from({ length: visible.length }, (_, i) => {
              const j = start + i;
              return (
                <button
                  key={j}
                  disabled={live || !rows}
                  title={rows?.[j].move}
                  aria-label={"Inspect move " + (j + 1)}
                  aria-pressed={index === j}
                  onClick={() => pick(j)}
                  style={{
                    background:
                      matches[j] === 1
                        ? "#b8ec8a"
                        : matches[j]
                          ? "#70b5bc"
                          : "#798183",
                  }}
                />
              );
            })}
          </div>
          {rows && !live && matches.length > 20 ? (
            <div className="lab-pages">
              <button
                aria-label="Previous moves"
                disabled={!start}
                onClick={() => pick(start - 20)}
              >
                ←
              </button>
              <span>
                Moves {start + 1}–{start + visible.length} of {matches.length}
              </span>
              <button
                aria-label="Next moves"
                disabled={start + 20 >= matches.length}
                onClick={() => pick(start + 20)}
              >
                →
              </button>
            </div>
          ) : (
            <span>
              {live
                ? "Reading positions…"
                : rows
                  ? "Select a block to inspect a move"
                  : "Each block represents one move"}
            </span>
          )}
        </div>
        <div className="lab-rank">
          <label>Engine matches</label>
          {rates.map((v, i) => (
            <div key={i}>
              <span>{i ? "Top " + (i + 1) : "Best"}</span>
              <i>
                <u style={{ width: v + "%" }} />
              </i>
              <b>{noData ? "—" : v + "%"}</b>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
