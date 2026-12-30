import { it, expect } from "vitest";
import { checkClock } from "./clockReview";
import { positions } from "./scan";
const steady = Array(14).fill(5);
it("discards the two extreme times without masking a whole-game variation", () => {
  const times = [null, 0, ...steady.slice(2), 55];
  expect(checkClock({ times, duration: 600 })).toMatchObject({
    whole: false,
    best: { start: 2, end: 15, low: 5, high: 5 },
  });
});
it("does not join incomplete or zero-heavy windows", () => {
  for (const times of [
    [null, ...steady.slice(1)],
    [null, ...steady.slice(0, 7), null, ...steady.slice(7)],
    [null, ...Array(14).fill(0)],
  ])
    expect(checkClock({ times, duration: 600 })).toBeNull();
});
it("requires over a minute for whole-game timing and ignores the opening clock", () => {
  expect(
    checkClock({ times: [null, ...steady], duration: 60 })?.whole,
  ).toBeNull();
  expect(checkClock({ times: [null, ...steady], duration: 61 })?.whole).toBe(
    true,
  );
});
it("retains opening clock data and adds increments before filtering engine positions", () => {
  const pgn =
    '[White "Ada"]\n[Black "Bob"]\n[TimeControl "180+2"]\n[Result "1-0"]\n\n1. e4 {[%clk 0:03:00]} e5 2. Nf3 {[%clk 0:02:57]} Nc6 3. Bb5 a6 4. Ba4 Nf6 5. O-O Be7 6. Re1 b5 7. Bb3 d6 8. c3 O-O 9. h3 1-0';
  const row = positions(pgn, "Ada")[0];
  expect(row.clockTrace?.times.slice(0, 3)).toEqual([null, 5, null]);
  expect(row.clockTrace?.duration).toBe(260);
});

import { lowLossReview } from "./clockReview";
import type { Row } from "./scan";
it("uses strict speed thresholds and excludes short samples, peers and unknown speeds", () => {
  const rows = Array.from({ length: 10 }, () => ({ game: 0, loss: 15 }) as Row);
  expect(lowLossReview(rows, "rapid")?.games).toHaveLength(0);
  expect(lowLossReview(rows, "blitz")?.games).toHaveLength(1);
  expect(lowLossReview(rows.slice(1), "bullet")).toBeNull();
  expect(
    lowLossReview(
      rows.map((r) => ({ ...r, peer: true })),
      "rapid",
    ),
  ).toBeNull();
  expect(lowLossReview(rows)).toBeNull();
});

import { complexityClockCorrelation } from "./clockReview";
it("avoids false positives on calm rapid and 1s-rounded blitz clocks", () => {
  // Calm rapid human taking 8-12s/move (CV ~0.103).
  expect(
    checkClock({
      times: [null, 8, 9, 10, 11, 12, 10, 10, 9, 11, 10, 8, 12, 10, 10],
      duration: 600,
      clockStep: 1,
    })?.best,
  ).toBeNull();
  // Blitz player 5-6s on 1s rounded clock (CV ~0.091).
  expect(
    checkClock({
      times: [null, 5, 5, 6, 5, 5, 6, 5, 6, 5, 5, 6, 5, 6, 5],
      duration: 300,
      clockStep: 1,
    })?.best,
  ).toBeNull();
});
it("measures thinking-time vs complexity correlation", () => {
  const mk = (gap: number, seconds: number, isCapture = false): Row =>
    ({
      peer: false,
      seconds,
      remaining: 90,
      isCapture,
      choices: [
        { score: gap, uci: "a1a2" },
        { score: 0, uci: "b1b2" },
      ],
    }) as Row;
  // Human: longer on closer (harder) positions.
  const human = Array.from({ length: 24 }, (_, i) =>
    mk(i * 10, Math.max(1, 25 - i)),
  );
  expect(complexityClockCorrelation(human)?.rho).toBeGreaterThan(0.8);
  expect(complexityClockCorrelation(human)?.flat).toBe(false);
  // Uniform tab-switcher: constant 5s on all complexities.
  const flat = Array.from({ length: 24 }, (_, i) => mk(i * 10, 5 + (i % 2) * 0.1));
  expect(complexityClockCorrelation(flat)?.flat).toBe(true);
});
