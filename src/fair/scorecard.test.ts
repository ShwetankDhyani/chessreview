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
    platform: "Chess.com",
    speed: "blitz",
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
const playerSample = (goods: boolean[], seconds = 3) =>
  goods.flatMap((good, g) =>
    Array.from({ length: 24 }, (_, i) =>
      row(g, "Opponent " + g, good, i, 1500, seconds),
    ),
  );
const sample = (goods: boolean[], seconds = 3) => {
  const own = playerSample(goods, seconds);
  return [
    ...own,
    ...own.map((r, i) => ({
      ...row(r.game, r.opponent, i % 3 === 0, i % 24),
      peer: true,
    })),
  ];
};

it("states the measured numbers even when nothing fired", () => {
  const card = scorecard(evidence(sample([false, false, false, false, false])));
  expect(card.findings).toEqual([]);
  expect(card.headline).toBe("No broad pattern stood out");
  expect(card.level).toBe("none");
  expect(card.verdict).toContain("% vs");
  expect(card.verdict).toContain("opponents");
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
  expect(card.headline).toContain("Too little");
  expect(card.verdict).toContain("four different matched opponents");
  expect(card.findings).toEqual([]);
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
  const original = comparison(evidence(rows));
  const withExtras = comparison(evidence([...rows, ...extras]));
  expect(withExtras.range).toEqual(original.range);
  expect(withExtras.card).toEqual(original.card);
  expect(withExtras.metrics).toEqual(original.metrics);
  expect(withExtras.short).toHaveLength(1);
  expect(withExtras.short[0].first.game).toBe(5);
  expect(withExtras.summary).toContain("Short game outside the score");
  expect(comparison(evidence(extras.slice(0, 7))).short).toHaveLength(0);
});
it("compares both sides on the shared games only", () => {
  const rows = sample([true, false, false, false, false]);
  const c = comparison(evidence(rows.filter((r) => !r.peer || r.game !== 4)));
  expect(c.peerLine).toContain(
    "4 shared games, the player stood out in 1 and opponents in 0",
  );
  expect(c.report.n).toBe(4);
});

it("finds short precise stretches buried in otherwise uneven games", () => {
  const rows = sample([false, false, false, false, false]).map((r, i) =>
    !r.peer && i % 24 >= 8 && i % 24 < 16
      ? { ...r, rank: 1, match: true, loss: 0 }
      : r,
  );
  const c = comparison(evidence(rows));
  expect(c.card.clues.runs).toHaveLength(5);
  expect(c.card.clues.runs[0].first).toBe(rows[8]);
  expect(c.card.clues.runs[0].last).toBe(rows[15]);
  expect(c.report.flagged).toBe(0);
  expect(c.card.findings.some((f) => f.key === "games")).toBe(false);
  expect(c.summary).toContain("Precise stretches in 5 of 5");
});

it("counts each game once, ignores forced or decided moves, and never bridges long gaps", () => {
  const rows = sample([true, true, true, true, true])
    .filter((r, i) => i % 24 < 10)
    .map((r, i) => {
      if (r.peer || i % 10 >= 3) return r;
      if (r.game === 1 || r.game === 2)
        return {
          ...r,
          choices: [
            { score: r.game === 1 ? 210 : -301, uci: "a" },
            { score: r.game === 1 ? 10 : -302, uci: "b" },
          ],
        };
      if (r.game === 3)
        return {
          ...r,
          fen: r.fen.split(" ").slice(0, 5).join(" ") + " " + ((i % 10) - 5),
        };
      return r;
    });
  const c = comparison(evidence(rows));
  expect(c.card.clues.runs.map((r) => r.first.game)).toEqual([0, 4]);
  expect(c.card.clues.count).toBe(2);
});

it("credits repeated precise standout games against distinct opponents below half the sample", () => {
  const rows = sample([
    true,
    true,
    true,
    false,
    false,
    false,
    false,
    false,
    false,
    false,
  ]);
  const c = comparison(evidence(rows));
  expect(c.card.findings.find((f) => f.key === "games")?.weight).toBe(1);
  const repeat = rows.map((r) => (r.game < 3 ? { ...r, opponent: "Same" } : r));
  expect(
    comparison(evidence(repeat)).card.findings.some((f) => f.key === "games"),
  ).toBe(false);
});

it("compares paired clock spread and recalculates it after omitting each game", () => {
  const rows = playerSample(Array(8).fill(false), 8);
  const peers = rows.map((r, i) => ({
    ...r,
    peer: true,
    seconds: i % 2 ? 16 : 3,
  }));
  const c = comparison(evidence([...rows, ...peers]));
  expect(c.card.clues.clock).toMatchObject({
    repeated: true,
    total: 8,
    steadier: 8,
  });
  expect(c.card.findings.map((f) => f.key)).toEqual(["timing"]);
  expect(c.range).toMatchObject({ low: 0, high: 6 });
  expect(c.card.clues.context).toContain("opponents in 0");
  for (const update of [
    { seconds: null },
    { seconds: 1 },
    { remaining: 30 },
    { seconds: 4 },
  ])
    expect(
      comparison(
        evidence([...rows, ...peers.map((r) => ({ ...r, ...update }))]),
      ).card.grade,
    ).toBe(0);
});

it("labels the share of standout games separately from the technical score", () => {
  const report = comparison(
    evidence(sample([true, false, false, false, false])),
  );
  expect(report.gameShare).toContain("20% of games stood out (1 of 5)");
  expect(report.summary).toContain("cannot tell us the odds");
  expect(comparison(evidence(sample([true]))).gameShare).toBe("");
});

it("discounts trivial recaptures from non-trivial streaks and caps correlated quality points", () => {
  const trivial = sample([false, false, false, false, false]).map((r, i) => ({
    ...r,
    rank: i < 12 ? 1 : 0,
    match: i < 12,
    loss: i < 12 ? 0 : 180,
    isCapture: i < 12,
    choices: [
      { score: 180, uci: "e2e4" },
      { score: 20, uci: "d2d4" },
      { score: 10, uci: "g1f3" },
    ],
  }));
  const card = scorecard(evidence(trivial));
  expect(card.findings.some((f) => f.key === "streak")).toBe(false);
  // Correlated quality findings are capped at 4 pts total even if all 4 fire.
  const strong = scorecard(evidence(sample([true, true, true, true, true])));
  expect(strong.findings.some((f) => f.key === "weightedLoss")).toBe(true);
  expect(strong.grade).toBeLessThanOrEqual(16);
});

it("detects a repeated agreement gap against the observed rapid cohort", () => {
  const mkGame = (g: number) =>
    Array.from({ length: 20 }, (_, i) => {
      const rank = i < 9 ? 1 : i < 13 ? 2 : i < 15 ? 3 : 0;
      const loss = rank === 1 ? 0 : rank === 2 ? 15 : rank === 3 ? 35 : 140;
      return {
        ...row(g, "Opp" + g, rank === 1, i, 1865, 7 + (i % 3)),
        rank,
        match: rank === 1,
        loss,
        opponentRating: 1850,
        speed: "rapid" as const,
        clockTrace: {
          times: [null, 4, 5, 4, 6, 5, ...Array(15).fill(7)],
          duration: 600,
          clockStep: 1 as const,
          speed: "rapid",
        },
      };
    });
  const own = Array.from({ length: 10 }, (_, g) => mkGame(g)).flat();
  const peers = own.map((r, i) => ({
    ...r,
    peer: true,
    seconds: i % 2 ? 18 : 2,
    rank: i % 4 === 0 ? 1 : 0,
    match: i % 4 === 0,
    loss: i % 4 === 0 ? 0 : 160,
  }));
  const c = comparison(evidence([...own, ...peers], "rapid"));
  expect(c.card.findings.map((f) => f.key)).toContain("top1");
  expect(c.card.findings.map((f) => f.key)).toContain("top2");
  expect(c.card.findings.map((f) => f.key)).toContain("agreement");
  expect(c.card.findings.map((f) => f.key)).toContain("timing");
  expect(c.range!.score).toBeGreaterThanOrEqual(45);
  expect(c.card.level).toBe("review");
});
