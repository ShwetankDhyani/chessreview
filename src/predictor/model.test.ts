import { describe, expect, it } from "vitest";
import type { ParsedGame, PlayerSnapshot } from "./fetchPlayer";
import { predictMatch } from "./model";

function mkGame(overrides: Partial<ParsedGame> = {}): ParsedGame {
  return {
    endTime: Date.now() - 86400000,
    color: "white",
    result: "win",
    playerRating: 1800,
    opponent: "Rival",
    opponentRating: 1800,
    moves: 32,
    termination: "resign",
    openingEco: "B20",
    openingName: "Sicilian Defense",
    timeControl: "180+0",
    hasIncrement: false,
    url: "",
    ...overrides,
  };
}

function mkPlayer(
  username: string,
  rating: number,
  games: ParsedGame[],
  speed: "bullet" | "blitz" | "rapid" = "blitz",
): PlayerSnapshot {
  return {
    platform: "chesscom",
    username: username.toLowerCase(),
    displayName: username,
    avatar: null,
    title: null,
    joined: Date.now() - 365 * 86400000,
    ageDays: 365,
    speed,
    currentRating: rating,
    rd: 45,
    peakRating: rating + 40,
    totalFormatGames: 1200,
    careerWinRate: 51,
    formats: {
      bullet: { rating: rating - 80, rd: 50, best: rating, games: 400, wins: 200, losses: 180, draws: 20 },
      blitz: { rating, rd: 45, best: rating + 40, games: 1200, wins: 610, losses: 530, draws: 60 },
      rapid: { rating: rating + 60, rd: 55, best: rating + 90, games: 300, wins: 160, losses: 120, draws: 20 },
    },
    games,
    profileUrl: `https://www.chess.com/member/${username}`,
    statusFlag: "ok",
  };
}

describe("predictMatch", () => {
  it("produces valid Win/Draw/Loss probabilities summing to 100%", () => {
    const a = mkPlayer("Alice", 2000, Array.from({ length: 25 }, (_, i) => mkGame({ result: i % 2 ? "win" : "loss" })));
    const b = mkPlayer("Bob", 1800, Array.from({ length: 25 }, (_, i) => mkGame({ result: i % 2 ? "win" : "loss" })));
    const pred = predictMatch(a, b, "balanced");
    expect(pred.aWin + pred.draw + pred.bWin).toBeCloseTo(100, 0);
    expect(pred.aWin).toBeGreaterThan(pred.bWin);
    expect(pred.predicted10.a).toBeGreaterThan(pred.predicted10.b);
    expect(pred.odds.a).toBeGreaterThan(1);
  });

  it("shifts probabilities meaningfully when White color is assigned", () => {
    const g = Array.from({ length: 24 }, (_, i) =>
      mkGame({ color: i % 2 === 0 ? "white" : "black", result: i % 2 === 0 ? "win" : "loss" }),
    );
    const a = mkPlayer("Alice", 1800, g);
    const b = mkPlayer("Bob", 1800, g);
    const bal = predictMatch(a, b, "balanced");
    const aW = predictMatch(a, b, "a_white");
    const bW = predictMatch(a, b, "b_white");
    expect(aW.aWin).toBeGreaterThan(bal.aWin);
    expect(bW.bWin).toBeGreaterThan(bal.bWin);
  });

  it("detects direct head-to-head games and accounts for tilt/timeout edge", () => {
    const aGames = Array.from({ length: 24 }, (_, i) =>
      mkGame({
        url: `https://example.com/game/${i}`,
        endTime: Date.now() - (i + 1) * 3600000,
        opponent: i < 4 ? "bob" : `Opp${i}`,
        result: i < 4 ? "win" : i % 3 === 0 ? "loss" : "win",
        termination: i % 3 === 0 ? "resign" : "timeout",
      }),
    );
    const bGames = Array.from({ length: 24 }, (_, i) =>
      mkGame({
        url: `https://example.com/game/${i < 4 ? i : 100 + i}`,
        endTime: i < 4 ? Date.now() - (i + 1) * 3600000 : Date.now() - (45 + i) * 86400000,
        color: i < 4 ? "black" : "white",
        opponent: i < 4 ? "alice" : `Opp${i}`,
        result: i < 4 ? "loss" : i % 2 === 0 ? "loss" : "win",
        termination: "timeout",
      }),
    );
    const pred = predictMatch(mkPlayer("Alice", 1800, aGames), mkPlayer("Bob", 1800, bGames));
    expect(pred.h2h).toEqual({ total: 4, aWins: 4, draws: 0, bWins: 0 });
    expect(pred.effectiveEloDiff).toBeGreaterThan(40);
    expect(pred.factors.some((f) => f.key === "h2h")).toBe(true);
    expect(pred.factors.some((f) => f.key === "activity")).toBe(true);
  });
});
