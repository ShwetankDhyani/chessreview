import { expect, it } from "vitest";
import { rankedPlayers } from "./playerSearch";
it.each([
  ["pragnandna", 25059530],
  ["magnas carlsun", 1503014],
  ["Carlsen Magnus", 1503014],
  ["magnus", 1503014],
  ["Pragg", 25059530],
])("finds %s", (query, id) => {
  expect(rankedPlayers(query, "standard")[0]?.id).toBe(id);
});
it("ranks namesakes by format and merges live profiles by ID", () => {
  const p = rankedPlayers("Magnus Carlsen", "standard")[0];
  const other = { ...p, id: 7, standard: 1500, blitz: 3000 };
  const live = { ...p, checked: 1 };
  expect(
    rankedPlayers("Carlsen", "standard", [other, live]).filter(
      (x) => x.id === p.id,
    ),
  ).toEqual([live]);
  expect(rankedPlayers("Carlsen", "blitz", [other, live])[0]).toBe(other);
  expect(rankedPlayers("zzzzzzzz", "rapid")).toEqual([]);
});
