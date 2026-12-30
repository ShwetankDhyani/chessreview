import { comparison } from "./comparison";
import { expect, it } from "vitest";
import { scorecard } from "./scorecard";
import { evidence } from "./evidence";
import type { Row } from "./scan";

function row(
  game: number,
  opponent: string,
  good: boolean,
  i: number,
  rating: number | null = 1500,
  seconds = 3,
): Row {
  return {
    game,
    opponent,
    peer: false,
    rank: good ? 1 : 0,
    match: good,
    loss: good ? 0 : 180,
    seconds,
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
const sample = (goods: boolean[], seconds = 3) =>
  goods.flatMap((good, g) =>
    Array.from({ length: 24 }, (_, i) =>
      row(g, "Opponent " + g, good, i, 1500, seconds),
    ),
  );

it("states the measured numbers even when nothing fired", () => {
  const card = scorecard(evidence(sample([false, false, false, false, false])));
  expect(card.findings).toEqual([]);
  expect(card.headline).toBe("Nothing stood out");
  expect(card.level).toBe("none");
  expect(card.verdict).toContain("% vs");
  expect(card.verdict).toContain("expected");
});
it("grades weak single signals differently from strong combined ones", () => {
  const weak = scorecard(evidence(sample([true, false, false, false, false])));
  const strong = scorecard(evidence(sample([true, true, true, true, true])));
  expect(weak.findings.length).toBeLessThan(strong.findings.length);
  expect(weak.grade).toBeLessThan(strong.grade);
  expect(weak.headline).not.toBe(strong.headline);
  expect(strong.headline).toBe("Several strong signals");
  expect(strong.level).toBe("review");
  expect(strong.findings.map((f) => f.key)).toContain("accuracy");
  expect(strong.findings.map((f) => f.key)).toContain("agreement");
  expect(strong.findings.map((f) => f.key)).toContain("mistakes");
  expect(strong.findings.map((f) => f.key)).toContain("games");
});
it("reports every fired signal with its own concrete numbers", () => {
  const card = scorecard(evidence(sample([true, true, true, true, false])));
  expect(card.level).toBe("review");
  for (const finding of card.findings) {
    expect(finding.text).toMatch(/\d/);
    expect(finding.weight).toBeGreaterThanOrEqual(1);
    expect(finding.weight).toBeLessThanOrEqual(3);
  }
  const accuracy = card.findings.find((f) => f.key === "accuracy");
  expect(accuracy?.text).toContain("points above the");
});
it("labels a thin sample as a first read", () => {
  // Four games, 96 decisions: below the full bar, above a first read.
  const thin = scorecard(evidence(sample([true, true, true, false])));
  expect(thin.headline).toContain("First read");
  expect(thin.verdict).toContain("thin sample");
  const full = scorecard(evidence(sample([true, true, true, true, false])));
  expect(full.headline).not.toContain("First read");
});
it("gives one qualifying game a glimpse with the weight stated", () => {
  const card = scorecard(evidence(sample([true])));
  expect(card.headline).toBe("A first glimpse, nothing more");
  expect(card.verdict).toContain("anecdote, not a pattern");
  expect(card.verdict).toContain("1 qualifying game");
  // The findings still carry their own numbers.
  expect(card.findings.length).toBeGreaterThan(0);
  expect(card.findings.every((f) => /\d/.test(f.text))).toBe(true);
});
it("keeps timing and streak signals out of quiet reports", () => {
  const card = scorecard(evidence(sample([false, false, false, false, false])));
  expect(card.findings.map((f) => f.key)).not.toContain("streak");
  expect(card.findings.map((f) => f.key)).not.toContain("timing");
});

it("withholds the strength range when there are too few qualifying games", () => {
  for (const goods of [[], [true], [false, true]])
    expect(comparison(evidence(sample(goods))).range).toBeNull();
  const repeated = sample([true, true, true, true, true]).map((r) => ({
    ...r,
    opponent: "only",
  }));
  expect(comparison(evidence(repeated)).range).toBeNull();
});
it("shows the sensitivity to removing the game that drove the result", () => {
  const rows = sample([false, true, false, false, false]);
  const c = comparison(evidence(rows));
  expect(c.range?.influential?.game).toBe(1);
  expect(c.range?.low).toBe(0);
  expect(c.range!.high).toBeGreaterThan(0);
  expect(c.summary).toContain(c.range!.low + "–" + c.range!.high);
  expect(c.summary).toContain("1 of 5");
  expect(c.summary).toContain("Accuracy");
});
it("shows a stable score without inventing uncertainty or a review target", () => {
  const c = comparison(evidence(sample([false, false, false, false, false])));
  expect(c.range).toMatchObject({ score: 0, low: 0, high: 0 });
  expect(c.range?.influential).toBeUndefined();
  expect(c.rangeText).toContain("stayed at 0");
});
it("excludes short and unrated games from all score inputs", () => {
  const rows = sample([false, true, false, true, false]);
  const extras = sample([true, true])
    .map((r) => ({ ...r, game: r.game + 5, rating: r.game ? null : 1500 }))
    .filter((r, i) => i < 9 || r.game === 6);
  expect(comparison(evidence([...rows, ...extras])).summary).toBe(
    comparison(evidence(rows)).summary,
  );
});
it("compares both sides on the shared games only", () => {
  const rows = sample([true, false, false, false, false]);
  const other = sample([false, true])
    .map((r) => ({ ...r, peer: true }))
    .slice(0, 30);
  const c = comparison(evidence([...rows, ...other]));
  expect(c.peerLine).toContain(
    "1 shared game, the player stood out in 1 and opponents in 0",
  );
  expect(c.report.n).toBe(5);
});
