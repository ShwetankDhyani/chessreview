import { Chess } from "chess.js";
export type Game = { pgn: string; url: string };
export type Row = {
  game: number;
  opponent: string;
  move: string;
  best: string;
  match: boolean;
  loss: number;
  seconds: number | null;
  peer: boolean;
  fen: string;
  url: string;
};
export async function games(
  name: string,
  platform: string,
  speed: string,
  count: number,
  signal: AbortSignal,
): Promise<Game[]> {
  const params = new URLSearchParams({
    player: name.toLowerCase(),
    platform,
    speed,
  });
  const r = await fetch("/api/game-import?" + params, { signal });
  if (!r.ok)
    throw Error(
      r.status === 429
        ? "Platform rate limit. Wait a minute before retrying."
        : r.status === 404
          ? "No public games found. Check the username and platform."
          : "Platform unavailable. Retry later or paste a PGN.",
    );
  return (await r.json()).slice(0, count);
}
export function positions(pgn: string, name: string) {
  const chess = new Chess();
  chess.loadPgn(pgn);
  const h = chess.getHeaders();
  const white = h.White?.toLowerCase() === name.toLowerCase();
  if (
    (!white && h.Black?.toLowerCase() !== name.toLowerCase()) ||
    !["1-0", "0-1", "1/2-1/2"].includes(h.Result)
  )
    return [];
  const opponent = white ? h.Black : h.White;
  const similar = Math.abs(Number(h.WhiteElo) - Number(h.BlackElo)) <= 150;
  const tc = /^\d+(?:\+(\d+))?$/.exec(h.TimeControl);
  const comments = new Map(chess.getComments().map((c) => [c.fen, c.comment]));
  const last: Record<string, number | undefined> = {};
  return chess
    .history({ verbose: true })
    .slice(0, 100)
    .flatMap((m, i) => {
      const clock = comments
        .get(m.after)
        ?.match(/\[%clk (\d+):(\d+):([\d.]+)\]/);
      const left = clock
        ? +clock[1] * 3600 + +clock[2] * 60 + +clock[3]
        : undefined;
      const prev = last[m.color];
      last[m.color] = left;
      const elapsed =
        tc && left != null && prev != null
          ? prev + Number(tc[1] || 0) - left
          : null;
      const peer = (m.color === "w") !== white;
      if (
        i < 16 ||
        (peer && !similar) ||
        new Chess(m.before).moves().length < 2
      )
        return [];
      return [
        {
          peer,
          opponent,
          fen: m.before,
          after: m.after,
          uci: m.from + m.to + (m.promotion || ""),
          move: Math.floor(i / 2) + 1 + (m.color === "w" ? ". " : "… ") + m.san,
          seconds: elapsed != null && elapsed >= 0 ? elapsed : null,
        },
      ];
    });
}
export function stats(rows: Row[]) {
  const n = rows.length;
  if (!n) return null;
  const p = rows.filter((r) => r.match).length / n;
  const z = 1.96,
    d = 1 + (z * z) / n,
    c = (p + (z * z) / (2 * n)) / d,
    w = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / d;
  const times = rows
    .flatMap((r) => (r.seconds == null ? [] : [r.seconds]))
    .sort((a, b) => a - b);
  return {
    n,
    rate: Math.round(p * 100),
    low: Math.round(100 * (c - w)),
    high: Math.round(100 * (c + w)),
    loss: Math.round(rows.reduce((a, r) => a + r.loss, 0) / n),
    time: times.length
      ? (
          (times[Math.floor((times.length - 1) / 2)] +
            times[Math.floor(times.length / 2)]) /
          2
        ).toFixed(1) + "s"
      : "—",
    clocks: times.length,
  };
}
export async function scan(
  list: Game[],
  name: string,
  signal: AbortSignal,
  update: (rows: Row[], progress: number) => void,
) {
  const tasks = list.flatMap(({ pgn, url }, game) => {
    try {
      return positions(pgn, name).map((t) => ({ ...t, url, game }));
    } catch {
      return [];
    }
  });
  if (!tasks.length)
    throw Error(
      "No eligible decisions. Try another time control or a larger sample.",
    );
  signal.throwIfAborted();
  const worker = new Worker("/stockfish.js");
  function evaluate(fen: string) {
    return new Promise<{ score: number; best: string }>((resolve, reject) => {
      const fail = () => {
        cleanup();
        reject(
          Error("Local engine interrupted. Please retry in a current browser."),
        );
      };
      const timer = setTimeout(fail, 20000);
      function cleanup() {
        clearTimeout(timer);
        signal.removeEventListener("abort", fail);
      }
      signal.addEventListener("abort", fail, { once: true });
      let score: number | undefined;
      worker.onerror = fail;
      worker.onmessage = ({ data }) => {
        const m = String(data).match(/score (cp|mate) (-?\d+)/);
        if (m) score = m[1] === "cp" ? Number(m[2]) : Math.sign(+m[2]) * 10000;
        if (String(data).startsWith("bestmove ")) {
          cleanup();
          if (score == null) fail();
          else resolve({ score, best: data.split(" ")[1] });
        }
      };
      worker.postMessage("position fen " + fen);
      worker.postMessage("go depth 8");
    });
  }
  try {
    worker.postMessage("uci");
    worker.postMessage("setoption name Hash value 16");
    const rows: Row[] = [];
    for (const [i, t] of tasks.entries()) {
      signal.throwIfAborted();
      const { score, best } = await evaluate(t.fen);
      if (Math.abs(score) < 400) {
        const match = t.uci === best;
        const loss = match
          ? 0
          : Math.max(
              0,
              Math.min(1000, score + (await evaluate(t.after)).score),
            );
        rows.push({ ...t, best: new Chess(t.fen).move(best).san, match, loss });
      }
      if (i % 4 === 0 || i === tasks.length - 1)
        update([...rows], (i + 1) / tasks.length);
    }
    if (!rows.some((r) => !r.peer))
      throw Error("No balanced positions found for this player.");
  } finally {
    worker.terminate();
  }
}
