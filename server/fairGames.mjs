import { CHESSCOM_USER_AGENT } from "./chesscomClient.mjs";

export async function fairGames(req, res) {
  const { searchParams: q } = new URL(req.url, "http://localhost");
  const name = q.get("player"),
    speed = q.get("speed"),
    platform = q.get("platform");
  function send(status, data) {
    res.statusCode = status;
    res.setHeader("Content-Type", "application/json");
    res.setHeader(
      "Cache-Control",
      status === 200
        ? "public, max-age=120, s-maxage=900, stale-while-revalidate=300"
        : "no-store",
    );
    res.end(JSON.stringify(data));
  }
  if (
    !name ||
    !/^[-a-z0-9_]{2,30}$/.test(name) ||
    !["blitz", "bullet", "rapid"].includes(speed) ||
    !["Lichess", "Chess.com"].includes(platform)
  )
    return send(400, []);
  const signal = AbortSignal.timeout(15000);
  async function get(url, accept = "application/json") {
    const response = await fetch(url, {
      signal,
      redirect: "error",
      headers: { "User-Agent": CHESSCOM_USER_AGENT, Accept: accept },
    });
    if (!response.ok)
      throw Object.assign(new Error(), { status: response.status });
    return response;
  }
  try {
    if (q.get("view") === "profile") {
      const lichess = platform === "Lichess";
      const user = await (
        await get(
          (lichess
            ? "https://lichess.org/api/user/"
            : "https://api.chess.com/pub/player/") + name,
        )
      ).json();
      const joined = lichess ? user.createdAt : user.joined * 1000;
      const status = lichess
        ? user.tosViolation
          ? "Platform marked a terms violation"
          : user.disabled
            ? "Account closed"
            : null
        : user.status === "closed:fair_play_violations"
          ? "Closed by Chess.com for fair play violations"
          : user.status?.startsWith("closed")
            ? "Account closed"
            : null;
      return send(200, {
        joined: Number.isFinite(joined) ? joined : null,
        games:
          lichess && Number.isInteger(user.count?.all) ? user.count.all : null,
        title: user.title || null,
        status,
      });
    }
    if (platform === "Lichess") {
      const r = await get(
        "https://lichess.org/api/games/user/" +
          name +
          "?max=30&rated=true&ongoing=false&finished=true&clocks=true&evals=false&pgnInJson=true&perfType=" +
          speed,
        "application/x-ndjson",
      );
      return send(
        200,
        (await r.text())
          .split("\n")
          .filter((s) => s.trim())
          .map((s) => JSON.parse(s))
          .filter(
            (g) => g.variant === "standard" && g.status !== "started" && g.pgn,
          )
          .slice(0, 30)
          .map((g) => ({ pgn: g.pgn, url: "https://lichess.org/" + g.id })),
      );
    }
    const base = "https://api.chess.com/pub/player/" + name + "/games/";
    const { archives } = await (await get(base + "archives")).json();
    const out = [];
    for (const archive of archives.slice(-3).reverse()) {
      const month = archive.match(/\d{4}\/\d{2}$/)?.[0];
      if (!month) continue;
      const data = await (await get(base + month)).json();
      for (const g of data.games.reverse()) {
        if (g.rated && g.rules === "chess" && g.time_class === speed && g.pgn)
          out.push({ pgn: g.pgn, url: g.url });
        if (out.length === 30) return send(200, out);
      }
    }
    return send(200, out);
  } catch (e) {
    return send([404, 429].includes(e.status) ? e.status : 502, []);
  }
}
