import { shortExamples } from "./patterns";
import { evidence } from "./evidence";
import { scorecard } from "./scorecard";

type Data = ReturnType<typeof evidence>;

// Display scale for the heuristic index. It does not encode a probability.
export const maximum = 16;
const points = (grade: number) =>
  Math.min(100, Math.round((100 * grade) / maximum));

export function comparison(data: Data) {
  const games = data.games.filter((g) => g.included);
  const ids = new Set(games.map((g) => g.game));
  const moves = data.own.filter((r) => ids.has(r.game));
  // Keep the same population for every aggregate and for the sensitivity test.
  const pairedRows = [...moves, ...data.peers.filter((r) => ids.has(r.game))];
  const eligible = evidence(
    pairedRows,
    data.speed,
    data.report.center ?? undefined,
  );
  const { report } = eligible;
  const card = scorecard(eligible);
  const score = points(card.grade);
  const scored = report.tier === "full" || report.tier === "thin";
  // Only recompute cheap summaries. No new positions or Stockfish calls.
  const variants = scored
    ? games.flatMap((g) => {
        const subset = evidence(
          pairedRows.filter((r) => r.game !== g.game),
          data.speed,
          data.report.center ?? undefined,
        );
        if (!subset.report.bar) return [];
        return [
          {
            game: g.game,
            opponent: g.opponent,
            value: points(scorecard(subset).grade),
          },
        ];
      })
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
  const { bar, actual } = report;
  const metrics =
    bar && actual
      ? (["accuracy", "top3", "mistakes"] as const).map((key, i) => ({
          name: ["Accuracy", "Top 3 matches", "Big mistakes"][i],
          actual: actual[key],
          estimate: bar[key],
          gap: bar.gap[key],
        }))
      : [];
  const paired = bar ? games : [];
  const pairs = paired.map((g) => ({
    game: g.game,
    opponent: g.opponent,
    player: g.standout,
    peer: g.peerStandout,
  }));
  const peerLine = paired.length
    ? "In " +
      paired.length +
      " shared " +
      (paired.length === 1 ? "game" : "games") +
      ", the player stood out in " +
      paired.filter((g) => g.standout).length +
      " and opponents in " +
      paired.filter((g) => g.peerStandout).length +
      "."
    : "";
  const frequency =
    bar && report.n
      ? report.flagged +
        " of " +
        report.n +
        " qualifying " +
        (report.n === 1 ? "game" : "games") +
        " stood out."
      : "";
  const rangeText = range
    ? !variants.length
      ? "Too few matches to repeat the check without one game."
      : range.low === range.high
        ? "The score stayed at " + score + " across valid one-game omissions."
        : "Range " +
          range.low +
          "–" +
          range.high +
          " across valid one-game omissions."
    : "";
  const { runs, count, context, clock } = card.clues;
  const precisionLine = runs.length
    ? `Precise stretches in ${runs.length} of ${count} eligible games. ${context}`
    : "";
  const short = shortExamples(data);
  const conclusion = !range
    ? data.report.heading
    : (report.tier === "thin" ? "Early read · " : "") +
      {
        none: "No strong pattern",
        mixed: "Unclear — worth watching",
        review: "Strong engine-like pattern",
      }[card.level];
  const gameShare = range
    ? `${report.percent}% of games stood out (${report.flagged} of ${report.n}). This measures how often the player stood out against matched opponents. It cannot tell us the odds of cheating.`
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
    bar
      ? `Compared with ${report.distinct} ${report.platform} ${report.speed} opponents rated ${report.peerLow}–${report.peerHigh} in these games. This is a local sample.`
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
