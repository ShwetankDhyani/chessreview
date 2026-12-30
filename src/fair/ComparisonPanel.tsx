import type { Row } from "./scan";
import { maximum, type comparison } from "./comparison";
import "./comparison.css";

type Review = ReturnType<typeof comparison>;

export function Strength({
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
    <section className="strength" aria-label="Signal strength">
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
        <h3>How the moves compare</h3>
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
                <span>Estimate {m.estimate.toFixed(1)}%</span>
              </div>
            </div>
          );
        })}
      </div>
      <p className="estimate-note">
        White marks show ChessReview’s estimates. Fewer big mistakes means
        better play.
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
            <span>Bright blocks mark Stockfish’s first choice</span>
          </div>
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
