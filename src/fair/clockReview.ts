import type { Row } from "./scan";
import { moveGap } from "./benchmarks";

// Independent implementation inspired by Lichess Statistics.scala and
// PlayerAssessment.scala, tightened for public PGN clock rounding (1s vs 0.1s).
// No Lichess code or weights bundled.
export const sourceUrl =
  "https://github.com/lichess-org/lila/blob/afb84c4aa5a4133f671e19d6849b166e9284bd32/modules/evaluation/src/main/Statistics.scala";
export type ClockTrace = {
  times: (number | null)[];
  duration: number;
  clockStep?: 0.1 | 1;
  speed?: string;
};

// Keep the same pressure rule on both sides, including opponent rows
// that deliberately omit the player's full clock trace.
export function pressureCutoff(row: Row) {
  return row.duration ? Math.min(30, row.duration / 10) : 30;
}

function variation(times: number[]) {
  const mean = times.reduce((a, b) => a + b, 0) / times.length;
  const squares = times.reduce((sum, t) => sum + (t - mean) ** 2, 0);
  return Math.sqrt(squares / (times.length - 1)) / (mean + 0.1);
}

export function checkClock({ times, duration, clockStep }: ClockTrace) {
  // The first elapsed time cannot be recovered reliably from exported clocks.
  // Keep gaps in place. Require 14 actual intervals even for whole-game checks.
  const elapsed = times.slice(1);
  if (elapsed.length < 14) return null;
  // Whole-second rounded clocks (e.g. Chess.com PGN exports) compress variance
  // artificially for calm human play (5-6s or 8-12s/move), so use tighter
  // cutoffs and require higher average thinking time when rounded to 1s.
  const rounded = clockStep !== 0.1;
  const wholeLimit = rounded ? 0.15 : 0.2;
  const windowLimit = rounded ? 0.06 : 0.1;
  const minMean = rounded ? 3.5 : 1.5;

  const complete = elapsed.every((t): t is number => t !== null);
  const wholeMean = complete
    ? elapsed.reduce((a, b) => a + b, 0) / elapsed.length
    : 0;
  const whole =
    complete &&
    duration > 60 &&
    wholeMean >= minMean &&
    elapsed.filter((t) => t === 0).length < elapsed.length / 3
      ? variation(elapsed) < wholeLimit
      : null;
  let eligible = false;
  let best: {
    start: number;
    end: number;
    low: number;
    high: number;
    cv: number;
  } | null = null;
  for (let i = 0; i + 14 <= elapsed.length; i++) {
    const part = elapsed.slice(i, i + 14);
    if (!part.every((t): t is number => t !== null)) continue;
    const middle = [...part].sort((a, b) => a - b).slice(1, -1);
    if (middle.filter((t) => t === 0).length >= 4) continue;
    const mean = middle.reduce((a, b) => a + b, 0) / middle.length;
    if (mean < minMean) continue;
    eligible = true;
    const cv = variation(middle);
    if (cv < windowLimit && (!best || cv < best.cv))
      best = {
        start: i + 2,
        end: i + 15,
        low: middle[0],
        high: middle[11],
        cv,
      };
  }
  return !eligible && whole === null ? null : { whole, best };
}

function ranks(values: number[]): number[] {
  const indexed = values.map((v, i) => ({ v, i })).sort((a, b) => a.v - b.v);
  const out = Array<number>(values.length);
  for (let i = 0; i < indexed.length;) {
    let j = i;
    while (j + 1 < indexed.length && indexed[j + 1].v === indexed[i].v) j++;
    const avg = (i + j) / 2 + 1;
    for (let k = i; k <= j; k++) out[indexed[k].i] = avg;
    i = j + 1;
  }
  return out;
}

/**
 * Spearman rank correlation between thinking time and move complexity
 * (smaller #1-#2 gap and non-capture moves = harder). Humans typically show
 * a positive correlation; uniform engine-tab switching flattens it near 0.
 */
export function complexityClockCorrelation(rows: Row[]) {
  const usable = rows.filter(
    (r) =>
      !r.peer &&
      r.seconds != null &&
      r.seconds > 0 &&
      r.remaining != null &&
      r.remaining > pressureCutoff(r) &&
      r.choices.length >= 2,
  );
  if (usable.length < 20) return null;
  const times = usable.map((r) => r.seconds!);
  const complexity = usable.map(
    (r) => 1 / (moveGap(r) + 15) + (r.isCapture ? 0 : 0.015),
  );
  const rx = ranks(times);
  const ry = ranks(complexity);
  const n = usable.length;
  const mx = rx.reduce((a, b) => a + b, 0) / n;
  const my = ry.reduce((a, b) => a + b, 0) / n;
  let num = 0,
    dx = 0,
    dy = 0;
  for (let i = 0; i < n; i++) {
    const a = rx[i] - mx;
    const b = ry[i] - my;
    num += a * b;
    dx += a * a;
    dy += b * b;
  }
  if (dx === 0 || dy === 0) return null;
  const rho = num / Math.sqrt(dx * dy);
  return {
    rho: Math.round(rho * 100) / 100,
    count: n,
    flat: rho <= 0.03,
  };
}

export function clockReview(games: { first: Row }[]) {
  const checked = games.flatMap(({ first }) => {
    const result = first.clockTrace && checkClock(first.clockTrace);
    return result ? [{ first, ...result }] : [];
  });
  const hits = checked.filter((g) => g.whole || g.best);
  const text = checked.length
    ? `Unusually even timing in ${hits.length} of ${checked.length} games with usable clocks. Rounded clocks and calm play can still trigger this — timing alone cannot establish engine use.`
    : "";
  return { hits, text, total: checked.length };
}

// Descriptive average-loss check inspired by PlayerAssessment.scala cutoffs.
// Our Stockfish 10 WASM build samples selected non-decided positions at depth 10,
// so this is descriptive only and not directly comparable to Lichess's full evals.
export function lowLossReview(rows: Row[], speed?: string) {
  const cutoff =
    speed === "bullet"
      ? 25
      : speed === "blitz"
        ? 20
        : speed === "rapid"
          ? 15
          : null;
  if (!cutoff) return null;
  const groups = new Map<number, Row[]>();
  for (const row of rows) {
    if (row.peer) continue;
    if (!groups.has(row.game)) groups.set(row.game, []);
    groups.get(row.game)!.push(row);
  }
  const samples = [...groups.values()].filter((g) => g.length >= 10);
  if (!samples.length) return null;
  const games = samples.flatMap((g) => {
    const average = g.reduce((sum, r) => sum + r.loss, 0) / g.length;
    return average < cutoff ? [{ first: g[0], average }] : [];
  });
  return {
    games,
    text: `In ${games.length} of ${samples.length} games with at least 10 checked moves, the player gave up less than ${(cutoff / 100).toFixed(2)} pawns per move on average.`,
  };
}
