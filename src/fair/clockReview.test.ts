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
