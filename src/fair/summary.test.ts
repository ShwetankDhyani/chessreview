import { expect, it } from "vitest";
import { summarize } from "./summary";
import type { Row } from "./scan";
function example(gaps: number, games = 5, moves = 24) {
  const rows: Row[] = [];
  for (let game = 0; game < games; game++)
    for (const peer of [true, false])
      for (let i = 0; i < moves; i++) {
        rows.push({
          game,
          opponent: "Opponent " + game,
          peer,
          match: i < (peer || game >= gaps ? 10 : 14),
          loss: peer && i === moves - 1 ? 100 : 0,
        } as Row);
      }
  return rows;
}
it("requires enough games, moves on both sides and different opponents", () => {
  expect(summarize(example(4, 4, 36)).level).toBe("limited");
  expect(summarize(example(5, 5, 23)).level).toBe("limited");
  expect(summarize(example(5).slice(0, -1)).level).toBe("limited");
  expect(
    summarize(example(5).map((r) => ({ ...r, opponent: "Same" }))).level,
  ).toBe("limited");
  expect(summarize(example(5).filter((r) => !r.peer))).toMatchObject({
    level: "limited",
    percent: null,
  });
});
it("counts games with both signals, not just frequent engine matches", () => {
  expect(summarize(example(4))).toMatchObject({
    level: "review",
    percent: 80,
    flagged: 4,
    n: 5,
  });
  expect(summarize(example(5).map((r) => ({ ...r, loss: 0 })))).toMatchObject({
    level: "none",
    percent: 0,
  });
  expect(summarize(example(3))).toMatchObject({ level: "mixed", percent: 60 });
  expect(summarize(example(1))).toMatchObject({ level: "none", percent: 20 });
});
it("keeps excluded and short games out of the percentage", () => {
  const extra = example(1, 1, 9).map((r) => ({ ...r, game: 7 }));
  expect(summarize([...example(4), ...extra])).toMatchObject({
    n: 5,
    percent: 80,
  });
});
