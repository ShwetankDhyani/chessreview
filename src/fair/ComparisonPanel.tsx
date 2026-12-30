import type { Row } from "./scan";
import { maximum, type comparison } from "./comparison";
import "./comparison.css";

type Review = ReturnType<typeof comparison>;

export function Strength({ review }: { review: Review }) {
  if (!review.range) return null;
  const { percent, flagged, n } = review.report;
  return (
    <section
      className="strength game-share"
      aria-label="Share of games above the rating estimate"
    >
      <div>
        <strong>{percent}%</strong>
        <b>of games stood out</b>
      </div>
      <div className="game-meter" aria-hidden="true">
        {Array.from({ length: n }, (_, i) => (
          <i key={i} data-lit={i < flagged} />
        ))}
      </div>
      <p>
        <b>
          {flagged} of {n} games
        </b>{" "}
        were unusually strong for this rating. Each block represents one game.
      </p>
      <p>
        We can’t reliably estimate the chance of cheating from public games.
      </p>
    </section>
  );
}

export function TechnicalScore({
  review,
  replay,
}: {
  review: Review;
  replay: (game: number) => void;
}) {
  const { range, card, rangeText } = review;
  if (!range) return null;
  const { score, low, high, influential } = range;
  return (
    <section className="strength technical" aria-label="Signal strength">
      <div className="strength-top">
        <span>Signal strength</span>
        <b>
          {score}
          <span> / 100</span>
        </b>
      </div>
      <div
        className="scale"
        role="img"
        aria-label={score + " out of 100. " + rangeText}
      >
        {Array.from({ length: maximum }, (_, i) => (
          <i key={i} data-lit={i < card.grade} />
        ))}
        <div style={{ left: low + "%", width: high - low + "%" }}>
          <b
            style={{
              left:
                high === low
                  ? "0%"
                  : (100 * (score - low)) / (high - low) + "%",
            }}
          />
        </div>
      </div>
      <div className="scale-key">
        <span>Low</span>
        <span>Mixed</span>
        <span>Strong</span>
      </div>
      <p>{rangeText}</p>
      {influential && (
        <button type="button" onClick={() => replay(influential.game)}>
          Replay vs {influential.opponent} · {influential.value}/100 without
          this game ↗
        </button>
      )}
    </section>
  );
}
export function Comparisons({
  review,
  speed,
  replay,
}: {
  review: Review;
  speed: string;
  replay: (game: number) => void;
}) {
  const { metrics, report, frequency, pairs } = review;
  if (!metrics.length) return null;
  return (
    <section className="compare" aria-label="Rating comparisons">
      <div className="compare-head">
        <h3>How did they play for their rating?</h3>
        <span>
          Median rating {report.rating} · {speed} · {report.decisions}{" "}
          qualifying moves
        </span>
      </div>
      <div className="compare-grid">
        {metrics.map((m) => {
          const delta = +(m.actual - m.estimate).toFixed(1);
          return (
            <div key={m.name}>
              <div>
                <b>{m.name}</b>
                <span>
                  {delta > 0 ? "+" : ""}
                  {delta.toFixed(1)} pts
                </span>
              </div>
              <div className="comparison-line" aria-hidden="true">
                <i style={{ width: m.actual + "%" }} />
                <u style={{ left: m.estimate + "%" }} />
              </div>
              <div>
                <b>{m.actual.toFixed(1)}%</b>
                <span>Expected {m.estimate.toFixed(1)}%</span>
              </div>
              <p>
                {m.name === "Accuracy"
                  ? "How well moves kept the player’s chances alive."
                  : m.name === "Top 3 matches"
                    ? "How often they picked one of Stockfish’s three best moves."
                    : "How often a move gave up at least a pawn’s worth of advantage. Lower is better."}
              </p>
            </div>
          );
        })}
      </div>
      <p className="estimate-note">
        White marks show ChessReview’s estimates for this rating and speed. The
        differences above are in percentage points.
      </p>
      <div className="pair-section">
        <div>
          <b>{frequency}</b>
          <p>
            {pairs.length
              ? "Both sides qualified in " +
                pairs.length +
                (pairs.length === 1 ? " game." : " games.") +
                " Select a square to replay it. Bright squares mark standouts."
              : "No games had enough moves from both sides at similar ratings."}
          </p>
        </div>
        {pairs.length > 0 && (
          <div className="pair-matrix">
            {(["player", "peer"] as const).map((side) => (
              <div key={side}>
                <span>{side === "player" ? "Player" : "Opponents"}</span>
                <div>
                  {pairs.map((g, i) => {
                    const desc =
                      "Game " +
                      (i + 1) +
                      " vs " +
                      g.opponent +
                      " · " +
                      (side === "player" ? "Player" : "Opponent") +
                      (g[side] ? " stood out" : " below standout threshold");
                    return (
                      <button
                        key={g.game}
                        title={desc}
                        aria-label={desc}
                        type="button"
                        data-hit={g[side]}
                        onClick={() => replay(g.game)}
                      >
                        <i />
                      </button>
                    );
                  })}
                </div>
                <b>
                  {pairs.filter((g) => g[side]).length} / {pairs.length}
                </b>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}

export function Sequences({
  review,
  replay,
}: {
  review: Review;
  replay: (row: Row) => void;
}) {
  const { runs, count, context } = review.card.clues;
  if (!runs.length && !review.short.length) return null;
  const tiles = (items: typeof runs) => (
    <div className="seq-tiles">
      {items.map(({ first, last, moves, matches, loss }) => (
        <div key={first.game}>
          <button
            className="seq-link"
            type="button"
            onClick={() => replay(first)}
          >
            <b>vs {first.opponent}</b>
            <span>Replay ↗</span>
          </button>
          <div className="seq-strip">
            {moves.map((r) => {
              const label = `Replay ${r.move} vs ${r.opponent} · ${r.match ? "Engine first choice" : (r.loss / 100).toFixed(2) + " pawns lost"}`;
              return (
                <button
                  key={r.fen}
                  type="button"
                  title={label}
                  aria-label={label}
                  onClick={() => replay(r)}
                  data-match={r.match}
                >
                  <i />
                </button>
              );
            })}
          </div>
          <span>
            {first.move} – {last.move}
          </span>
          <p>
            {matches}/8 top moves · {(loss / 100).toFixed(2)} pawns lost per
            move
          </p>
        </div>
      ))}
    </div>
  );
  return (
    <section className="compare sequences" aria-label="Games to replay">
      {runs.length > 0 && (
        <>
          <div className="compare-head">
            <h3>
              Precise stretches in {runs.length} of {count}{" "}
              {count === 1 ? "game" : "games"}
            </h3>
            <span>Select a block to replay a move</span>
          </div>
          <p>
            We looked for eight close decisions where the player gave up very
            little and matched Stockfish’s first choice at least five times.
            Bright blocks show those matches.
          </p>
          {tiles(runs.slice(0, 3))}
          {runs.length > 3 && (
            <details>
              <summary>Show {runs.length - 3} more</summary>
              {tiles(runs.slice(3))}
            </details>
          )}
          <p>
            {context || "There weren’t enough opponent moves for a comparison."}{" "}
            Even a familiar tactic can produce a run like this.
          </p>
        </>
      )}
      {review.short.length > 0 && (
        <div className="seq-short">
          <b>Short games outside the score</b>
          {review.short.map((g) => (
            <button
              key={g.first.game}
              type="button"
              onClick={() => replay(g.first)}
            >
              Replay {g.text} ↗
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
