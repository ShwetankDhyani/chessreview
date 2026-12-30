import type { Row } from "./scan";
import { maximum, type comparison } from "./comparison";
import "./comparison.css";

type Review = ReturnType<typeof comparison>;

export function Strength({ review }: { review: Review }) {
  if (!review.range) return null;
  const { score, low, high } = review.range;
  const { percent, flagged, n } = review.report;
  const band =
    score < 30
      ? { label: "Looks clean", tone: "clean" }
      : score < 55
        ? { label: "Unclear — worth watching", tone: "watch" }
        : { label: "Engine-like pattern", tone: "flag" };
  return (
    <section
      className="strength suspicion-meter"
      data-band={band.tone}
      aria-label="Suspicion index from clean to engine-like"
    >
      <div className="meter-head">
        <div>
          <strong>{score}</strong>
          <span>/100</span>
        </div>
        <em data-band={band.tone}>{band.label}</em>
      </div>
      <div
        className="meter-track"
        role="img"
        aria-label={
          score +
          " out of 100 on the clean-to-engine-like scale. " +
          band.label +
          "."
        }
      >
        <div className="meter-baseline" title="Typical honest player range (0–30)" />
        {high > low && (
          <div
            className="meter-range"
            style={{ left: low + "%", width: Math.max(2, high - low) + "%" }}
          />
        )}
        <i className="meter-pin" style={{ left: score + "%" }} />
      </div>
      <div className="meter-ends">
        <span>0 · Clean</span>
        <span>35–60 · Unclear</span>
        <span>100 · Engine-like</span>
      </div>
      <p className="meter-note">
        <b>{flagged} of {n} games ({percent}%)</b> beat their rating estimate
        {percent != null && percent < 20
          ? " — normal for honest play (50%+ is unusual)."
          : percent != null && percent < 50
            ? " — mixed; some honest runs look like this."
            : " — unusually high for one rating level."}
      </p>
      <p className="meter-disclaimer">
        Typical honest players score <b>0–30</b>. Pattern index only — not a
        probability of cheating.
      </p>
    </section>
  );
}

export function VerdictChecklist({
  review,
  speed,
}: {
  review: Review;
  speed: string;
}) {
  if (!review.range) return null;
  const { report, metrics, card, eligible } = review;
  const acc = metrics.find((m) => m.name === "Accuracy");
  const mist = metrics.find((m) => m.name === "Big mistakes");
  const accDiff = acc ? acc.actual - acc.estimate : 0;
  const mistDiff = mist ? mist.estimate - mist.actual : 0; // positive = fewer blunders than expected

  const accStatus =
    accDiff >= 10 ? "flag" : accDiff >= 5 ? "watch" : "clean";
  const mistStatus =
    mistDiff >= 8 ? "flag" : mistDiff >= 4 ? "watch" : "clean";

  const hasClockFinding = card.findings.some(
    (f) => f.key === "timing" && f.weight > 0,
  );
  const clockStatus = hasClockFinding
    ? "watch"
    : eligible.fastBest && eligible.fastBest.ratio <= 0.4 && eligible.fastBest.quick <= 4
      ? "watch"
      : "clean";
  const clockText = hasClockFinding
    ? "Unusually even or fast on best moves — worth a look."
    : eligible.clock
      ? "Thinking times look natural (nothing robotic detected)."
      : "Not enough clock data in these games.";

  const hasStreak = card.findings.some((f) => f.key === "streak");
  const streakCount = card.clues.runs.length;
  const gamePct = report.percent ?? 0;
  const gamesStatus =
    gamePct >= 75 || hasStreak
      ? "flag"
      : gamePct >= 45 || streakCount >= 3
        ? "watch"
        : "clean";

  const items = [
    {
      title: "Moves vs rating",
      badge:
        accStatus === "flag"
          ? "Much stronger"
          : accStatus === "watch"
            ? "Above typical"
            : "Normal",
      status: accStatus,
      detail: acc
        ? `${acc.actual.toFixed(1)}% accuracy (typical for ${report.rating} ${speed}: ~${acc.estimate.toFixed(0)}%)`
        : "Not enough rated moves to compare.",
    },
    {
      title: "Blunders",
      badge:
        mistStatus === "flag"
          ? "Very few"
          : mistStatus === "watch"
            ? "Fewer than usual"
            : "Normal",
      status: mistStatus,
      detail: mist
        ? `${mist.actual.toFixed(1)}% big mistakes (typical: ~${mist.estimate.toFixed(0)}%)`
        : "Not enough rated moves to compare.",
    },
    {
      title: "Clock & timing",
      badge: clockStatus === "watch" ? "Watch" : "Normal",
      status: clockStatus,
      detail: clockText,
    },
    {
      title: "Standout games & streaks",
      badge:
        gamesStatus === "flag"
          ? "Unusual"
          : gamesStatus === "watch"
            ? "Some spikes"
            : "Normal",
      status: gamesStatus,
      detail: `${report.flagged} of ${report.n} games (${gamePct}%) stood out. Under 20% is typical; 50%+ stands out.`,
    },
  ];

  return (
    <section className="plain-grid" aria-label="Plain-English summary checks">
      {items.map((item) => (
        <article key={item.title} className="plain-card" data-status={item.status}>
          <div>
            <b>{item.title}</b>
            <span data-status={item.status}>{item.badge}</span>
          </div>
          <p>{item.detail}</p>
        </article>
      ))}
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
          const isMistakes = m.name === "Big mistakes";
          const delta = +(m.actual - m.estimate).toFixed(1);
          const suspicious = isMistakes ? delta <= -4 : delta >= 5;
          const note = isMistakes
            ? delta > 2
              ? " · more mistakes (typical)"
              : delta <= -4
                ? " · fewer than usual"
                : " · on target"
            : delta >= 5
              ? " · above typical"
              : delta <= -5
                ? " · below typical"
                : " · on target";
          return (
            <div key={m.name} data-suspicious={suspicious}>
              <div>
                <b>{m.name}</b>
                <span className={suspicious ? "delta-watch" : "delta-ok"}>
                  {delta > 0 ? "+" : ""}
                  {delta.toFixed(1)} pts{note}
                </span>
              </div>
              <div className="comparison-line" aria-hidden="true">
                <i
                  className={suspicious ? "bar-watch" : ""}
                  style={{ width: Math.min(100, m.actual) + "%" }}
                />
                <u style={{ left: Math.min(100, m.estimate) + "%" }} />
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
                    : "How often a move gave up at least a pawn’s worth of advantage. Higher = more human blunders."}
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
