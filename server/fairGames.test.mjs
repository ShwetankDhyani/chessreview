import { afterEach, it, vi, expect } from "vitest";
import { fairGames } from "./fairGames.mjs";
async function read(params) {
  const res = {
    headers: {},
    setHeader(k, v) {
      this.headers[k] = v;
    },
    end(s) {
      this.data = JSON.parse(s);
    },
  };
  await fairGames({ url: "/api/game-import?speed=blitz&" + params }, res);
  return res;
}
afterEach(() => vi.unstubAllGlobals());
it("validates account requests before hitting the platforms", async () => {
  const fn = vi.fn();
  vi.stubGlobal("fetch", fn);
  expect(
    (await read("platform=Chess.com&player=../xx&view=profile")).statusCode,
  ).toBe(400);
  expect(fn).not.toHaveBeenCalled();
});
it("returns only public account context on request and distinguishes terms flags", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            createdAt: 10000,
            count: { all: 567 },
            tosViolation: true,
            realName: "not included",
          }),
        ),
    ),
  );
  const r = await read("platform=Lichess&player=abc&view=profile");
  expect(r.data).toEqual({
    games: 567,
    joined: 10000,
    status: "Platform marked a terms violation",
    title: null,
  });
  expect(r.headers["Cache-Control"]).toContain("s-maxage=900");
});
it("reports opponent account closures from both platforms", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url, init) => {
      const u = String(url);
      if (u === "https://lichess.org/api/users") {
        expect(init?.method).toBe("POST");
        expect(init?.body).toBe("banned,quit,fine,ghost");
        return new Response(
          JSON.stringify([
            { id: "banned", username: "Banned", tosViolation: true },
            { id: "quit", username: "Quit", disabled: true },
            { id: "fine", username: "Fine" },
          ]),
        );
      }
      const name = u.split("/").pop();
      return new Response(
        JSON.stringify({
          status:
            name === "cheat"
              ? "closed:fair_play"
              : name === "gone"
                ? "closed"
                : "basic",
        }),
      );
    }),
  );
  const lichess = await read(
    "platform=Lichess&view=opponents&names=banned,quit,fine,ghost",
  );
  expect(lichess.data).toEqual({
    banned: "fair_play",
    quit: "closed",
    fine: "ok",
  });
  const chesscom = await read(
    "platform=Chess.com&view=opponents&names=cheat,gone,ok",
  );
  expect(chesscom.data).toEqual({
    cheat: "fair_play",
    gone: "closed",
    ok: "ok",
  });
});
it("caps the export, excluding variants and ongoing games", async () => {
  const game = { variant: "standard", status: "mate", id: "x", pgn: "test" };
  const list = [
    { ...game, variant: "atomic", pgn: "wrong" },
    { ...game, status: "started", pgn: "wrong" },
    ...Array(36).fill(game),
  ];
  vi.stubGlobal(
    "fetch",
    vi.fn(
      async () => new Response(list.map((g) => JSON.stringify(g)).join("\n")),
    ),
  );
  const r = await read("platform=Lichess&player=abc");
  expect(r.data.length).toBe(30);
  expect(r.data.every((g) => g.pgn === "test")).toBe(true);
});
it("passes retry timing through and stops the opponent sweep on 429", async () => {
  const f = vi.fn(
    async () =>
      new Response("", { status: 429, headers: { "Retry-After": "90" } }),
  );
  vi.stubGlobal("fetch", f);
  const result = await read(
    "platform=Chess.com&view=opponents&names=one,two,three",
  );
  expect(result.statusCode).toBe(429);
  expect(result.headers["Retry-After"]).toBe("90");
  expect(f).toHaveBeenCalledTimes(1);
  expect((await read("platform=Chess.com&player=one")).statusCode).toBe(429);
});
