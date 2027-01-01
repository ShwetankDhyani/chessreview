import type { evidence } from "./evidence";
import { patterns } from "./patterns";

import { complexityClockCorrelation } from "./clockReview";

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
  clockCorr: ReturnType<typeof complexityClockCorrelation>;
};

export function scorecard(d: Data): Scorecard {
  const { report, spread, run, fastBest, own, hardVsEasy, pressureGap, shift } =
    d;
  const clues = patterns(own, d.peers, d.games);
  const clockCorr = complexityClockCorrelation(own);
  const bar = report.bar;
  const findings: Finding[] = [];
  const actual = report.actual;
  if (!bar || !actual) {
    return {
      level: "none",
      clues,
      clockCorr,
      grade: 0,
      findings,
      closest: "",
      headline: report.heading,
      verdict: report.reason,
    };
  }
  const { top3, mistakes } = actual;
  let moveQualityRaw = 0;
  const families = new Set<string>();
  const agreementKeys = ["top1", "top2", "top3"] as const;
  for (const [i, key] of agreementKeys.entries()) {
    const delta = actual[key] - bar[key];
    if (delta < bar.gap[key]) continue;
    findings.push({
      key: key === "top3" ? "agreement" : key,
      weight: delta >= 13 ? 3 : delta >= 9 ? 2 : 1,
      text: `Matched Stockfish’s ${i === 0 ? "first choice" : "top " + (i + 1) + " moves"} on ${actual[key].toFixed(1)}% of decisions vs ${bar[key].toFixed(1)}% for matched opponents`,
    });
    families.add("agreement");
  }
  const accuracyDelta = actual.accuracy - bar.accuracy;
  const quality = [
    {
      key: "accuracy",
      delta: accuracyDelta,
      weight: accuracyDelta >= 15 ? 3 : accuracyDelta >= 10 ? 2 : 1,
      text: `Accuracy averaged ${actual.accuracy.toFixed(1)}%, ${accuracyDelta.toFixed(1)} points above the opponent median of ${bar.accuracy.toFixed(1)}%`,
    },
    {
      key: "acpl",
      delta: bar.acpl - actual.acpl,
      weight: bar.acpl - actual.acpl >= 24 ? 2 : 1,
      text: `Trimmed loss was ${(actual.acpl / 100).toFixed(2)} pawns per move vs ${(bar.acpl / 100).toFixed(2)} for opponents`,
    },
    {
      key: "mistakes",
      delta: bar.mistakes - mistakes,
      weight: bar.mistakes - mistakes >= 8 ? 2 : 1,
      text: `Moves giving up a pawn or more averaged ${mistakes.toFixed(1)}% vs ${bar.mistakes.toFixed(1)}% for opponents`,
    },
    {
      key: "weightedLoss",
      delta: bar.weightedLoss - actual.weightedLoss,
      weight: 1,
      text: `Complexity-weighted loss averaged ${actual.weightedLoss.toFixed(1)}% vs ${bar.weightedLoss.toFixed(1)}% for opponents`,
    },
  ] as const;
  for (const { key, delta, weight, text } of quality) {
    if (delta < bar.gap[key]) continue;
    findings.push({ key, weight, text });
    moveQualityRaw += weight;
    families.add("quality");
  }
  const moveQualityWeight = Math.min(4, moveQualityRaw);
  // Selective-cheater tell: performing as well or better on hard, close
  // decisions as on simple ones (normal humans drop sharply on hard moves).
  if (
    moveQualityWeight >= 2 &&
    hardVsEasy &&
    hardVsEasy.hardLoss <= hardVsEasy.easyLoss + 0.5
  ) {
    findings.push({
      key: "complexity",
      weight: 1,
      text:
        "Error rate stayed flat on hard decisions (" +
        hardVsEasy.hardLoss.toFixed(1) +
        "% loss on " +
        hardVsEasy.hardCount +
        " close moves vs " +
        hardVsEasy.easyLoss.toFixed(1) +
        "% on " +
        hardVsEasy.easyCount +
        " simpler ones)",
    });
    families.add("complexity");
  }

  // Steady play is only remarkable when the level itself is high and we
  // have enough games for variance to be meaningful.
  if (
    report.n >= 5 &&
    accuracyDelta >= bar.gap.accuracy &&
    spread != null &&
    spread <= 3
  ) {
    findings.push({
      key: "consistency",
      weight: 1,
      text:
        "The quality held in every game — game-to-game spread just " +
        spread.toFixed(1) +
        " points",
    });
  }

  // Non-trivial consecutive engine first choices (trivial recaptures /
  // obvious one-move shots are already filtered out in evidence.ts).
  if (run && run.length >= 8) {
    findings.push({
      key: "streak",
      weight: run.length >= 14 ? 3 : run.length >= 11 ? 2 : 1,
      text:
        "Longest non-trivial streak: " +
        run.length +
        " straight engine first choices, starting with " +
        run.first.move +
        " against " +
        run.first.opponent,
    });
    families.add("streak");
  }

  // Timing signals (compound-gated like Lichess PlayerAssessment: noted
  // for context, weighted alongside move-quality or engine-agreement evidence).
  const hasQuality = families.has("quality") || families.has("agreement");
  if (fastBest && fastBest.ratio <= 0.4 && fastBest.quick <= 4) {
    findings.push({
      key: "timing",
      weight: hasQuality ? 1 : 0,
      text:
        "Big decisions took " +
        fastBest.quick.toFixed(1) +
        "s on engine matches and " +
        fastBest.slow.toFixed(1) +
        "s on everything else",
    });
    if (hasQuality) families.add("timing");
  } else if (clues.clock?.repeated) {
    findings.push({
      key: "timing",
      weight: hasQuality ? 2 : 1,
      text: clues.clock.text,
    });
    families.add("timing");
  } else if (hasQuality && clockCorr?.flat) {
    findings.push({
      key: "timing",
      weight: 1,
      text:
        "Thinking time did not increase on harder positions (rank correlation " +
        clockCorr.rho.toFixed(2) +
        " across " +
        clockCorr.count +
        " timed moves)",
    });
    families.add("timing");
  }
  if (
    moveQualityRaw >= 2 &&
    pressureGap &&
    pressureGap.pressureLoss <= pressureGap.normalLoss + 0.5
  ) {
    findings.push({
      key: "pressure",
      weight: 1,
      text:
        "Similar or smaller losses under time pressure (" +
        pressureGap.pressureLoss.toFixed(1) +
        "% loss vs " +
        pressureGap.normalLoss.toFixed(1) +
        "% with more time)",
    });
    families.add("pressure");
  }

  // Kaladin-inspired self-baseline shift within the sample.
  if (shift && shift.delta >= 8) {
    findings.push({
      key: "shift",
      weight: 1,
      text:
        "Sharp jump within this sample: older games averaged " +
        shift.olderAcc.toFixed(1) +
        "% vs " +
        shift.newerAcc.toFixed(1) +
        "% in newer games (+" +
        shift.delta.toFixed(1) +
        " pts)",
    });
    families.add("shift");
  }

  // Standout games signal: catches selective/occasional cheating even when
  // overall averages look ordinary (e.g. losing games hiding cheated wins).
  if (report.n >= 3 && report.flagged * 2 >= report.n) {
    findings.push({
      key: "games",
      weight: report.percent != null && report.percent >= 75 ? 2 : 1,
      text:
        report.flagged +
        " of " +
        report.n +
        " games stood out against matched opponents",
    });
    families.add("games");
  } else if (clues.repeated >= 3) {
    findings.push({
      key: "games",
      weight: 1,
      text: `Against ${clues.repeated} different opponents, a standout game also contained a precise stretch`,
    });
    families.add("games");
  }

  // Cap correlated move-quality findings (weightedLoss + accuracy + mistakes + acpl)
  // at 4 pts total, and agreement (top1 + top2 + top3) at 4 pts total so no
  // single metric double-counts into a false positive — while a player beating
  // Top-1, Top-2, AND Top-3 together still lights up clearly.
  const QUALITY_KEYS = new Set([
    "weightedLoss",
    "accuracy",
    "mistakes",
    "acpl",
  ]);
  const AGREE_KEYS = new Set(["top1", "top2", "agreement"]);
  const qualityPts = Math.min(
    4,
    findings
      .filter((f) => QUALITY_KEYS.has(f.key))
      .reduce((sum, f) => sum + f.weight, 0),
  );
  const agreePts = Math.min(
    4,
    findings
      .filter((f) => AGREE_KEYS.has(f.key))
      .reduce((sum, f) => sum + f.weight, 0),
  );
  const otherPts = findings
    .filter((f) => !QUALITY_KEYS.has(f.key) && !AGREE_KEYS.has(f.key))
    .reduce((sum, f) => sum + f.weight, 0);
  const grade = qualityPts + agreePts + otherPts;
  const independentCount = families.size;
  const meetsReview = grade >= 6 && independentCount >= 2 && hasQuality;

  const headline =
    !hasQuality && clues.clock?.repeated
      ? "Steadier clock than opponents, no move-quality signal"
      : grade <= 2 && clues.runs.length >= 2
        ? "Precise stretches in " + clues.runs.length + " games"
        : !findings.length
          ? report.flagged || clues.runs.length
            ? "Individual highlights, no broad pattern"
            : "No broad pattern stood out"
          : grade <= 2
            ? "Weak signals only"
            : !meetsReview
              ? "Some signals line up"
              : grade <= 7
                ? "A strong, repeated pattern"
                : "Several strong signals";

  const level: Scorecard["level"] = !findings.length
    ? "none"
    : grade <= 2 || !hasQuality
      ? "none"
      : !meetsReview
        ? "mixed"
        : "review";

  const closest = ` Accuracy averaged ${actual.accuracy.toFixed(1)}% vs ${bar.accuracy.toFixed(1)}% for opponents, top-three matches ${top3.toFixed(1)}% vs ${bar.top3.toFixed(1)}%, and big mistakes ${mistakes.toFixed(1)}% vs ${bar.mistakes.toFixed(1)}%.`;
  const verdict = !findings.length
    ? "No measure crossed our review thresholds." + closest
    : level === "none"
      ? findings[0].text +
        ". That can happen in honest play — it is not a pattern on its own."
      : level === "mixed"
        ? "What stood out: " +
          findings.map((f) => f.text).join("; ") +
          ". Good preparation, an underrated account, or a favourable run of positions can also explain it."
        : grade <= 7
          ? "Several patterns stood out against this group of opponents. Only the platform can confirm what happened off the board."
          : "Several measures crossed our review thresholds. Only the platform can confirm what happened off the board.";

  const thin = report.tier === "thin";
  const thinNote = thin
    ? "First read on a thin sample. Check more games before drawing conclusions. "
    : "";
  return {
    level,
    clues,
    clockCorr,
    grade,
    headline: thin ? "First read: " + headline : headline,
    verdict: thinNote + verdict,
    findings,
    closest,
  };
}
