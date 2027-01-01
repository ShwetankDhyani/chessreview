import type { Row } from "./scan";
import { maximum, type comparison } from "./comparison";
import "./comparison.css";

type Review = ReturnType<typeof comparison>;

export function Strength({ review }: { review: Review }) {
  if (!review.range) return null;
  const { score, low, high } = review.range;
  const { percent, flagged, n } = review.report;
  const band = {
    none: { label: "No strong pattern", tone: "clean" },
    mixed: { label: "Mixed signals", tone: "watch" },
    review: { label: "Worth reviewing", tone: "flag" },
  }[review.card.level];
  return (
    <section
      className="strength suspicion-meter"
      data-band={band.tone}
      aria-label="Strength of observed patterns"
    >
      <div className="meter-head">
        <div>
          <strong>{score}</strong>
          <span>/100</span>
        </div>
        <em data-band={band.tone}>Pattern strength</em>
      </div>
      <div
        className="meter-track"
        role="img"
        aria-label={
          score + " out of 100 for pattern strength. " + band.label + "."
        }
      >
        {high > low && (
          <div
            className="meter-range"
            style={{ left: low + "%", width: Math.max(2, high - low) + "%" }}
          />
        )}
        <i className="meter-pin" style={{ left: score + "%" }} />
      </div>
      <div className="meter-ends">
        <span>0 · Weaker signals</span>
        <span>100 · Stronger signals</span>
      </div>
      <p className="meter-note">
        <b>
          {flagged} of {n} games ({percent}%)
        </b>{" "}
        stood out against the matched group.
      </p>
      <p className="meter-disclaimer">
        The index measures patterns in these games. It cannot give the
        probability of cheating.
      </p>
    </section>
  );
}

type RangeCard = {
  label: string;
  value: string;
  rangeLabel: string;
  actual?: number;
  low?: number;
  high?: number;
  min?: number;
  max?: number;
  invert?: boolean;
  status: "clean" | "watch" | "flag";
  help: string;
};

function RangeBar({
  actual,
  low,
  high,
  min = 0,
  max = 100,
  status,
}: {
  actual: number;
  low: number;
  high: number;
  min?: number;
  max?: number;
  status: "clean" | "watch" | "flag";
}) {
  const span = Math.max(1, max - min);
  const pct = (v: number) =>
    Math.max(0, Math.min(100, ((v - min) * 100) / span));
  return (
    <div className="diag-bar" aria-hidden="true">
      <div
        className="diag-normal"
        style={{
          left: pct(low) + "%",
          width: Math.max(0.5, pct(high) - pct(low)) + "%",
        }}
      />
      <i
        className="diag-dot"
        data-status={status}
        style={{ left: pct(actual) + "%" }}
      />
    </div>
  );
}

export function VerdictChecklist({ review }: { review: Review }) {
  if (!review.range) return null;
  const { report, card, eligible } = review;
  const bar = report.bar;
  if (!bar) return null;

  const actual = report.actual;
  if (!actual) return null;
  const gamePct = report.percent ?? 0;
  const status = (key: string): RangeCard["status"] => {
    const weight = card.findings.find((f) => f.key === key)?.weight ?? 0;
    return weight >= 2 ? "flag" : weight ? "watch" : "clean";
  };
  const metric = (
    key: "top1" | "top2" | "top3" | "mistakes" | "accuracy" | "acpl",
    label: string,
    help: string,
  ): RangeCard => {
    const format = (v: number) =>
      key === "acpl" ? (v / 100).toFixed(2) : v.toFixed(1) + "%";
    return {
      label,
      help,
      value: format(actual[key]) + (key === "acpl" ? " pawns" : ""),
      rangeLabel: `Peers · ${format(bar.low[key])}–${format(bar.high[key])}`,
      low: bar.low[key],
      high: bar.high[key],
      actual: actual[key],
      max: key === "acpl" ? Math.max(100, bar.high.acpl, actual.acpl) : 100,
      status: status(key === "top3" ? "agreement" : key),
    };
  };
  const clockFinding = card.findings.find((f) => f.key === "timing");
  const clockValue = card.clues.clock?.repeated
    ? "Steadier than rivals"
    : eligible.clock
      ? eligible.clock.median + " median"
      : "Too few readings";
  const clockHelp =
    clockFinding?.text ??
    "Time spent thinking varies with the clock and position.";
  const spread = eligible.spread;
  const cards: RangeCard[] = [
    metric(
      "top1",
      "Top engine move",
      "How often they played Stockfish’s first choice.",
    ),
    metric(
      "top2",
      "Top-2 moves",
      "How often they picked one of the first two choices.",
    ),
    metric(
      "top3",
      "Top-3 moves",
      "How often they picked one of the first three choices.",
    ),
    metric(
      "acpl",
      "Mistake size (trimmed)",
      "Average loss after removing the worst 10% of moves in each game.",
    ),
    metric(
      "accuracy",
      "Accuracy",
      "ChessReview’s score for the checked moves. A full game review uses different positions.",
    ),
    metric(
      "mistakes",
      "Big mistakes",
      "Share of decisions that gave up at least one pawn of advantage.",
    ),
    {
      label: "Move timing",
      value: clockValue,
      rangeLabel:
        eligible.openingMedian != null
          ? `opening median: ${eligible.openingMedian.toFixed(1)}s`
          : "clock rhythm check",
      status: status("timing"),
      help: clockHelp,
    },
    {
      label: "Consistency",
      value: spread != null ? `${spread.toFixed(1)} pts` : "—",
      rangeLabel: "Game-to-game spread",
      status: status("consistency"),
      help: "Everyone has good and bad games; tiny swing at high accuracy is unusual.",
    },
    {
      label: "Standout games",
      value: `${report.flagged} of ${report.n}`,
      rangeLabel: `${gamePct}% of matched games`,
      status: status("games"),
      help: "Games with higher accuracy and either more top-three matches or fewer big mistakes.",
    },
  ];

  return (
    <section
      className="diag-grid"
      aria-label="Diagnostic metrics and matched opponent ranges"
    >
      {cards.map((c) => (
        <article key={c.label} className="diag-card" data-status={c.status}>
          <div className="diag-top">
            <span>{c.label}</span>
            {c.status !== "clean" && (
              <em data-status={c.status}>
                {c.status === "flag" ? "High" : "Watch"}
              </em>
            )}
          </div>
          <strong>{c.value}</strong>
          <small>{c.rangeLabel}</small>
          {c.actual != null && c.low != null && c.high != null && (
            <RangeBar
              actual={c.actual}
              low={c.low}
              high={c.high}
              min={c.min}
              max={c.max}
              status={c.status}
            />
          )}
          <p>{c.help}</p>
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
        <h3>How did they compare with these opponents?</h3>
        <span>
          Median rating {report.rating} · {speed} · {report.decisions}{" "}
          qualifying moves
        </span>
      </div>
      <div className="compare-grid">
        {metrics.map((m) => {
          const isMistakes = m.name === "Big mistakes";
          const delta = +(m.actual - m.estimate).toFixed(1);
          const suspicious = isMistakes
            ? m.estimate - m.actual >= m.gap
            : m.actual - m.estimate >= m.gap;
          const note =
            delta > 0
              ? " · above peers"
              : delta < 0
                ? " · below peers"
                : " · equal";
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
                <span>Peer median {m.estimate.toFixed(1)}%</span>
              </div>
              <p>
                {m.name === "Accuracy"
                  ? "How well moves kept the player’s chances alive."
                  : m.name === "Top 3 matches"
                    ? "How often they picked one of Stockfish’s three best moves."
                    : "How often a move gave up at least a pawn’s worth of advantage."}
              </p>
            </div>
          );
        })}
      </div>
      <p className="estimate-note">
        White marks show the median for matched opponents. The differences above
        are in percentage points.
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
