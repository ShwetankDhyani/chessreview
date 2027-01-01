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
      bullet: {
        rating: rating - 80,
        rd: 50,
        best: rating,
        games: 400,
        wins: 200,
        losses: 180,
        draws: 20,
      },
      blitz: {
        rating,
        rd: 45,
        best: rating + 40,
        games: 1200,
        wins: 610,
        losses: 530,
        draws: 60,
      },
      rapid: {
        rating: rating + 60,
        rd: 55,
        best: rating + 90,
        games: 300,
        wins: 160,
        losses: 120,
        draws: 20,
      },
    },
    games,
    profileUrl: `https://www.chess.com/member/${username}`,
    statusFlag: "ok",
  };
}

describe("predictMatch", () => {
  it("produces valid Win/Draw/Loss probabilities summing to 100%", () => {
    const a = mkPlayer(
      "Alice",
      2000,
      Array.from({ length: 25 }, (_, i) =>
        mkGame({ result: i % 2 ? "win" : "loss" }),
      ),
    );
    const b = mkPlayer(
      "Bob",
      1800,
      Array.from({ length: 25 }, (_, i) =>
        mkGame({ result: i % 2 ? "win" : "loss" }),
      ),
    );
    const pred = predictMatch(a, b, "balanced");
    expect(pred.aWin + pred.draw + pred.bWin).toBeCloseTo(100, 0);
    expect(pred.aWin).toBeGreaterThan(pred.bWin);
    expect(pred.predicted10.a).toBeGreaterThan(pred.predicted10.b);
    expect(pred.odds.a).toBeGreaterThan(1);
  });

  it("shifts probabilities meaningfully when White color is assigned", () => {
    const g = Array.from({ length: 24 }, (_, i) =>
      mkGame({
        color: i % 2 === 0 ? "white" : "black",
        result: i % 2 === 0 ? "win" : "loss",
      }),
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
        endTime:
          i < 4
            ? Date.now() - (i + 1) * 3600000
            : Date.now() - (45 + i) * 86400000,
        color: i < 4 ? "black" : "white",
        opponent: i < 4 ? "alice" : `Opp${i}`,
        result: i < 4 ? "loss" : i % 2 === 0 ? "loss" : "win",
        termination: "timeout",
      }),
    );
    const pred = predictMatch(
      mkPlayer("Alice", 1800, aGames),
      mkPlayer("Bob", 1800, bGames),
    );
    expect(pred.h2h).toEqual({ total: 4, aWins: 4, draws: 0, bWins: 0 });
    expect(pred.effectiveEloDiff).toBeGreaterThan(40);
    expect(pred.factors.some((f) => f.key === "h2h")).toBe(true);
    expect(pred.factors.some((f) => f.key === "activity")).toBe(true);
  });
});

import { form, mainLine, matchSides } from "./matchup";
import { tournamentGames, tournamentForecast, ratingTrend } from "./tournament";

describe("matchup-specific game evidence", () => {
  const games = (white: boolean, reverse = false) =>
    Array.from({ length: 32 }, (_, i) =>
      mkGame({
        endTime: Date.now() - (i + 1) * 3600000,
        color: white ? "white" : "black",
        line: (i % 2 === 0) !== reverse ? "e4 c5 Nf3 d6" : "d4 d5 c4 e6",
        openingName: "",
        result: i % 2 === 0 ? "win" : "loss",
        opponent: "opp" + i,
      }),
    );
  it("compares the actual opening sequence in the requested direction, not just ECO names", () => {
    const a = mkPlayer("Alpha", 1800, games(true));
    const b = mkPlayer("Bravo", 1800, games(false, true));
    const p = predictMatch(a, b, "a_white");
    expect(p.lines.find((l) => l.moves.includes("c5"))?.shift).toBeGreaterThan(
      0,
    );
    expect(predictMatch(a, b, "b_white").lines).toHaveLength(0);
    const seq = mainLine(
      '[Event "Example"]\n1. e4 { [%clk 0:05:00] } 1... c5 2.Nf3! d6 3. d4 cxd4 1-0',
    );
    expect(seq).toEqual(["e4", "c5", "Nf3", "d6", "d4", "cxd4"]);
  });
  it("changes the forecast for an exploitable opening while all ratings and results stay fixed", () => {
    const a = mkPlayer("Alpha", 1800, games(true));
    const b = mkPlayer(
      "Bravo",
      1800,
      games(false, true).map((g) =>
        g.line?.startsWith("d4") ? { ...g, line: "Nf3 Nf6" } : g,
      ),
    );
    const without = predictMatch(
      a,
      { ...b, games: b.games.map((g) => ({ ...g, line: "c4 e5" })) },
      "a_white",
    );
    const p = predictMatch(a, b, "a_white");
    expect(p.aWin).toBeGreaterThan(without.aWin);
    expect(predictMatch(b, a, "b_white").bWin).toBeCloseTo(p.aWin, 0);
    const reversed = predictMatch(a, b, "b_white");
    expect(predictMatch(a, b).aWin).toBeCloseTo(
      (p.aWin + reversed.aWin) / 2,
      0,
    );
  });
  it("disregards sparse lines and decays old form", () => {
    expect(
      matchSides(games(true).slice(0, 4), games(false, true), "a_white")
        .openingA,
    ).toBe(0);
    const wins = games(true).filter((g) => g.result === "win");
    expect(form(wins)).toBeGreaterThan(
      form(wins.map((g) => ({ ...g, opponentRating: 1100 })))!,
    );
    expect(form(wins.map((g) => ({ ...g, endTime: 1 })))).toBeNull();
  });
  it("restricts direct games to the chosen colors and prevents mixed platforms", () => {
    const a = mkPlayer("Alpha", 1800, [
      mkGame({ opponent: "Bravo", color: "black" }),
    ]);
    const b = mkPlayer("Bravo", 1800, []);
    expect(predictMatch(a, b, "a_white").h2h.total).toBe(0);
    expect(predictMatch(a, b, "b_white").h2h.total).toBe(1);
    expect(() => predictMatch(a, { ...b, platform: "lichess" })).toThrow(
      /same platform/,
    );
  });
  it("recognizes distinct recent playing days without treating older sessions as current", () => {
    const active = mkPlayer(
      "A",
      1800,
      games(true).map((g, i) => ({
        ...g,
        endTime: Date.now() - (i + 1) * 86400000,
      })),
    );
    const idle = mkPlayer(
      "B",
      1800,
      games(true).map((g) => ({ ...g, endTime: g.endTime - 90 * 86400000 })),
    );
    expect(
      predictMatch(active, idle).factors.find((f) => f.key === "activity")
        ?.eloShift,
    ).toBeGreaterThan(0);
  });
});

describe("tournament evidence", () => {
  const pgn =
    '[Event "Example"]\n[Date "2026.12.01"]\n[WhiteFideId "111"]\n[BlackFideId "222"]\n[WhiteElo "2200"]\n[BlackElo "2200"]\n[TimeControl "900+10"]\n[Result "1-0"]\n\n1. e4 (1. d4 d5) c5 2. Nf3 d6 1-0\n\n';
  it("matches IDs, ignores duplicate games and filters out other time controls", () => {
    const [a, b] = tournamentGames(pgn + pgn, [111, 222], "rapid");
    expect(a).toHaveLength(1);
    expect(a[0].line).toBe("e4 c5 Nf3 d6");
    expect(b[0].result).toBe("loss");
    expect(tournamentGames(pgn, [111, 222], "blitz")).toEqual([[], []]);
    expect(tournamentGames(pgn, [333, 444], "rapid")).toEqual([[], []]);
  });
  it("uses format-specific dated rating changes and ignores missing trends", () => {
    const history = {
      rapid: [2026092160, 2026122200],
      standard: [],
      blitz: [],
    };
    expect(
      ratingTrend(history, "rapid", 2200, new Date("2027-01-01"))?.shift,
    ).toBe(6);
    expect(
      ratingTrend(history, "standard", 2200, new Date("2027-01-01")),
    ).toBeNull();
    expect(
      ratingTrend(history, "rapid", 2200, new Date("2028-01-01")),
    ).toBeNull();
  });
  it("assigns either color and balances the two scenarios", () => {
    const a = {
      id: 111,
      name: "A",
      standard: 2200,
      rapid: 2200,
      blitz: null,
      title: "",
      inactive: false,
      checked: 1,
      federation: "",
    };
    const b = { ...a, id: 222, name: "B" };
    const run = (mode: "a_white" | "b_white" | "balanced") =>
      tournamentForecast([a, b], "rapid", mode, [null, null], [[], []])!.a;
    expect(run("balanced")).toBe(5);
    expect(run("a_white")).toBeGreaterThan(5);
    expect(run("b_white")).toBeLessThan(5);
  });
});

import { vi, afterEach } from "vitest";
import { fetchPlayerSnapshot } from "./fetchPlayer";
describe("archive fallback", () => {
  afterEach(() => vi.unstubAllGlobals());
  it("recovers game history by platform and speed while keeping the current profile rating", async () => {
    const row = {
      platform: "Lichess",
      speed: "blitz",
      whiteRating: 1760,
      blackRating: 1811,
      url: "https://lichess.org/12345678",
      pgn: '[White "Alice"]\n[Black "Bob"]\n[Date "2026.12.15"]\n[Result "0-1"]\n[Termination "Time forfeit"]\n\n1. e4 c5 2. Nf3 d6 0-1',
    };
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(
        Response.json({ perfs: { blitz: { rating: 1777, games: 45 } } }),
      )
      .mockResolvedValueOnce(new Response(null, { status: 404 }))
      .mockResolvedValueOnce(
        Response.json([
          row,
          { ...row, speed: "rapid" },
          { ...row, platform: "Chess.com" },
        ]),
      );
    vi.stubGlobal("fetch", fetch);
    const player = await fetchPlayerSnapshot("lichess", "Alice", "blitz");
    expect(player.currentRating).toBe(1777);
    expect(player.games).toHaveLength(1);
    expect(player.games[0]).toMatchObject({
      result: "loss",
      color: "white",
      line: "e4 c5 Nf3 d6",
      termination: "timeout",
      opponentRating: 1811,
    });
  });
  it("does not use fallback to bypass a platform rate limit", async () => {
    const fetch = vi
      .fn()
      .mockResolvedValue(new Response(null, { status: 429 }));
    vi.stubGlobal("fetch", fetch);
    await expect(
      fetchPlayerSnapshot("chesscom", "alice", "rapid"),
    ).rejects.toThrow(/rate limit/);
    expect(fetch).toHaveBeenCalledTimes(1);
  });
  it("does not substitute blitz for missing rapid ratings", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce(
          Response.json({ perfs: { blitz: { rating: 1650, games: 999 } } }),
        )
        .mockResolvedValueOnce(new Response(""))
        .mockResolvedValueOnce(Response.json([])),
    );
    await expect(
      fetchPlayerSnapshot("lichess", "alice", "rapid"),
    ).rejects.toThrow(/rapid rating/);
  });
});
