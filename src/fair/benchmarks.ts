import { caps2GameAccuracy } from "../analysis/caps2Accuracy";
import { winPercentFromCp } from "../analysis/expectedPoints";
import type { Row } from "./scan";

// Rating-calibrated expectations for the verdict, measured against the
// engine this tool actually runs (the in-browser Stockfish WASM build at
// depth 10, MultiPV 3, on all non-book decisions). That engine reads lower
// and compresses the range compared with published platform statistics, so
// the tables are anchored to measured baselines instead: across 30-game
// samples, honest ~1950 rapid players pool at 77-79% accuracy and 64-70%
// top-3 agreement on this engine, while engine-assisted games land in the
// mid-80s to low-90s. They set a fair bar per rating, not a diagnosis.
type Point = [rating: number, value: number];
const ACCURACY: Point[] = [
  [400, 50],
  [800, 62],
  [1200, 67],
  [1600, 71],
  [2000, 76],
  [2400, 80],
  [2800, 84],
  [3200, 87],
];
const TOP1: Point[] = [
  [400, 18],
  [800, 24],
  [1200, 29],
  [1600, 33],
  [2000, 37],
  [2400, 43],
  [2800, 49],
  [3200, 56],
];
const TOP2: Point[] = [
  [400, 28],
  [800, 38],
  [1200, 45],
  [1600, 50],
  [2000, 55],
  [2400, 62],
  [2800, 69],
  [3200, 76],
];
const TOP3: Point[] = [
  [400, 34],
  [800, 46],
  [1200, 53],
  [1600, 58],
  [2000, 64],
  [2400, 70],
  [2800, 76],
  [3200, 82],
];
// Average pawn loss (in centipawns) on depth-10 non-decided positions.
const ACPL: Point[] = [
  [400, 105],
  [800, 86],
  [1200, 74],
  [1600, 64],
  [2000, 53],
  [2400, 42],
  [2800, 33],
  [3200, 25],
];
// Share of moves that give up at least a pawn (loss >= 100cp) on depth-10
// Stockfish 10 WASM (non-decided positions only). Real ~1820 rapid players
// typically sit around 19-24%, much higher than deep-engine published averages.
const MISTAKES: Point[] = [
  [400, 42],
  [800, 35],
  [1200, 29],
  [1600, 24],
  [2000, 19],
  [2400, 15],
  [2800, 11],
  [3200, 8],
];
// Faster games leave less time to calculate, so the fair bar per rating
// shifts with the time control (accuracy, top-3 agreement, mistake rate).
const SPEED_OFFSETS: Record<
  string,
  [accuracy: number, top3: number, mistakes: number]
> = {
  bullet: [-4, -5, 4],
  blitz: [0, 0, 0],
  rapid: [2, 2, -2],
};
const TOP_SPEED_DELTA: Record<string, [t1: number, t2: number, acpl: number]> = {
  bullet: [-3, -4, 10],
  blitz: [0, 0, 0],
  rapid: [2, 2, -4],
};
// Expected mean win-% loss per decision (0..100 scale) and per-move SD
// calibrated against rating, for Ken Regan-inspired z-scoring.
const EXPECTED_WIN_LOSS: Point[] = [
  [400, 14.0],
  [800, 10.5],
  [1200, 8.8],
  [1600, 7.2],
  [2000, 5.6],
  [2400, 4.3],
  [2800, 3.2],
  [3200, 2.4],
];
const WIN_LOSS_SPEED_OFFSETS: Record<string, number> = {
  bullet: 1.5,
  blitz: 0,
  rapid: -0.7,
};
function interpolate(table: Point[], x: number) {
  const lo = table[0][0],
    hi = table[table.length - 1][0];
  if (x <= lo) return table[0][1];
  if (x >= hi) return table[table.length - 1][1];
  for (let i = 1; i < table.length; i++)
    if (x <= table[i][0]) {
      const [x0, y0] = table[i - 1],
        [x1, y1] = table[i];
      return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
    }
  return table[table.length - 1][1];
}
function invert(table: Point[], y: number) {
  const lo = table[0][1],
    hi = table[table.length - 1][1];
  if (y <= lo) return table[0][0];
  if (y >= hi) return table[table.length - 1][0];
  for (let i = 1; i < table.length; i++)
    if (y <= table[i][1]) {
      const [x0, y0] = table[i - 1],
        [x1, y1] = table[i];
      return x0 + ((x1 - x0) * (y - y0)) / (y1 - y0);
    }
  return table[table.length - 1][0];
}
export function expected(
  rating: number,
  speed = "blitz",
  opponentRating?: number | null,
) {
  const [da, dt, dm] = SPEED_OFFSETS[speed] || SPEED_OFFSETS.blitz;
  const [d1, d2, dacpl] = TOP_SPEED_DELTA[speed] || TOP_SPEED_DELTA.blitz;
  // Conservative opponent-strength adjustment: beating a weaker opponent
  // naturally inflates accuracy and lowers blunder rate slightly.
  const diff =
    opponentRating && opponentRating > 0
      ? Math.max(-400, Math.min(400, rating - opponentRating))
      : 0;
  const oppAcc = diff * 0.006; // +2.4 pts max vs 400 Elo weaker
  const oppTop3 = diff * 0.008;
  const oppMist = -diff * 0.006;
  return {
    accuracy: Math.max(30, Math.min(98, interpolate(ACCURACY, rating) + da + oppAcc)),
    top1: Math.max(12, Math.min(80, interpolate(TOP1, rating) + d1 + diff * 0.005)),
    top2: Math.max(20, Math.min(90, interpolate(TOP2, rating) + d2 + diff * 0.007)),
    top3: Math.max(20, Math.min(96, interpolate(TOP3, rating) + dt + oppTop3)),
    acpl: Math.max(12, Math.min(130, interpolate(ACPL, rating) + dacpl - diff * 0.02)),
    mistakes: Math.max(1, Math.min(45, interpolate(MISTAKES, rating) + dm + oppMist)),
  };
}

/** Average centipawn loss, optionally trimmed (drops worst 10% so 1-2 blunders can't mask selective cheating). */
export function acpl(rows: Row[], trim = 0): number | null {
  if (!rows.length) return null;
  const sorted = rows.map((r) => r.loss).sort((a, b) => a - b);
  const cut = trim > 0 ? Math.floor(sorted.length * trim) : 0;
  const slice = cut > 0 && sorted.length - cut >= 5 ? sorted.slice(0, sorted.length - cut) : sorted;
  return Math.round(slice.reduce((a, b) => a + b, 0) / slice.length);
}

/**
 * Regan-inspired move complexity weight.
 * Trivial recaptures and obvious one-move shots (#1 - #2 >= 150cp) carry
 * little evidence of engine use; close/sharp decisions carry the most.
 */
export function moveGap(r: Row): number {
  const [first, second] = r.choices;
  if (!first || !second) return 0;
  return Math.max(0, first.score - second.score);
}

export function isTrivialMove(r: Row): boolean {
  const gap = moveGap(r);
  if (gap >= 200) return true;
  if (r.isCapture && gap >= 120) return true;
  return false;
}

export function complexityWeight(r: Row): number {
  const gap = moveGap(r);
  const absEval = Math.abs(r.choices[0]?.score ?? 0);
  if (gap >= 200) return 0.2;
  if (r.isCapture && gap >= 120) return 0.25;
  if (gap >= 120) return 0.5;
  if (gap >= 60 && !r.isCapture && !r.isCheck && absEval < 300) return 1.2;
  if (gap < 40 && absEval < 300) return 1.35;
  return 1.0;
}

/** Per-move win-% loss (0..100 scale). */
export function rowWinLoss(r: Row): number {
  const before = r.choices[0]?.score ?? 0;
  return Math.max(0, winPercentFromCp(before) - winPercentFromCp(before - r.loss));
}

export type ZScoreResult = {
  z: number;
  observedLoss: number;
  expectedLoss: number;
  effectiveN: number;
};

/**
 * Complexity-weighted expected-loss z-score (inspired by Ken Regan's IPR
 * z-score). Positive z means fewer errors than expected for this rating,
 * speed, and opponent pool.
 */
export function moveZScore(
  rows: Row[],
  rating: number | null,
  speed = "blitz",
): ZScoreResult | null {
  if (!rating || rows.length < 10) return null;
  const baseExpected =
    interpolate(EXPECTED_WIN_LOSS, rating) + (WIN_LOSS_SPEED_OFFSETS[speed] ?? 0);
  // Adjust slightly for average opponent strength differential.
  const oppDiffs = rows.flatMap((r) =>
    r.opponentRating && r.opponentRating > 0
      ? [Math.max(-400, Math.min(400, rating - r.opponentRating))]
      : [],
  );
  const avgDiff = oppDiffs.length
    ? oppDiffs.reduce((a, b) => a + b, 0) / oppDiffs.length
    : 0;
  const expectedLoss = Math.max(1.2, baseExpected - avgDiff * 0.0025);
  // Per-move SD scales roughly with expected loss (floor avoids tiny denom).
  const moveSd = Math.max(6.5, expectedLoss * 1.45);

  let wSum = 0;
  let w2Sum = 0;
  let lossSum = 0;
  for (const r of rows) {
    const w = complexityWeight(r);
    wSum += w;
    w2Sum += w * w;
    lossSum += w * rowWinLoss(r);
  }
  if (wSum <= 0) return null;
  const observedLoss = lossSum / wSum;
  // Kish effective sample size accounts for unequal complexity weights.
  const effectiveN = (wSum * wSum) / w2Sum;
  const se = moveSd / Math.sqrt(Math.max(1, effectiveN));
  const z = (expectedLoss - observedLoss) / se;
  return {
    z: Math.round(z * 100) / 100,
    observedLoss: Math.round(observedLoss * 10) / 10,
    expectedLoss: Math.round(expectedLoss * 10) / 10,
    effectiveN: Math.round(effectiveN * 10) / 10,
  };
}
// The rating whose expected accuracy best matches the measured play.
export function playedLikeRating(accuracy: number, speed = "blitz") {
  const [da] = SPEED_OFFSETS[speed] || SPEED_OFFSETS.blitz;
  return Math.round(invert(ACCURACY, accuracy - da) / 50) * 50;
}

export function accuracy(rows: Row[]) {
  if (!rows.length) return null;
  return (
    Math.round(
      10 *
        caps2GameAccuracy(
          rows.map((r) => {
            const before = r.choices[0].score;
            return (
              (winPercentFromCp(before) - winPercentFromCp(before - r.loss)) /
              100
            );
          }),
        ),
    ) / 10
  );
}

export function agreement(rows: Row[], rank: number) {
  if (!rows.length) return null;
  return (
    Math.round(
      (1000 * rows.filter((r) => r.rank > 0 && r.rank <= rank).length) /
        rows.length,
    ) / 10
  );
}
