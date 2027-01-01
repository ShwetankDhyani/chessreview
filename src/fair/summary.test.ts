import { expect, it } from "vitest";
import { summarize } from "./summary";
import { comparison } from "./comparison";
import { evidence } from "./evidence";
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
    platform: "Chess.com",
    speed: "blitz",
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
function game(
  g: number,
  good: boolean,
  moves = 24,
  rating: number | null = 1500,
) {
  const player = Array.from({ length: moves }, (_, i) =>
    row(g, "Opponent " + g, good, i, rating),
  );
  return [
    ...player,
    ...player.map((r, i) => ({
      ...row(g, r.opponent, i % 3 === 0, i, rating),
      peer: true,
    })),
  ];
}
const sample = (goods: boolean[]) => goods.flatMap((good, g) => game(g, good));
it("uses the actual comparison games in each site, speed and rating pool", () => {
  for (const platform of ["Chess.com", "Lichess"] as const) {
    for (const speed of ["bullet", "blitz", "rapid"] as const) {
      for (const rating of [650, 1450, 2250, 3150]) {
        const rows = sample([true, true, true, true, true]).map((r) => ({
          ...r,
          platform,
          speed,
          rating,
          opponentRating: rating + 100,
        }));
        const report = summarize(rows, speed);
        expect(report).toMatchObject({
          rating,
          platform,
          speed,
          peerLow: rating + 100,
          tier: "full",
          n: 5,
        });
        expect(report.bar?.mistakes).toBeCloseTo((100 * 16) / 24);
        const stronger = summarize(
          rows.map((r) => ({ ...r, loss: 0, rank: 1, match: true })),
        );
        expect(stronger.bar?.accuracy).toBeGreaterThan(report.bar!.accuracy);
        expect(stronger.bar?.mistakes).toBe(0);
        expect(stronger.flagged).toBe(0);
        expect(
          summarize(rows.map((r) => ({ ...r, opponentRating: rating + 151 })))
            .bar,
        ).toBeNull();
      }
    }
  }
});
it("withholds the score for mixed sites, mixed speeds, unknown sources or missing formats", () => {
  const rows = sample([true, true, true, true, true]);
  for (const change of [
    { platform: "Lichess" as const },
    { speed: "bullet" as const },
    { platform: undefined },
    { speed: undefined },
  ]) {
    const mixed = rows.map((r) => (r.game === 2 ? { ...r, ...change } : r));
    expect(comparison(evidence(mixed)).range).toBeNull();
  }
  expect(comparison(evidence(rows, "rapid")).range).toBeNull();
  expect(
    comparison(evidence(rows.map((r) => ({ ...r, seconds: null })))).range,
  ).not.toBeNull();
  expect(
    summarize(rows.map((r) => ({ ...r, provisional: true }))).bar,
  ).toBeNull();
});
it("excludes distant rating periods and gives each opponent one reference observation", () => {
  const rows = sample([true, true, true, true, true]);
  const distant = game(7, true).map((r) => ({
    ...r,
    rating: 2200,
    opponentRating: 2210,
  }));
  expect(comparison(evidence([...rows, ...distant])).range).toEqual(
    comparison(evidence(rows)).range,
  );
  const varied = rows.map((r) => (r.peer ? { ...r, loss: r.game * 50 } : r));
  const rematch = varied
    .filter((r) => r.game === 0)
    .map((r) => ({ ...r, game: 8 }));
  const ref = summarize(varied).bar!;
  expect(ref.low.acpl).toBe(50);
  expect(ref.high.acpl).toBe(150);
  expect(summarize([...varied, ...rematch]).bar).toEqual(ref);
});
it("requires measurable rated games at all", () => {
  expect(
    summarize(sample(Array(5).fill(true)).map((r) => ({ ...r, rating: null })))
      .level,
  ).toBe("limited");
  // Five games, all too short to reach ten checkable moves.
  expect(
    summarize(
      [true, true, true, true, true].flatMap((good, g) => game(g, good, 9)),
    ).tier,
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
    summarize(
      sample(Array(5).fill(true)).map((r) => ({ ...r, opponent: "Same" })),
    ).tier,
  ).toBe("glimpse");
});
it("gives any single qualifying game a labeled glimpse", () => {
  const one = summarize(sample([true]));
  expect(one.tier).toBe("glimpse");
  expect(one.level).toBe("limited");
  expect(one.reason).toContain("four different");
  const two = summarize(sample([true, false]));
  expect(two.tier).toBe("glimpse");
});
it("flags games that clear the matched opponent thresholds", () => {
  expect(summarize(sample([true, true, true, true, false]))).toMatchObject({
    level: "review",
    percent: 80,
    flagged: 4,
    n: 5,
    rating: 1500,
  });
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
  expect(
    summarize([...sample([true, true, true, true, false]), ...extra]),
  ).toMatchObject({
    n: 5,
    percent: 80,
  });
});

it("adapts the threshold to a wider opponent range even with an identical median", () => {
  const rows = sample([true, true, true, true, true]);
  const byMatch = (rates: number[]) =>
    summarize(
      rows.map((r, i) =>
        r.peer ? { ...r, loss: i % 24 < rates[r.game] ? 150 : 0 } : r,
      ),
    );
  const narrow = byMatch([10, 11, 12, 13, 14]).bar!;
  const wide = byMatch([0, 2, 12, 22, 24]).bar!;
  expect(narrow.mistakes).toBe(wide.mistakes);
  expect(wide.gap.mistakes).toBeGreaterThan(narrow.gap.mistakes);
  expect(wide.gap.accuracy).toBeGreaterThan(narrow.gap.accuracy);
});
it("does not turn a missing comparison into a zero in the sensitivity range", () => {
  const c = comparison(evidence(sample([true, true, true, true])));
  expect(c.range!.score).toBeGreaterThan(0);
  expect(c.range!.low).toBe(c.range!.score);
  expect(c.rangeText).toContain("Too few matches");
});
