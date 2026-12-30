import type { Row } from "./scan";

// Independent implementation of the statistical definitions in Lichess
// Statistics.scala and PlayerAssessment.scala. No Lichess code or weights bundled.
export const sourceUrl =
  "https://github.com/lichess-org/lila/blob/afb84c4aa5a4133f671e19d6849b166e9284bd32/modules/evaluation/src/main/Statistics.scala";
export type ClockTrace = { times: (number | null)[]; duration: number };

function variation(times: number[]) {
  const mean = times.reduce((a, b) => a + b, 0) / times.length;
  const squares = times.reduce((sum, t) => sum + (t - mean) ** 2, 0);
  return Math.sqrt(squares / (times.length - 1)) / (mean + 0.1);
}

export function checkClock({ times, duration }: ClockTrace) {
  // The first elapsed time cannot be recovered reliably from exported clocks.
  // Keep gaps in place. Require 14 actual intervals even for whole-game checks.
  const elapsed = times.slice(1);
  if (elapsed.length < 14) return null;
  const complete = elapsed.every((t): t is number => t !== null);
  const whole =
    complete &&
    duration > 60 &&
    elapsed.filter((t) => t === 0).length < elapsed.length / 3
      ? variation(elapsed) < 0.25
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
    const middle = part.sort((a, b) => a - b).slice(1, -1);
    if (middle.filter((t) => t === 0).length >= 4) continue;
    eligible = true;
    const cv = variation(middle);
    if (cv < 0.14 && (!best || cv < best.cv))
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

export function clockReview(games: { first: Row }[]) {
  const checked = games.flatMap(({ first }) => {
    const result = first.clockTrace && checkClock(first.clockTrace);
    return result ? [{ first, ...result }] : [];
  });
  const hits = checked.filter((g) => g.whole || g.best);
  const text = checked.length
    ? `Unusually even timing in ${hits.length} of ${checked.length} games with usable clocks. A steady pace alone cannot establish engine use.`
    : "";
  return { hits, text, total: checked.length };
}

// PlayerAssessment.scala uses average centipawn loss cutoffs by speed.
// Our Stockfish build samples selected positions, so this is descriptive only.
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
