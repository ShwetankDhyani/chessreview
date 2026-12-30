import type { evidence } from "./evidence";
import { patterns } from "./patterns";
import { agreement } from "./benchmarks";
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
  const {
    report,
    spread,
    run,
    fastBest,
    own,
    zScore,
    hardVsEasy,
    pressureGap,
    shift,
    top1,
    top2,
    top3All,
    trimmedAvgAcpl,
    openingSlow,
  } = d;
  const clues = patterns(own, d.peers, d.games);
  const clockCorr = complexityClockCorrelation(own);
  const bar = report.bar;
  const findings: Finding[] = [];
  const top3 = top3All ?? agreement(own, 3) ?? 0;
  const mistakes = report.own.moves
    ? Math.round((100 * report.own.mistakes) / report.own.moves)
    : 100;

  let moveQualityRaw = 0;
  let agreementPts = 0;
  const families = new Set<string>();

  if (bar && report.measured != null && report.rating != null) {
    const speed = d.speed || "blitz";
    const accuracyDelta = Math.round(report.measured - bar.accuracy);
    const t1Delta = top1 != null ? top1 - bar.top1 : 0;
    const t2Delta = top2 != null ? top2 - bar.top2 : 0;
    const agreeDelta = Math.round(top3 - bar.top3);
    const mistakeDelta = Math.round(bar.mistakes - mistakes);
    const acplMargin =
      trimmedAvgAcpl != null ? bar.acpl - trimmedAvgAcpl : 0;

    // Top-1 / Top-2 / Top-3 agreement above the rating's honest range.
    // Essential for catching selective cheaters whose pooled accuracy gets
    // dragged down by 1-2 bad or resigned games (like NABIL280599!).
    if (t1Delta >= 5 && report.decisions >= 40) {
      const w = t1Delta >= 12 ? 3 : t1Delta >= 8 ? 2 : 1;
      agreementPts += w;
      findings.push({
        key: "top1",
        weight: w,
        text:
          "Matched Stockfish's #1 move " +
          top1!.toFixed(1) +
          "% of the time (typical: ~" +
          bar.top1.toFixed(0) +
          "% for " +
          report.rating +
          " " +
          speed +
          ")",
      });
      families.add("agreement");
    }
    if (t2Delta >= 5 && report.decisions >= 40) {
      const w = t2Delta >= 13 ? 3 : t2Delta >= 9 ? 2 : 1;
      agreementPts += w;
      findings.push({
        key: "top2",
        weight: w,
        text:
          "Matched Stockfish's top 2 moves " +
          top2!.toFixed(1) +
          "% of the time (typical: ~" +
          bar.top2.toFixed(0) +
          "%)",
      });
      families.add("agreement");
    }
    if (acplMargin >= 12 && report.decisions >= 40) {
      const w = acplMargin >= 24 ? 2 : 1;
      moveQualityRaw += w;
      findings.push({
        key: "acpl",
        weight: w,
        text:
          "Average loss (trimmed) was " +
          (trimmedAvgAcpl! / 100).toFixed(2) +
          " pawns/move vs ~" +
          (bar.acpl / 100).toFixed(2) +
          " typical",
      });
      families.add("quality");
    }

    // Primary move-quality signal: Ken Regan-inspired complexity-weighted
    // expected-loss z-score. All correlated move-quality findings keep their
    // own individual 1..3 weight for transparency, while the total contribution
    // to `grade` is capped at 4 pts so one strong stretch cannot double-count.
    if (zScore && zScore.z >= 1.5) {
      const w = zScore.z >= 3.2 ? 3 : zScore.z >= 2.2 ? 2 : 1;
      moveQualityRaw += w;
      findings.push({
        key: "zscore",
        weight: w,
        text:
          "Complexity-weighted loss " +
          zScore.observedLoss.toFixed(1) +
          "% vs " +
          zScore.expectedLoss.toFixed(1) +
          "% expected (z = +" +
          zScore.z.toFixed(1) +
          " over " +
          zScore.effectiveN.toFixed(0) +
          " weighted decisions)",
      });
      families.add("quality");
    }

    if (accuracyDelta >= 5) {
      const w = accuracyDelta >= 15 ? 3 : accuracyDelta >= 10 ? 2 : 1;
      moveQualityRaw += w;
      findings.push({
        key: "accuracy",
        weight: w,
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
      families.add("quality");
    }
    if (agreeDelta >= 5) {
      const w = agreeDelta >= 13 ? 3 : agreeDelta >= 9 ? 2 : 1;
      agreementPts += w;
      findings.push({
        key: "agreement",
        weight: w,
        text:
          "Played one of Stockfish's top three moves in " +
          top3 +
          "% of decisions, against an estimated " +
          bar.top3.toFixed(1) +
          "% at this rating (+" +
          agreeDelta +
          ")",
      });
      families.add("agreement");
    }
    if (mistakeDelta >= 4) {
      const w = mistakeDelta >= 8 ? 2 : 1;
      moveQualityRaw += w;
      findings.push({
        key: "mistakes",
        weight: w,
        text:
          "Only " +
          mistakes +
          "% of moves gave up a pawn or more, against roughly " +
          bar.mistakes.toFixed(1) +
          "% at this rating",
      });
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
    if (report.n >= 5 && accuracyDelta >= 5 && spread != null && spread <= 3) {
      findings.push({
        key: "consistency",
        weight: 1,
        text:
          "The quality held in every game — game-to-game spread just " +
          spread.toFixed(1) +
          " points",
      });
    }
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
  } else if (openingSlow?.suspicious) {
    findings.push({
      key: "timing",
      weight: hasQuality ? 2 : 1,
      text:
        "Slow, uniform opening pace (median " +
        openingSlow.median.toFixed(1) +
        "s on moves 2–6, only " +
        openingSlow.fastShare +
        "% fast moves)",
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
  // If both steady pace vs opponents AND slow copying opening fired together,
  // note the opening tell separately (up to 1 extra timing point).
  if (openingSlow?.suspicious && clues.clock?.repeated && hasQuality) {
    findings.push({
      key: "opening-pace",
      weight: 1,
      text:
        "Even opening moves (2–6) took a median " +
        openingSlow.median.toFixed(1) +
        "s (only " +
        openingSlow.fastShare +
        "% played under 1.5s)",
    });
  }

  // Time-pressure resilience (classic engine tell when paired with quality).
  if (
    moveQualityRaw >= 2 &&
    pressureGap &&
    pressureGap.pressureLoss <= pressureGap.normalLoss + 0.5
  ) {
    findings.push({
      key: "pressure",
      weight: 1,
      text:
        "Accuracy did not drop under 30s (" +
        pressureGap.pressureLoss.toFixed(1) +
        "% loss vs " +
        pressureGap.normalLoss.toFixed(1) +
        "% above 30s)",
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
        " games cleared the rating bar on their own",
    });
    families.add("games");
  } else if (clues.repeated >= 3) {
    findings.push({
      key: "games",
      weight: 1,
      text: `Against ${clues.repeated} different opponents, a game above the rating estimate also contained a precise stretch`,
    });
    families.add("games");
  }

  // Cap correlated move-quality findings (zscore + accuracy + mistakes + acpl)
  // at 4 pts total, and agreement (top1 + top2 + top3) at 4 pts total so no
  // single metric double-counts into a false positive — while a player beating
  // Top-1, Top-2, AND Top-3 together still lights up clearly.
  const QUALITY_KEYS = new Set(["zscore", "accuracy", "mistakes", "acpl"]);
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
  void agreementPts;
  const independentCount = families.size;
  const strongZ = (zScore?.z ?? 0) >= 4.0;
  const meetsReview =
    (grade >= 6 && independentCount >= 2) ||
    ((zScore?.z ?? 0) >= 3.5 && grade >= 5) ||
    (strongZ && report.n >= 5);

  const headline =
    !hasQuality && clues.clock?.repeated
      ? "Steadier clock than opponents, normal move quality"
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
    if (zScore) parts.push("z = " + (zScore.z >= 0 ? "+" : "") + zScore.z.toFixed(1));
    closest = " The measured play: " + parts.join(", ") + ".";
  }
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
          ? "The play cleared its rating bar across multiple independent signals and games. Only the platform can confirm what happened off the board."
          : "Several independent measures crossed our review thresholds. Only the platform can confirm what happened off the board.";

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
    clockCorr,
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
