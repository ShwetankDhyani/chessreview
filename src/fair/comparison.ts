import { shortExamples } from "./patterns";
import { agreement, evidence } from "./evidence";
import { scorecard } from "./scorecard";
import { summarize } from "./summary";

type Data = ReturnType<typeof evidence>;

// Maxima in scorecard order: move-quality cap (z-score / accuracy / top-3 /
// mistakes = 4), complexity (1), consistency (1), non-trivial streaks (3),
// timing (1), time-pressure (1), baseline shift (1), standout games (2).
// A score is a share of rule weights, never a percentile or a probability.
export const maximum = 4 + 1 + 1 + 3 + 1 + 1 + 1 + 2;
const points = (grade: number) => Math.min(100, Math.round((100 * grade) / maximum));

export function comparison(data: Data) {
  const games = data.games.filter((g) => g.rating && g.own.moves >= 10);
  const ids = new Set(games.map((g) => g.game));
  const moves = data.own.filter((r) => ids.has(r.game));
  // Keep the same population for every aggregate and for the sensitivity test.
  const pairedRows = [...moves, ...data.peers.filter((r) => ids.has(r.game))];
  const eligible = evidence(pairedRows, data.speed);
  const { report } = eligible;
  const card = scorecard(eligible);
  const score = points(card.grade);
  const scored = report.tier === "full" || report.tier === "thin";
  // Only recompute cheap summaries. No new positions or Stockfish calls.
  const variants = scored
    ? games.map((g) => ({
        game: g.game,
        opponent: g.opponent,
        value: points(
          scorecard(
            evidence(
              pairedRows.filter((r) => r.game !== g.game),
              data.speed,
            ),
          ).grade,
        ),
      }))
    : [];
  const values = [score, ...variants.map((v) => v.value)];
  const influential = variants
    .filter((v) => v.value !== score)
    .sort((a, b) => Math.abs(b.value - score) - Math.abs(a.value - score))[0];
  const range = scored
    ? {
        score,
        low: Math.min(...values),
        high: Math.max(...values),
        influential,
      }
    : null;
  const { bar, measured, own } = report;
  const metrics =
    bar && measured !== null
      ? [
          { name: "Accuracy", actual: measured, estimate: bar.accuracy },
          {
            name: "Top 3 matches",
            actual: agreement(moves, 3)!,
            estimate: bar.top3,
          },
          {
            name: "Big mistakes",
            actual: (100 * own.mistakes) / own.moves,
            estimate: bar.mistakes,
          },
        ]
      : [];
  // Compare only games where both sides qualify. A player's rating is stored
  // on every row, including the rows representing their opponent.
  const opponents = summarize(
    data.peers.map((r) => ({ ...r, peer: false, rating: r.opponentRating })),
    data.speed,
  );
  const paired = data.games.filter(
    (g) => g.comparable && ids.has(g.game) && g.first.opponentRating,
  );
  const peerResults = new Map(opponents.games.map((g) => [g.game, g.standout]));
  const pairs = paired.map((g) => ({
    game: g.game,
    opponent: g.opponent,
    player: g.standout,
    peer: peerResults.get(g.game) ?? false,
  }));
  const peerLine = paired.length
    ? "In " +
      paired.length +
      " shared " +
      (paired.length === 1 ? "game" : "games") +
      ", the player stood out in " +
      paired.filter((g) => g.standout).length +
      " and opponents in " +
      opponents.flagged +
      "."
    : "";
  const frequency = report.n
    ? report.flagged +
      " of " +
      report.n +
      " qualifying " +
      (report.n === 1 ? "game" : "games") +
      " stood out."
    : "";
  const rangeText = range
    ? range.low === range.high
      ? "The score stayed at " + score + " when we left out each game in turn."
      : "Range " +
        range.low +
        "–" +
        range.high +
        " when we leave out one game at a time."
    : "";
  const { runs, count, context, clock } = card.clues;
  const precisionLine = runs.length
    ? `Precise stretches in ${runs.length} of ${count} eligible games. ${context}`
    : "";
  const short = shortExamples(data);
  const conclusion = !range
    ? card.headline
    : (report.tier === "thin" ? "Early read · " : "") +
      {
        none: "Little evidence of engine help",
        mixed: "Mixed evidence of engine help",
        review: "Unusual play worth reviewing",
      }[card.level];
  const gameShare = range
    ? `${report.percent}% of games stood out (${report.flagged} of ${report.n}). This measures how often the player beat their rating estimate. It cannot tell us the odds of cheating.`
    : "";
  const summary = [
    gameShare,
    peerLine,
    range
      ? "Signal strength " +
        score +
        "/100 from " +
        report.decisions +
        " moves in " +
        report.n +
        " qualifying games. " +
        rangeText +
        " This measures move patterns. It can’t establish whether someone cheated."
      : "",
    precisionLine,
    ...short.map((g) => "Short game outside the score " + g.text),
    ...runs
      .slice(0, 3)
      .map(
        (r) =>
          `vs ${r.first.opponent} from ${r.first.move} · ${r.matches}/8 first choices · ${(r.loss / 100).toFixed(2)} pawns lost per decision`,
      ),
    clock && !card.findings.some((f) => f.text === clock.text)
      ? clock.text + "."
      : "",
    !range ? frequency : "",
    report.rating
      ? "Player vs ChessReview estimates for " +
        report.rating +
        " " +
        data.speed
      : "",
    ...metrics.map(
      (m) =>
        m.name +
        " " +
        m.actual.toFixed(1) +
        "% vs " +
        m.estimate.toFixed(1) +
        "%",
    ),
  ]
    .filter(Boolean)
    .join("\n");
  return {
    conclusion,
    gameShare,
    short,
    pairs,
    card,
    range,
    rangeText,
    metrics,
    frequency,
    peerLine,
    report,
    summary,
    eligible,
  };
}
