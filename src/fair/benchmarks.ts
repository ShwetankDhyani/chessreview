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
// Share of moves that give up at least a pawn (loss >= 100cp).
const MISTAKES: Point[] = [
  [400, 30],
  [800, 24],
  [1200, 19],
  [1600, 15],
  [2000, 12],
  [2400, 9],
  [2800, 7],
  [3200, 5],
];
// Faster games leave less time to calculate, so the fair bar per rating
// shifts with the time control the games were played at.
const SPEED_OFFSETS: Record<string, [accuracy: number, top3: number]> = {
  bullet: [-4, -5],
  blitz: [0, 0],
  rapid: [2, 4],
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
export function expected(rating: number, speed = "blitz") {
  const [da, dt] = SPEED_OFFSETS[speed] || SPEED_OFFSETS.blitz;
  return {
    accuracy: interpolate(ACCURACY, rating) + da,
    top3: interpolate(TOP3, rating) + dt,
    mistakes: interpolate(MISTAKES, rating),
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
