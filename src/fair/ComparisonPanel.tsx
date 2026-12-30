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
  const pct = (v: number) => Math.max(0, Math.min(100, ((v - min) * 100) / span));
  return (
    <div className="diag-bar" aria-hidden="true">
      <div
        className="diag-normal"
        style={{
          left: pct(low) + "%",
          width: Math.max(4, pct(high) - pct(low)) + "%",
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

export function VerdictChecklist({
  review,
  speed,
}: {
  review: Review;
  speed: string;
}) {
  if (!review.range) return null;
  const { report, card, eligible } = review;
  const bar = report.bar;
  if (!bar) return null;

  const t1 = eligible.top1 ?? 0;
  const t2 = eligible.top2 ?? 0;
  const t3 = eligible.top3All ?? 0;
  const acplVal = eligible.trimmedAvgAcpl ?? eligible.avgAcpl ?? 0;
  const accVal = eligible.perGameMeanAcc ?? report.measured ?? 0;
  const gamePct = report.percent ?? 0;

  const statusHigh = (v: number, est: number, band: number, strong: number) =>
    v >= est + strong ? "flag" : v >= est + band ? "watch" : "clean";
  const statusLow = (v: number, est: number, band: number, strong: number) =>
    v <= est - strong ? "flag" : v <= est - band ? "watch" : "clean";

  const hasClockFinding = card.findings.some(
    (f) => (f.key === "timing" || f.key === "opening-pace") && f.weight > 0,
  );
  const clockStatus: "clean" | "watch" | "flag" =
    hasClockFinding && card.clues.clock?.repeated && eligible.openingSlow?.suspicious
      ? "flag"
      : hasClockFinding
        ? "watch"
        : "clean";
  const clockValue =
    card.clues.clock?.repeated && eligible.openingSlow?.suspicious
      ? "Even & slow opening"
      : card.clues.clock?.repeated
        ? "Steadier than rivals"
        : eligible.openingSlow?.suspicious
          ? `Slow opening (${eligible.openingSlow.median.toFixed(1)}s)`
          : eligible.clock
            ? "Natural"
            : "No clocks";
  const clockHelp = card.clues.clock?.repeated
    ? `Pace varied less than opponents in ${card.clues.clock.steadier} of ${card.clues.clock.total} games.`
    : eligible.openingSlow?.suspicious
      ? `Moves 2–6 took a median ${eligible.openingSlow.median.toFixed(1)}s (only ${eligible.openingSlow.fastShare}% quick moves).`
      : "Humans think longer on hard moves and rush easy ones.";

  const spread = eligible.spread;
  const spreadStatus: "clean" | "watch" | "flag" =
    spread != null && spread <= 4 && accVal >= bar.accuracy + 4
      ? "flag"
      : spread != null && spread <= 6 && accVal >= bar.accuracy + 3
        ? "watch"
        : "clean";

  const cards: RangeCard[] = [
    {
      label: "Top engine move",
      value: `${t1.toFixed(1)}%`,
      rangeLabel: `normal: ${Math.round(bar.top1 - 5)}–${Math.round(bar.top1 + 5)}%`,
      actual: t1,
      low: bar.top1 - 5,
      high: bar.top1 + 5,
      min: 10,
      max: 75,
      status: statusHigh(t1, bar.top1, 5, 8),
      help: "How often they played Stockfish's #1 choice.",
    },
    {
      label: "Top-2 moves",
      value: `${t2.toFixed(1)}%`,
      rangeLabel: `normal: ${Math.round(bar.top2 - 5.5)}–${Math.round(bar.top2 + 5.5)}%`,
      actual: t2,
      low: bar.top2 - 5.5,
      high: bar.top2 + 5.5,
      min: 20,
      max: 88,
      status: statusHigh(t2, bar.top2, 5.5, 9),
      help: "How often their move was #1 or #2.",
    },
    {
      label: "Top-3 moves",
      value: `${t3.toFixed(1)}%`,
      rangeLabel: `normal: ${Math.round(bar.top3 - 5.5)}–${Math.round(bar.top3 + 5.5)}%`,
      actual: t3,
      low: bar.top3 - 5.5,
      high: bar.top3 + 5.5,
      min: 30,
      max: 95,
      status: statusHigh(t3, bar.top3, 5.5, 9),
      help: "How often their move was in the top three.",
    },
    {
      label: "Mistake size (trimmed)",
      value: `${(acplVal / 100).toFixed(2)} pawns`,
      rangeLabel: `typical: ~${(bar.acpl / 100).toFixed(2)} pawns`,
      actual: acplVal,
      low: Math.max(10, bar.acpl - 10),
      high: bar.acpl + 12,
      min: 0,
      max: 110,
      status: statusLow(acplVal, bar.acpl, 12, 24),
      help: "Average loss per move (drops worst 10% so 1 blunder can't hide engine play).",
    },
    {
      label: "Per-game accuracy",
      value: `${accVal.toFixed(1)}%`,
      rangeLabel: `typical for ${report.rating} ${speed}: ~${Math.round(bar.accuracy)}%`,
      actual: accVal,
      low: bar.accuracy - 4,
      high: bar.accuracy + 4,
      min: 45,
      max: 98,
      status: statusHigh(accVal, bar.accuracy, 5, 10),
      help: "Average accuracy across games (not crushed by one lost game).",
    },
    {
      label: "Move timing",
      value: clockValue,
      rangeLabel: eligible.openingSlow
        ? `opening median: ${eligible.openingSlow.median.toFixed(1)}s`
        : "clock rhythm check",
      status: clockStatus,
      help: clockHelp,
    },
    {
      label: "Consistency",
      value: spread != null ? `${spread.toFixed(1)} pts` : "—",
      rangeLabel: "typical swing: 7–14 pts",
      status: spreadStatus,
      help: "Everyone has good and bad games; tiny swing at high accuracy is unusual.",
    },
    {
      label: "Standout games",
      value: `${report.flagged} of ${report.n}`,
      rangeLabel: `${gamePct}% · normal: under 20%`,
      status: gamePct >= 50 ? "flag" : gamePct >= 25 ? "watch" : "clean",
      help: "High count catches occasional assistance even when overall averages look normal.",
    },
  ];

  return (
    <section className="diag-grid" aria-label="Diagnostic metrics with normal ranges">
      {cards.map((c) => (
        <article key={c.label} className="diag-card" data-status={c.status}>
          <div className="diag-top">
            <span>{c.label}</span>
            <em data-status={c.status}>
              {c.status === "flag"
                ? "High"
                : c.status === "watch"
                  ? "Watch"
                  : "Normal"}
            </em>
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
