import { caps2GameAccuracy } from "../analysis/caps2Accuracy";
import { winPercentFromCp } from "../analysis/expectedPoints";
import type { Row } from "./scan";

/** Average centipawn loss, optionally dropping the largest losses. */
export function acpl(rows: Row[], trim = 0): number | null {
  if (!rows.length) return null;
  const sorted = rows.map((r) => r.loss).sort((a, b) => a - b);
  const cut = trim > 0 ? Math.floor(sorted.length * trim) : 0;
  const slice =
    cut > 0 && sorted.length - cut >= 5
      ? sorted.slice(0, sorted.length - cut)
      : sorted;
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
  return Math.max(
    0,
    winPercentFromCp(before) - winPercentFromCp(before - r.loss),
  );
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

// Compare identical measurements on the same engine and position filter.
// The providers publish game data, not population bands for these measures.
export function measures(rows: Row[]) {
  const weight = rows.reduce((sum, r) => sum + complexityWeight(r), 0);
  return {
    accuracy: accuracy(rows)!,
    top1: agreement(rows, 1)!,
    top2: agreement(rows, 2)!,
    top3: agreement(rows, 3)!,
    mistakes: (100 * rows.filter((r) => r.loss >= 100).length) / rows.length,
    acpl: acpl(rows, 0.1)!,
    weightedLoss:
      rows.reduce((sum, r) => sum + complexityWeight(r) * rowWinLoss(r), 0) /
      weight,
  };
}
type Metrics = ReturnType<typeof measures>;
export type Metric = keyof Metrics;
function collect(fn: (key: Metric) => number): Metrics {
  const keys = Object.keys(margins) as Metric[];
  return Object.fromEntries(keys.map((k) => [k, fn(k)])) as Metrics;
}
export function averageMetrics(items: Metrics[]) {
  return collect(
    (k) => items.reduce((s, item) => s + item[k], 0) / items.length,
  );
}
export function quantile(values: number[], fraction: number) {
  const sorted = [...values].sort((a, b) => a - b);
  const i = (sorted.length - 1) * fraction;
  const lower = sorted[Math.floor(i)];
  return lower + (sorted[Math.ceil(i)] - lower) * (i - Math.floor(i));
}
// These are review margins, never percentiles or probabilities. Require a
// meaningful gap AND reaching the stronger edge of this sample's middle half.
const margins: Record<Metric, number> = {
  accuracy: 5,
  top1: 5,
  top2: 5,
  top3: 5,
  mistakes: 4,
  acpl: 12,
  weightedLoss: 2,
};
export function reference(peers: Metrics[]) {
  const quartile = (p: number) =>
    collect((k) =>
      quantile(
        peers.map((x) => x[k]),
        p,
      ),
    );
  const low = quartile(0.25),
    center = quartile(0.5),
    high = quartile(0.75);
  const gap = collect((k) =>
    Math.max(
      margins[k],
      k === "mistakes" || k === "acpl" || k === "weightedLoss"
        ? center[k] - low[k]
        : high[k] - center[k],
    ),
  );
  return { ...center, low, high, gap };
}
export function standsOut(value: Metrics, bar: ReturnType<typeof reference>) {
  return (
    value.accuracy >= bar.accuracy + bar.gap.accuracy &&
    (value.top3 >= bar.top3 + bar.gap.top3 ||
      value.mistakes <= bar.mistakes - bar.gap.mistakes)
  );
}
