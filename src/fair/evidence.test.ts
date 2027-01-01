import { it, expect } from "vitest";
import { accuracy, agreement, evidence, longestRun } from "./evidence";
import { type Row } from "./scan";
import { detectSeo, faq } from "./discovery";
import { renderDetectPage } from "../../scripts/detectPage";
function move(rank: number, i: number, peer = false): Row {
  return {
    game: 0,
    platform: "Lichess",
    speed: "rapid",
    peer,
    rank,
    match: rank === 1,
    loss: rank === 1 ? 0 : 60,
    seconds: i,
    phase: "Middlegame",
    remaining: 50,
    opponent: "Alice",
    fen: "",
    url: "",
    date: "2026-12-12",
    rating: 1500,
    opponentRating: 1510,
    played: "b1c3",
    best: "Nc3",
    result: "Draw",
    move: "Nc3",
    choices: [
      { score: 55, uci: "b1c3" },
      { score: 44, uci: "b2b3" },
      { score: 35, uci: "c2c3" },
    ],
  };
}
it("keeps exact and cumulative ranks distinct and handles missing samples", () => {
  const rows = [1, 2, 3, 0].map((r, i) => move(r, i));
  expect([1, 2, 3].map((k) => agreement(rows, k))).toEqual([25, 50, 75]);
  expect(agreement([], 1)).toBeNull();
  expect(accuracy([rows[0]])).toBe(99.9); // Shared CAPS2 ceiling
  expect(accuracy(rows)).toBeLessThan(99.9);
});
it("limits the timing comparison to actual clock readings and separates time pressure", () => {
  const rows = Array.from({ length: 12 }, (_, i) => move(1, i));
  const result = evidence([
    ...rows,
    ...rows.map((r) => ({ ...r, remaining: 18, peer: false })),
    ...rows.map((r) => ({ ...r, peer: true })),
  ]);
  expect(result.close?.count).toBe(12);
  expect(result.separated).toBeNull();
  expect(result.pressure.length).toBe(12);
  expect(result.peers.length).toBe(12);
  expect(result.spread).toBeNull();
  expect(evidence(rows.map((r) => ({ ...r, seconds: null }))).clock).toBeNull();
});
it("keeps the discovery page and visible questions in sync", () => {
  const html = renderDetectPage("<!--detectHead--><!--detectQuestions-->");
  expect(html).toContain(
    'rel="canonical" href="https://www.chessreview.org' + detectSeo.path + '"',
  );
  expect(html).toContain("og:image");
  for (const [q] of faq) expect(html).toContain(q);
  expect(renderDetectPage("<title>Home</title>")).toBe("<title>Home</title>");
});

it("only links consecutive first choices within one game", () => {
  const group = [10, 11, 13, 14, 15, 16, 17, 18, 19].map((n, i) => ({
    ...move(n === 15 ? 2 : 1, i),
    fen: "8/8/8/8/8/8/8/8 w - - 0 " + n,
    game: n >= 17 ? 1 : 0,
  }));
  expect(longestRun(group.slice(0, -1))).toBeNull();
  expect(longestRun(group)).toMatchObject({
    start: 6,
    length: 3,
    first: group[6],
  });
});

it("treats the final tenth of the clock as pressure, capped at 30 seconds", () => {
  for (const [duration, threshold] of [
    [60, 6],
    [180, 18],
    [600, 30],
  ]) {
    const sample = [threshold, threshold + 1].map((remaining, i) => ({
      ...move(1, i),
      duration,
      remaining,
    }));
    const result = evidence(sample);
    expect(result.pressure).toEqual(sample.slice(0, 1));
    expect(result.normal).toEqual(sample.slice(1));
  }
});
