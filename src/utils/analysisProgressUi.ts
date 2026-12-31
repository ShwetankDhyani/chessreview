/** Predict total review runtime from game size, depth, and learned timing history. */
export { predictReviewDurationMs as estimateAnalysisDurationMs } from "./reviewTiming";

export interface PredictedProgressInput {
  elapsedMs: number;
  predictedMs: number;
  rawPercent: number;
  prevDisplay: number;
}

export interface PredictedProgressResult {
  display: number;
  predictedMs: number;
}

/** Elapsed time estimates the ETA only. Never advance past engine work. */
export function computePredictedProgress({
  elapsedMs,
  predictedMs,
  rawPercent,
  prevDisplay,
}: PredictedProgressInput): PredictedProgressResult {
  const display = Math.min(100, Math.max(0, prevDisplay, rawPercent));
  // With no usable checkpoint the ETA expires rather than counting down
  // to "almost done" indefinitely on a slow connection.
  const measured = rawPercent >= 5 && rawPercent < 90
    ? Math.round((elapsedMs * 100) / rawPercent)
    : 0;
  return { display, predictedMs: Math.max(predictedMs, measured) };
}

/** Human-readable stage for analysis progress (matches gameReview phases). */
export function analysisStageLabel(percent: number, depth: number): string {
  const p = Math.max(0, Math.min(100, percent));
  if (p < 3) return "Starting analysis…";
  if (p < 90) return `Evaluating positions · depth ${depth}`;
  if (p < 98) return "Checking alternative moves…";
  if (p < 100) return "Grading moves…";
  return "Finishing up…";
}

/** Coarse buckets so we don't imply false precision. */
function bucketEtaSeconds(seconds: number): number {
  if (seconds < 15) return 10;
  if (seconds < 28) return 20;
  if (seconds < 45) return 30;
  if (seconds < 75) return 60;
  if (seconds < 105) return 90;
  if (seconds < 150) return 120;
  return Math.round(seconds / 60) * 60;
}

/** Rough remaining time — always framed as an estimate. */
export function formatEtaGuess(seconds: number | null): string | null {
  if (seconds === null) return null;
  if (seconds < 8) return "Almost done · estimate";
  const bucket = bucketEtaSeconds(seconds);
  if (bucket < 60) {
    return `Roughly ${bucket}s left · estimate`;
  }
  const mins = Math.round(bucket / 60);
  if (mins === 1) return "About 1 min left · estimate";
  return `About ${mins} min left · estimate`;
}

/** @deprecated use formatEtaGuess */
export function formatEtaSeconds(seconds: number | null): string | null {
  return formatEtaGuess(seconds);
}

export function remainingEtaSeconds(remainingMs: number): number | null {
  if (remainingMs < 2000) return null;
  return Math.max(1, Math.round(remainingMs / 1000));
}
