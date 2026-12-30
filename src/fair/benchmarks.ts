import { caps2GameAccuracy } from "../analysis/caps2Accuracy";
import { winPercentFromCp } from "../analysis/expectedPoints";
import type { Row } from "./scan";

// Rating-calibrated expectations for the verdict. The tables are
// approximations drawn from published platform statistics (Chess.com CAPS
// research and Lichess accuracy distributions) for standard games with
// clocks, measured against a depth-10 Stockfish on all non-book decisions.
// They set a fair bar per rating, not a diagnosis. A player is only worth a
// closer look when they clear their own bar repeatedly, by a wide margin.
type Point = [rating: number, value: number];
const ACCURACY: Point[] = [
  [400, 52],
  [800, 64],
  [1200, 73],
  [1600, 80],
  [2000, 85],
  [2400, 89],
  [2800, 93],
  [3200, 96],
];
const TOP3: Point[] = [
  [400, 40],
  [800, 58],
  [1200, 67],
  [1600, 73],
  [2000, 79],
  [2400, 85],
  [2800, 90],
  [3200, 94],
];
// Share of moves that give up at least a pawn (loss >= 100cp).
const MISTAKES: Point[] = [
  [400, 34],
  [800, 22],
  [1200, 16],
  [1600, 11],
  [2000, 8],
  [2400, 5.5],
  [2800, 3.5],
  [3200, 2],
];
// Faster games leave less time to calculate, so the fair bar per rating
// shifts with the time control the games were played at.
const SPEED_OFFSETS: Record<string, [accuracy: number, top3: number]> = {
  bullet: [-5, -6],
  blitz: [0, 0],
  rapid: [3, 4],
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
