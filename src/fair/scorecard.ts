import type { evidence } from "./evidence";
import { patterns } from "./patterns";
import { agreement } from "./benchmarks";

type Data = ReturnType<typeof evidence>;

// One measurable thing that stood out, stated with its own numbers. Reports
// read differently because each lists only the signals that actually fired,
// with the margins that fired them.
export type Finding = { key: string; weight: number; text: string };
export type Scorecard = {
  level: "none" | "mixed" | "review";
  grade: number;
  headline: string;
  verdict: string;
  findings: Finding[];
  closest: string;
  clues: ReturnType<typeof patterns>;
};

export function scorecard(d: Data): Scorecard {
  const { report, spread, run, fastBest, own } = d;
  const clues = patterns(own, d.peers, d.games);
  const bar = report.bar;
  const findings: Finding[] = [];
  const top3 = agreement(own, 3) ?? 0;
  const mistakes = report.own.moves
    ? Math.round((100 * report.own.mistakes) / report.own.moves)
    : 100;
  if (bar && report.measured != null && report.rating != null) {
    const speed = d.speed || "blitz";
    const accuracyDelta = Math.round(report.measured - bar.accuracy);
    if (accuracyDelta >= 5)
      findings.push({
        key: "accuracy",
        weight: accuracyDelta >= 15 ? 3 : accuracyDelta >= 10 ? 2 : 1,
        text:
          "Accuracy " +
          report.measured +
          "% — " +
          accuracyDelta +
          " points above the " +
          bar.accuracy.toFixed(1) +
          "% bar for a " +
          report.rating +
          "-rated " +
          speed +
          " player",
      });
    const agreeDelta = Math.round(top3 - bar.top3);
    if (agreeDelta >= 6)
      findings.push({
        key: "agreement",
        weight: agreeDelta >= 12 ? 2 : 1,
        text:
          "Played one of Stockfish's top three moves in " +
          top3 +
          "% of decisions, against an estimated " +
          bar.top3.toFixed(1) +
          "% at this rating (+" +
          agreeDelta +
          ")",
      });
    const mistakeDelta = Math.round(bar.mistakes - mistakes);
    if (mistakeDelta >= 4)
      findings.push({
        key: "mistakes",
        weight: mistakeDelta >= 8 ? 2 : 1,
        text:
          "Only " +
          mistakes +
          "% of moves gave up a pawn or more, against roughly " +
          bar.mistakes.toFixed(1) +
          "% at this rating",
      });
    // Steady play is only remarkable when the level itself is high.
    if (accuracyDelta >= 5 && spread != null && spread <= 3)
      findings.push({
        key: "consistency",
        weight: 1,
        text:
          "The quality held in every game — game-to-game spread just " +
          spread.toFixed(1) +
          " points",
      });
  }
  // Honest samples routinely contain runs of 5-7; only longer ones carry
  // signal (calibrated against control players).
  if (run && run.length >= 8)
    findings.push({
      key: "streak",
      weight: run.length >= 14 ? 3 : run.length >= 11 ? 2 : 1,
      text:
        "Longest streak: " +
        run.length +
        " straight engine first choices, starting with " +
        run.first.move +
        " against " +
        run.first.opponent,
    });
  // Fast on the engine's move only reads as a tell when it is extreme.
  if (fastBest && fastBest.ratio <= 0.4 && fastBest.quick <= 4)
    findings.push({
      key: "timing",
      weight: 1,
      text:
        "Big decisions took " +
        fastBest.quick.toFixed(1) +
        "s on engine matches and " +
        fastBest.slow.toFixed(1) +
        "s on everything else",
    });
  else if (clues.clock?.repeated)
    findings.push({ key: "timing", weight: 1, text: clues.clock.text });
  // Count these as alternative ways to meet the same criterion, never
  // extra points for the same clock data or overlapping sequences.
  if (report.n >= 3 && report.flagged * 2 >= report.n)
    findings.push({
      key: "games",
      weight: report.percent != null && report.percent >= 80 ? 2 : 1,
      text:
        report.flagged +
        " of " +
        report.n +
        " games cleared the rating bar on their own",
    });
  else if (clues.repeated >= 3)
    findings.push({
      key: "games",
      weight: 1,
      text: `Against ${clues.repeated} different opponents, a game above the rating estimate also contained a precise stretch`,
    });
  const grade = findings.reduce((sum, f) => sum + f.weight, 0);
  const headline =
    grade <= 2 && clues.clock?.repeated && clues.runs.length >= 2
      ? "Precise stretches and a steady clock"
      : grade <= 2 && clues.clock?.repeated
        ? "A steadier pace than opponents"
        : grade <= 2 && clues.runs.length >= 2
          ? "Precise stretches in " + clues.runs.length + " games"
          : !findings.length
            ? report.flagged || clues.runs.length
              ? "Individual highlights, no broad pattern"
              : "No broad pattern stood out"
            : grade <= 2
              ? "Weak signals only"
              : grade <= 4
                ? "Some signals line up"
                : grade <= 7
                  ? "A strong, repeated pattern"
                  : "Several strong signals";
  const level = !findings.length
    ? "none"
    : grade <= 2
      ? "none"
      : grade <= 4
        ? "mixed"
        : "review";
  // When nothing fired, say which number came closest, so a quiet report is
  // still concrete.
  let closest = "";
  if (bar && report.measured != null && report.rating != null) {
    const parts = [
      "accuracy " +
        report.measured +
        "% vs " +
        bar.accuracy.toFixed(1) +
        "% expected",
      "top-3 agreement " + top3 + "% vs " + bar.top3.toFixed(1) + "%",
      mistakes +
        "% of moves lost a pawn or more vs " +
        bar.mistakes.toFixed(1) +
        "%",
    ];
    closest = " The measured play: " + parts.join(", ") + ".";
  }
  const verdict = !findings.length
    ? "No measure crossed our review thresholds." + closest
    : grade <= 2
      ? findings[0].text +
        ". That can happen in honest play — it is not a pattern on its own."
      : grade <= 4
        ? "What stood out: " +
          findings.map((f) => f.text).join("; ") +
          ". Good preparation or a favourable run of positions can also explain it."
        : grade <= 7
          ? "The play cleared its rating bar on several measures at once, across games. Only the platform can confirm what happened off the board."
          : "Several measures crossed our review thresholds. Only the platform can confirm what happened off the board.";
  // A thin sample still gets a read, labeled as one. A glimpse — one or two
  // qualifying games — gets the numbers with the weight stated plainly:
  // an anecdote, not a pattern.
  const thin = report.tier === "thin";
  const glimpse = report.tier === "glimpse";
  const thinNote = thin
    ? "First read on a thin sample (" +
      report.n +
      " games, " +
      report.decisions +
      " moves checked) — add more games before drawing conclusions. "
    : "";
  const glimpseNote = glimpse
    ? "Glimpse only: " +
      report.n +
      (report.n === 1 ? " qualifying game" : " qualifying games") +
      " with " +
      report.decisions +
      " moves checked. That is an anecdote, not a pattern — a single game can be brilliant or awful in ordinary play. "
    : "";
  return {
    level,
    clues,
    grade,
    headline: glimpse
      ? "A first glimpse, nothing more"
      : thin
        ? "First read: " + headline
        : headline,
    verdict: glimpse
      ? glimpseNote +
        (findings.length ? "See the individual observations below." : closest)
      : thinNote + verdict,
    findings,
    closest,
  };
}
