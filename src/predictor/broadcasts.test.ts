import { afterEach, describe, expect, it, vi } from "vitest";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { zstdCompressSync } from "node:zlib";
import { parseGame, update } from "../../scripts/fide-games.ts";
import { playerGames, recentBroadcasts, shard, validGame } from "./broadcasts";

const date = new Date(Date.now() - 86400000)
  .toISOString()
  .slice(0, 10)
  .replaceAll("-", ".");
const sample = [
  '[Event "Open"]',
  '[UTCDate "' + date + '"]',
  '[GameURL "https://lichess.org/broadcast/open/r1/abcdefgh/TEST1234"]',
  '[WhiteFideId "1001"]',
  '[BlackFideId "1513"]',
  '[WhiteElo "2200"]',
  '[BlackElo "2250"]',
  '[Result "1-0"]',
  '[TimeControl "90+30"]',
  "",
  "1. d4 { [%clk 1:30:15] } 1... Nf6 (1... d5) 2. c4 e6 3. Nf3 d5 1-0",
].join("\n");
const game = parseGame(sample)!;
afterEach(() => vi.unstubAllGlobals());
describe("FIDE broadcast import", () => {
  it("keeps controls separate even when broadcasts mix seconds and minutes", () => {
    expect(game[2]).toBe("standard");
    expect(game[9]).toBe("d4 Nf6 c4 e6 Nf3 d5");
    const plain = sample.replace("{ [%clk 1:30:15] }", "");
    expect(parseGame(plain)).toBeNull();
    expect(parseGame(plain, "standard")?.[2]).toBe("standard");
    for (const [control, pool] of [
      ["5400+30", "standard"],
      ["15+10", "rapid"],
      ["900+10", "rapid"],
      ["3+2", "blitz"],
      ["180+2", "blitz"],
    ]) {
      expect(parseGame(plain.replace("90+30", control))?.[2]).toBe(pool);
    }
  });
  it("drops unfinished, truncated, misidentified and nonstandard games", () => {
    for (const invalid of [
      sample.slice(0, -3),
      sample.replaceAll("1-0", "*"),
      sample.replace("1513", "1001"),
      sample.replace("BlackFideId", "Black"),
      sample.replace(date, "2026.02.31"),
      '[FEN "position"]\n' + sample,
      '[Variant "Chess960"]\n' + sample,
    ])
      expect(parseGame(invalid)).toBeNull();
    expect(validGame(game, game[1] + 181 * 86400000)).toBe(false);
    expect(validGame(game, game[1] - 1)).toBe(false);
  });
  it("shares one download between players in the same shard and scores both perspectives", async () => {
    const fetch = vi.fn(async () => Response.json([game, game]));
    vi.stubGlobal("fetch", fetch);
    const [a, b] = await recentBroadcasts(
      [1001, 1513],
      new AbortController().signal,
    );
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(a.games.standard).toHaveLength(1);
    expect(a.games.standard[0]).toMatchObject({
      result: "win",
      color: "white",
      opponent: "1513",
      opponentRating: 2250,
    });
    expect(b.games.standard[0]).toMatchObject({
      result: "loss",
      color: "black",
      opponent: "1001",
      opponentRating: 2200,
    });
    expect(b.games.rapid).toEqual([]);
    expect(playerGames([game], 1002).standard).toEqual([]);
  });
  it("falls back once for both players and still returns an empty sample offline", async () => {
    const fetch = vi.fn(async (url: string) =>
      url.startsWith("/")
        ? Response.json([game])
        : new Response("", { status: 404 }),
    );
    vi.stubGlobal("fetch", fetch);
    const rows = await recentBroadcasts(
      [1001, 1002],
      new AbortController().signal,
    );
    expect(fetch).toHaveBeenCalledTimes(3);
    expect(rows[0].source).toBe("snapshot");
    expect(rows[0].games.standard).toHaveLength(1);
    expect(rows[1].games.standard).toEqual([]);
    fetch.mockRejectedValue(Error("offline"));
    expect(
      (await recentBroadcasts([1001], new AbortController().signal))[0].source,
    ).toBe("offline");
  });
  it("backfills compressed archives once and skips duplicate game IDs on refresh", async () => {
    const dir = mkdtempSync(join(tmpdir(), "fide-test-"));
    const fetch = vi.fn(async (url: string) =>
      url.endsWith(".zst")
        ? new Response(zstdCompressSync(Buffer.from(sample)))
        : Response.json({ past: { currentPageResults: [] } }),
    );
    vi.stubGlobal("fetch", fetch);
    try {
      await update(dir);
      await update(dir);
      const rows = JSON.parse(
        readFileSync(join(dir, "v1", shard(1001) + ".json"), "utf8"),
      );
      expect(rows.filter((r) => r[0] === game[0])).toEqual([game]);
      expect(fetch).toHaveBeenCalledTimes(8);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
