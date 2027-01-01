import { afterEach, expect, it, vi } from "vitest";
import {
  statusLabel,
  accountStatus,
  accountContext,
  opponentStatus,
  playerProfile,
} from "./status";

function response(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status });
}
afterEach(() => vi.unstubAllGlobals());
it("classifies lichess and chess.com account states and caches them", async () => {
  const fetcher = vi.fn(async (url: string) => {
    const name = url.split("/").pop();
    if (url.includes("lichess.org"))
      return response(
        name === "marked"
          ? { id: "Marked", tosViolation: true }
          : name === "gone"
            ? { id: "Gone", disabled: true }
            : { id: "Fine" },
      );
    return response(
      name === "cheat"
        ? { status: "closed:fair_play_violations" }
        : name === "left"
          ? { status: "closed" }
          : { status: "basic" },
    );
  });
  vi.stubGlobal("fetch", fetcher);
  const first = await opponentStatus("Lichess", [
    "Marked",
    "gone",
    "fine",
    "bad name!",
  ]);
  expect(first.statuses).toEqual({
    marked: "fair_play",
    gone: "closed",
    fine: "ok",
  });
  expect(first.failed).toEqual([]);
  const chess = await opponentStatus("Chess.com", ["cheat", "left", "hikaru"]);
  expect(chess.statuses).toEqual({
    cheat: "fair_play",
    left: "closed",
    hikaru: "ok",
  });
  // Cached lichess answers do not hit the network again.
  await opponentStatus("Lichess", ["fine"]);
  expect(
    fetcher.mock.calls.filter(([u]) => String(u).includes("lichess")),
  ).toHaveLength(3);
});
it("keeps missing profiles unclassified and reports lookup failures", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      if (String(url).includes("lichess")) return response({}, 404);
      throw new TypeError("blocked");
    }),
  );
  const result = await opponentStatus("Lichess", ["vanished"]);
  expect(result.statuses).toEqual({});
  expect(result.failed).toEqual(["vanished"]);
  const blocked = await opponentStatus("Chess.com", ["someone"]);
  expect(blocked.statuses).toEqual({});
  expect(blocked.failed).toEqual(["someone"]);
});
it("falls back to the server proxy when the browser cannot reach the platform", async () => {
  const fetcher = vi.fn(async (url: string) => {
    if (String(url).startsWith("/api/"))
      return response({
        joined: 1000,
        games: 42,
        title: "GM",
        status: "Account closed",
      });
    throw new TypeError("blocked");
  });
  vi.stubGlobal("fetch", fetcher);
  const profile = await playerProfile("Chess.com", "someone");
  expect(profile).toEqual({
    joined: 1000,
    games: 42,
    title: "GM",
    status: "Account closed",
  });
});
it("normalizes the live profile fields for both platforms", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) =>
      String(url).includes("lichess")
        ? response({
            createdAt: 5000,
            count: { all: 7 },
            title: "LM",
            tosViolation: true,
          })
        : response({ joined: 5, title: "GM", status: "premium" }),
    ),
  );
  expect(await playerProfile("Lichess", "a")).toEqual({
    joined: 5000,
    games: 7,
    title: "LM",
    status: "Lichess marked a terms violation",
  });
  expect(await playerProfile("Chess.com", "a")).toEqual({
    joined: 5000,
    games: null,
    title: "GM",
    status: null,
  });
});

it("keeps identical handles separate and never labels an active account closed", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url) =>
      response(
        String(url).includes("lichess")
          ? { tosViolation: true }
          : { status: "basic" },
      ),
    ),
  );
  expect(await accountStatus("Chess.com", "shared")).toBe("ok");
  expect(statusLabel("Chess.com", "ok")).not.toMatch(/is closed|closed this/);
  expect(await accountStatus("Lichess", "shared")).toBe("fair_play");
  expect(statusLabel("Lichess", "fair_play")).not.toContain("closed");
});
it("retries blocked lookups through the platform proxy without treating missing profiles as closures", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url) =>
      String(url).startsWith("/")
        ? response({ blocked: "fair_play" })
        : response({}, String(url).endsWith("missing") ? 404 : 403),
    ),
  );
  expect(await accountStatus("Chess.com", "blocked")).toBe("fair_play");
  expect(await accountStatus("Chess.com", "missing")).toBeNull();
});

it("never substitutes total Lichess games or another format’s rating", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url) =>
      response(
        String(url).includes("lichess")
          ? {
              count: { all: 499, win: 350 },
              perfs: {
                blitz: { rating: 2110, games: 20 },
                rapid: { rating: 1790, games: 85 },
              },
            }
          : {
              chess_blitz: { last: { rating: 1975 } },
              chess_rapid: {
                last: { rating: 1555 },
                record: { win: 10, loss: 8, draw: 2 },
              },
            },
      ),
    ),
  );
  expect(await accountContext("Lichess", "test", "rapid")).toMatchObject({
    rating: 1790,
    games: 85,
    winRate: null,
  });
  expect(await accountContext("Lichess", "test", "bullet")).toMatchObject({
    rating: null,
    games: null,
    winRate: null,
  });
  expect(await accountContext("Chess.com", "test", "rapid")).toMatchObject({
    rating: 1555,
    games: 20,
    winRate: 50,
  });
});
