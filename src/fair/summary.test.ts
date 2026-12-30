import { expect, it } from "vitest";
import { summarize } from "./summary";
import { expected, playedLikeRating } from "./benchmarks";
import type { Row } from "./scan";
function row(
  game: number,
  opponent: string,
  good: boolean,
  i: number,
  rating: number | null = 1500,
): Row {
  return {
    game,
    opponent,
    peer: false,
    rank: good ? 1 : 0,
    match: good,
    loss: good ? 0 : 180,
    seconds: i,
    phase: "Middlegame",
    remaining: 60,
    rating,
    opponentRating: 1500,
    result: "Win",
    date: "2026-12-01",
    played: "e2e4",
    best: "e4",
    move: "1. e4",
    fen: "8/8/8/8/8/8/8/8 w - - 0 " + (i + 1),
    url: "",
    choices: [
      { score: 100, uci: "e2e4" },
      { score: 60, uci: "d2d4" },
      { score: 50, uci: "g1f3" },
    ],
  } as Row;
}
function game(g: number, good: boolean, moves = 24, rating: number | null = 1500) {
  return Array.from({ length: moves }, (_, i) =>
    row(g, "Opponent " + g, good, i, rating),
  );
}
const sample = (goods: boolean[]) => goods.flatMap((good, g) => game(g, good));
it("sets a fair bar per rating and time control", () => {
  // Anchored to measured baselines: honest ~1950 rapid players pool at
  // 77-79% accuracy on this engine across 30 games, so the bar must sit
  // there — not at published-platform levels (~85%).
  expect(expected(1500)).toMatchObject({ accuracy: 70, top3: 56.75 });
  expect(expected(1950, "rapid").accuracy).toBeCloseTo(77.4, 0);
  expect(expected(1500, "bullet").accuracy).toBe(66);
  expect(expected(1500, "rapid").accuracy).toBe(72);
  expect(playedLikeRating(76)).toBe(2000);
  expect(playedLikeRating(70)).toBe(1500);
});
it("requires measurable rated games at all", () => {
  expect(summarize(sample(Array(5).fill(true)).map((r) => ({ ...r, rating: null }))).level).toBe(
    "limited",
  );
  // Five games, all too short to reach ten checkable moves.
  expect(
    summarize([true, true, true, true, true].flatMap((good, g) => game(g, good, 9))).tier,
  ).toBe("limited");
});
it("gives a thin sample a labeled first read instead of nothing", () => {
  // Four qualifying games, 96 decisions: below the full bar, above a first read.
  const four = summarize(sample([true, true, true, false]));
  expect(four.tier).toBe("thin");
  expect(four.level).toBe("mixed");
  // Five qualifying games but only 100 decisions in total.
  const short = summarize(
    [true, true, true, true, true].flatMap((good, g) => game(g, good, 20)),
  );
  expect(short.tier).toBe("thin");
  expect(short.level).toBe("review");
  // Five games against one opponent never reaches a first read.
  expect(
    summarize(sample(Array(5).fill(true)).map((r) => ({ ...r, opponent: "Same" }))).tier,
  ).toBe("glimpse");
});
it("gives any single qualifying game a labeled glimpse", () => {
  const one = summarize(sample([true]));
  expect(one.tier).toBe("glimpse");
  expect(one.level).toBe("review");
  expect(one.reason).toBe("");
  const two = summarize(sample([true, false]));
  expect(two.tier).toBe("glimpse");
});
it("flags games that clear the player's own rating bar", () => {
  expect(summarize(sample([true, true, true, true, false]))).toMatchObject({
    level: "review",
    percent: 80,
    flagged: 4,
    n: 5,
    rating: 1500,
  });
  expect(summarize(sample([true, true, true, true, true])).playedLike).toBe(
    3200,
  );
  expect(summarize(sample([true, true, true, false, false]))).toMatchObject({
    level: "mixed",
    percent: 60,
  });
  expect(summarize(sample([true, false, false, false, false]))).toMatchObject({
    level: "none",
    percent: 20,
  });
  expect(summarize(sample([false, false, false, false, false]))).toMatchObject({
    level: "none",
    percent: 0,
  });
});
it("keeps short games out of the percentage", () => {
  const extra = game(7, true, 9).map((r) => ({ ...r, game: 7 }));
  expect(summarize([...sample([true, true, true, true, false]), ...extra])).toMatchObject({
    n: 5,
    percent: 80,
  });
});
