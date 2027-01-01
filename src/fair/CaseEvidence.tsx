import { studioPieces } from "../components/StudioPieces";
import { useState } from "react";
import { agreement, evidence } from "./evidence";
import { type Row } from "./scan";
import { Chess, type Square } from "chess.js";
import { Chessboard } from "react-chessboard";
type Data = ReturnType<typeof evidence>;
function pct(rows: Row[], k = 1) {
  const value = agreement(rows, k);
  return value == null ? "—" : value + "%";
}
function windowText(rows: Row[]) {
  return rows.length >= 10
    ? pct(rows) + " over " + rows.length + " moves"
    : "Too few moves";
}

export function Signals({ data: d }: { data: Data }) {
  if (!d.score) {
    return (
      <p className="case-counts">
        No games qualified for a rating comparison. You can still replay the
        checked moves below.
      </p>
    );
  }
  const { paired, peers, clock, rated } = d;
  const sample = paired.length ? paired : d.own;
  const ratings = rated.map((g) => g.first.rating!);
  const lo = Math.min(...ratings),
    hi = Math.max(...ratings);
  return (
    <section className="signals">
      <div className="signal-chart">
        <h3>How often did they match Stockfish?</h3>
        <p>
          {peers.length
            ? "Both sides of the same " +
              d.games.filter((g) => g.comparable).length +
              " comparable games."
            : "Player only. No qualifying opponents in this sample."}
        </p>
        <div className="signal-legend">
          <span>Player · {sample.length} moves</span>
          {peers.length > 0 && <span>Opponents · {peers.length} moves</span>}
        </div>
        {[1, 2, 3].map((k) => (
          <div className="signal-row" key={k}>
            <b>{k === 1 ? "Best move" : "Top " + k}</b>
            <div>
              {(peers.length ? [paired, peers] : [sample]).map((group, i) => (
                <div key={i}>
                  <span>
                    <i style={{ width: pct(group, k) }} />
                  </span>
                  {pct(group, k)}
                </div>
              ))}
            </div>
          </div>
        ))}
        <p>
          These percentages count every checked move. The comparison cards above
          give each opponent equal weight. Top 3 includes the first two choices.
        </p>
      </div>
      <div className="signal-chart">
        <h3>How did they use the clock?</h3>
        {clock ? (
          <>
            <p>
              Half of the timed moves took between {clock.low.toFixed(1)} and{" "}
              {clock.high.toFixed(1)} seconds.
            </p>
            <dl>
              <dt>Similar choices</dt>
              <dd>{d.close?.median ?? "Too few moves"}</dd>
              <dt>One stronger choice</dt>
              <dd>{d.separated?.median ?? "Too few moves"}</dd>
              <dt>Best move under time pressure</dt>
              <dd>{windowText(d.pressure)}</dd>
              <dt>Best move with more time</dt>
              <dd>{windowText(d.normal)}</dd>
            </dl>
            <p>
              Thinking time includes lag and rounding. A steady pace alone
              doesn’t show outside help.
            </p>
            {d.fastBest && (
              <p>
                On big decisions they took {d.fastBest.quick.toFixed(1)}s when
                they matched the engine’s move and {d.fastBest.slow.toFixed(1)}s
                when they didn’t.
              </p>
            )}
          </>
        ) : (
          <p>
            We need at least ten clock readings. Some game exports leave them
            out.
          </p>
        )}
      </div>
      <div className="signal-chart">
        <h3>How steady was their play?</h3>
        <dl>
          <dt>Estimated accuracy</dt>
          <dd>{d.accuracy == null ? "—" : d.accuracy.toFixed(1) + "%"}</dd>
          <dt>Game-to-game variation</dt>
          <dd>
            {d.spread == null
              ? "Too few games"
              : d.spread.toFixed(1) + " points"}
          </dd>
          <dt>Average loss per move</dt>
          <dd>{(d.score.loss / 100).toFixed(2)} pawns</dd>
          <dt>Best move in middlegames</dt>
          <dd>{windowText(d.middle)}</dd>
          <dt>Best move in endgames</dt>
          <dd>{windowText(d.ending)}</dd>
        </dl>
        <p>
          Variation measures the spread of accuracy across games with at least
          ten moves checked.
        </p>
      </div>
      <div className="signal-chart">
        <h3>Rating during these games</h3>
        {ratings.length >= 2 ? (
          <>
            <p>
              {rated[0].first.date} to {rated[rated.length - 1].first.date} ·{" "}
              {ratings.length} games
            </p>
            <div className="rating-line">
              <b>{ratings[0]}</b>
              <svg
                viewBox="0 0 240 74"
                aria-label="Rating from oldest to newest game"
                role="img"
              >
                <path
                  d="M4 10H236 M4 37H236 M4 64H236"
                  stroke="#ffffff22"
                  strokeDasharray="4 4"
                />
                <polyline
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  points={ratings
                    .map((v, i) =>
                      [
                        4 + (i * 232) / (ratings.length - 1),
                        37 - (54 * (v - (hi + lo) / 2)) / Math.max(hi - lo, 30),
                      ].join(","),
                    )
                    .join(" ")}
                />
                {ratings.map((v, i) => (
                  <circle
                    key={i}
                    cx={4 + (i * 232) / (ratings.length - 1)}
                    cy={37 - (54 * (v - (hi + lo) / 2)) / Math.max(hi - lo, 30)}
                    r="2.6"
                    fill="currentColor"
                  >
                    <title>
                      {rated[i].first.date} · {v}
                    </title>
                  </circle>
                ))}
              </svg>
              <b>{ratings[ratings.length - 1]}</b>
            </div>
            <p>
              Ratings ranged from {lo} to {hi}. A short winning streak is
              common. Rating changes don’t affect the conclusion.
            </p>
          </>
        ) : (
          <p>No rating history available for these games.</p>
        )}
      </div>
    </section>
  );
}

export function GameFiles({
  data,
  selected,
  choose,
  bans = {},
}: {
  data: Data;
  selected: number;
  choose: (id: number) => void;
  bans?: Record<string, string>;
}) {
  const [only, setOnly] = useState(false);
  const highlights = data.games.filter((g) => g.standout);
  return (
    <div className="game-files">
      <div className="fp-top">
        <h3>Game by game</h3>
        {highlights.length > 0 && (
          <button aria-pressed={only} onClick={() => setOnly(!only)}>
            {only
              ? "Show all games"
              : "★ Standouts only (" + highlights.length + ")"}
          </button>
        )}
      </div>
      <p>
        Pick a game to replay. Best and Top 3 show how often the player matched
        Stockfish’s first choice or any of its three leading moves. ★ marks a
        standout against this group. ⚑ marks a platform violation or a closed
        account.
      </p>
      <div className="game-columns">
        <span>Opponent</span>
        <span>Result</span>
        <span>Moves</span>
        <span>Best</span>
        <span>Top 3</span>
        <span>Pawns lost</span>
        <span>Accuracy</span>
      </div>
      <div className="game-table">
        {(only ? highlights : data.games).map((g) => {
          const status = bans[g.opponent.toLowerCase()];
          const banned = status === "fair_play" || status === "closed";
          return (
            <button
              key={g.game}
              aria-pressed={selected === g.game}
              onClick={() => choose(g.game)}
            >
              <span>
                {g.standout && <i aria-label="Standout">★ </i>}
                {banned && <i aria-label="Platform account flag">⚑ </i>}
                <b>{g.opponent}</b> {g.first?.opponentRating || ""}
                <small>
                  {g.first?.date} ·{" "}
                  {g.included
                    ? "Opponent matched " + g.other.rate + "%"
                    : "No rating comparison"}
                </small>
              </span>
              <span>{g.first?.result}</span>
              <span data-title="Moves">{g.own.moves}</span>
              <span data-title="Best">{g.own.rate}%</span>
              <span data-title="Top 3">{g.top3}%</span>
              <span data-title="Pawns lost">{(g.loss / 100).toFixed(2)}</span>
              <span data-title="Accuracy">{g.accuracy}%</span>
            </button>
          );
        })}
      </div>
      <p>
        Pawns lost measures the average drop in position value per checked move.
        Lower is better. Accuracy is estimated on checked moves only.
      </p>
    </div>
  );
}

export function Replay({ row }: { row: Row }) {
  const [pick, set] = useState(0);
  const uci = pick ? row.choices[pick - 1].uci : row.played;
  const arrow: [Square, Square, string] = [
    uci.slice(0, 2) as Square,
    uci.slice(2, 4) as Square,
    pick ? "#87bd43" : "#e49534",
  ];
  return (
    <>
      <h3>vs {row.opponent}</h3>
      <Chessboard
        id="fairPosition"
        customPieces={studioPieces}
        customDarkSquareStyle={{ backgroundColor: "#57917d" }}
        customLightSquareStyle={{ backgroundColor: "#e6ecdc" }}
        position={row.fen}
        boardOrientation={row.fen.split(" ")[1] === "w" ? "white" : "black"}
        customArrows={[arrow]}
        arePiecesDraggable={false}
        areArrowsAllowed={false}
        animationDuration={0}
      />
      <div className="fp-choices">
        <button aria-pressed={pick === 0} onClick={() => set(0)}>
          Played {row.move}
        </button>
        {row.choices.map((c, i) => (
          <button
            key={c.uci}
            aria-pressed={pick === i + 1}
            onClick={() => set(i + 1)}
          >
            #{i + 1} {new Chess(row.fen).move(c.uci).san}
          </button>
        ))}
      </div>
      <p>
        {row.rank ? "Matched choice #" + row.rank : "Outside the top three"} ·{" "}
        {(row.loss / 100).toFixed(2)} pawns lost ·{" "}
        {row.seconds == null ? "No clock" : row.seconds.toFixed(1) + "s"}
      </p>
      {row.url && (
        <a href={row.url} target="_blank" rel="noreferrer">
          Original game ↗
        </a>
      )}
    </>
  );
}

export function CopySummary({
  data,
  title,
  heading,
  bans = {},
  playerStatus,
  comparisonText,
  card,
}: {
  data: Data;
  title: string;
  playerStatus?: string;
  comparisonText: string;
  heading: string;
  bans?: Record<string, string>;
  card?: {
    headline: string;
    verdict: string;
    findings: { key: string; weight: number; text: string }[];
  };
}) {
  const [state, set] = useState("");
  const banned = Object.entries(bans).filter(
    ([, status]) => status === "fair_play" || status === "closed",
  );
  const text = [
    title,
    "Cheat Detect beta · Still being tested. These results can be wrong.",
    playerStatus,
    card ? card.headline : heading,
    data.games.length +
      (data.games.length === 1 ? " game" : " games") +
      " with usable moves · " +
      data.own.length +
      " moves checked",
    comparisonText,
    card?.findings.length
      ? "What stood out — " + card.findings.map((f) => f.text).join(". ") + "."
      : "",
    banned.length
      ? "Opponent account flags: " +
        banned
          .map(([name, status]) =>
            status === "fair_play" ? name + " (platform violation)" : name,
          )
          .join(", ") +
        "."
      : "",
    "Moves alone can’t prove cheating.",
    "https://www.chessreview.org/chess-cheat-detection",
  ]
    .filter(Boolean)
    .join("\n");
  return (
    <>
      <button
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(text);
            set("Copied");
          } catch {
            set("Select to copy");
          }
        }}
      >
        {state || "Copy summary"}
      </button>
      {state === "Select to copy" && (
        <textarea
          readOnly
          aria-label="Report summary"
          value={text}
          onFocus={(e) => e.target.select()}
        />
      )}
    </>
  );
}
