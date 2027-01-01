import { expect, it, vi, afterEach } from "vitest";
import {
  positions,
  stats,
  games,
  inferSpeedFromTimeControl,
  splitPgns,
  type Row,
} from "./scan";
const pgn = `[White "Ada"]
[Black "Bo"]
[WhiteElo "1600"]
[BlackElo "1650"]
[Result "1-0"]
[TimeControl "180+2"]

1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 7. Qb3 Qe7 8. Nc3 {[%clk 0:02:20]} c6 9. Bg5 {[%clk 0:02:15]} b5 1-0`;
it("filters openings, matches names and accounts for increment", () => {
  const a = positions(pgn, "ada");
  expect(a.map((r) => r.peer)).toEqual([false, true]);
  expect(a[0].seconds).toBe(7);
  expect(a[1].seconds).toBeNull();
  expect(positions(pgn.replace("1650", "1800"), "Ada")).toHaveLength(1);
  expect(positions(pgn, "someone")).toEqual([]);
  expect(positions(pgn.replaceAll("1-0", "*"), "Ada")).toEqual([]);
});
it("keeps missing clocks out of the median", () => {
  expect(stats([])).toBeNull();
  expect(
    stats([
      { match: true, loss: 0, seconds: 0 },
      { match: false, loss: 40, seconds: 4 },
      { match: true, loss: 0, seconds: null },
    ] as Row[]),
  ).toMatchObject({ rate: 67, time: "2.0s", loss: 13, low: 21, high: 94 });
});
afterEach(() => vi.unstubAllGlobals());
for (const platform of ["Chess.com", "Lichess"])
  it("caps " + platform + " imports", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify([{ pgn }, { pgn }]))),
    );
    expect(
      await games("Ada", platform, "blitz", 1, new AbortController().signal),
    ).toHaveLength(1);
  });

it("reuses an import when expanding a check and honors cancellation", async () => {
  const fetcher = vi.fn(
    async () => new Response(JSON.stringify(Array(10).fill({ pgn }))),
  );
  vi.stubGlobal("fetch", fetcher);
  const a = new AbortController();
  expect(await games("Bob", "Lichess", "rapid", 1, a.signal)).toHaveLength(1);
  expect(await games("bob", "Lichess", "rapid", 10, a.signal)).toHaveLength(10);
  expect(fetcher).toHaveBeenCalledTimes(1);
  a.abort();
  await expect(
    games("bob", "Lichess", "rapid", 10, a.signal),
  ).rejects.toThrow();
});
it("excludes known book moves beyond move eight and unrated peers", () => {
  const line = [
    "e4",
    "e5",
    "Nf3",
    "d6",
    "d4",
    "Bg4",
    "dxe5",
    "Bxf3",
    "Qxf3",
    "dxe5",
    "Bc4",
    "Nf6",
    "Qb3",
    "Qe7",
    "Nc3",
    "c6",
    "Bg5",
  ];
  expect(
    positions(pgn, "Ada", [{ eco: "C41", name: "Test", moves: line }]).map(
      (r) => r.move,
    ),
  ).toEqual(["9… b5"]);
  expect(
    positions(pgn.replace("1600", "0").replace("1650", "0"), "Ada"),
  ).toHaveLength(1);
});
it("honors a provider cooldown while allowing cached imports and the other platform", async () => {
  vi.useFakeTimers();
  try {
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(Response.json([{ pgn }]))
      .mockResolvedValueOnce(
        new Response("[]", { status: 429, headers: { "Retry-After": "35" } }),
      )
      .mockImplementation(async () => Response.json([{ pgn }]));
    vi.stubGlobal("fetch", fetcher);
    const read = (name: string, site = "Chess.com") =>
      games(name, site, "rapid", 1, new AbortController().signal);
    await read("cached");
    await expect(read("limited")).rejects.toMatchObject({
      until: Date.now() + 35000,
    });
    await expect(read("limited")).rejects.toThrow();
    expect(await read("cached")).toHaveLength(1);
    expect(await read("other", "Lichess")).toHaveLength(1);
    expect(fetcher).toHaveBeenCalledTimes(3);
    vi.advanceTimersByTime(35001);
    expect(await read("limited")).toHaveLength(1);
  } finally {
    vi.useRealTimers();
  }
});
it("infers time-control speed and splits PGNs without requiring [Event]", () => {
  expect(inferSpeedFromTimeControl("60+0")).toBe("bullet");
  expect(inferSpeedFromTimeControl("180+2")).toBe("blitz");
  expect(inferSpeedFromTimeControl("600+0")).toBe("rapid");
  expect(inferSpeedFromTimeControl("86400")).toBeNull();
  expect(inferSpeedFromTimeControl("-")).toBeNull();
  const multi = `[White "A"]\n[Black "B"]\n[Result "1-0"]\n\n1. e4 e5 1-0\n\n[White "C"]\n[Black "D"]\n[Result "0-1"]\n\n1. d4 d5 0-1`;
  expect(splitPgns(multi)).toHaveLength(2);
});

it("uses platform time boundaries and published metadata before PGN inference", () => {
  for (const [tc, chess, lichess] of [
    ["29+0", "bullet", null],
    ["30+0", "bullet", "bullet"],
    ["179", "bullet", "bullet"],
    ["180", "blitz", "blitz"],
    ["479", "blitz", "blitz"],
    ["480", "blitz", "rapid"],
    ["300+5", "blitz", "rapid"],
    ["599", "blitz", "rapid"],
    ["600", "rapid", "rapid"],
    ["1499", "rapid", "rapid"],
    ["1500", "rapid", null],
    ["1/86400", null, null],
  ] as const) {
    expect(inferSpeedFromTimeControl(tc, "Chess.com")).toBe(chess);
    expect(inferSpeedFromTimeControl(tc, "Lichess")).toBe(lichess);
  }
  expect(inferSpeedFromTimeControl("300+5")).toBeNull();
  const imported = {
    pgn,
    url: "",
    platform: "Lichess" as const,
    speed: "rapid" as const,
    whiteRating: 1820,
    blackRating: 1920,
  };
  expect(positions(pgn, "bo", [], imported).find((r) => !r.peer)).toMatchObject(
    {
      rating: 1920,
      opponentRating: 1820,
      speed: "rapid",
      platform: "Lichess",
      clockTrace: { speed: "rapid" },
    },
  );
  const withSite = (site: string) =>
    '[Site "' + site + '"]\n' + pgn.replace("180+2", "300+5");
  expect(positions(withSite("Chess.com"), "Ada")[0].speed).toBe("blitz");
  expect(
    positions(withSite("https://lichess.org/game/abcd"), "Ada")[0].speed,
  ).toBe("rapid");
  expect(
    positions(withSite("https://lichess.org.example.com"), "Ada")[0].platform,
  ).toBeUndefined();
});
