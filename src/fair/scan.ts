import {
  loadOpeningEco,
  matchOpeningEco,
  type OpeningEcoEntry,
} from "../utils/openingEcoLookup";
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
// The endpoint already returns up to ten games. Expanding a report should
// not trigger a second import, even when the browser cache is disabled.
let recent: { query: string; expires: number; games: Game[] } | undefined;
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
  signal.throwIfAborted();
  const query = params.toString();
  if (recent?.query === query && recent.expires > Date.now())
    return recent.games.slice(0, count);
  const r = await fetch("/api/game-import?" + params, { signal });
  if (!r.ok)
    throw Error(
      r.status === 429
        ? "Platform rate limit. Wait a minute before retrying."
        : r.status === 404
          ? "No public games found. Check the username and platform."
          : "Platform unavailable. Retry later or paste a PGN.",
    );
  const list: Game[] = await r.json();
  recent = { query, expires: Date.now() + 120000, games: list };
  return list.slice(0, count);
}
export function positions(
  pgn: string,
  name: string,
  book: OpeningEcoEntry[] = [],
) {
  const chess = new Chess();
  chess.loadPgn(pgn);
  const h = chess.getHeaders();
  const white = h.White?.toLowerCase() === name.toLowerCase();
  if (
    (!white && h.Black?.toLowerCase() !== name.toLowerCase()) ||
    !["1-0", "0-1", "1/2-1/2"].includes(h.Result)
  )
    return [];
  const opponent = (white ? h.Black : h.White) || "Unknown";
  const similar =
    Number(h.WhiteElo) > 0 &&
    Number(h.BlackElo) > 0 &&
    Math.abs(Number(h.WhiteElo) - Number(h.BlackElo)) <= 150;
  const tc = /^\d+(?:\+(\d+))?$/.exec(h.TimeControl);
  const comments = new Map(chess.getComments().map((c) => [c.fen, c.comment]));
  const last: Record<string, number | undefined> = {};
  const history = chess.history({ verbose: true }).slice(0, 100);
  const opening = Math.max(
    16,
    matchOpeningEco(
      history.map((m) => m.san),
      book,
    )?.plyCount ?? 0,
  );
  const visited = new Set<string>();
  return history.flatMap((m, i) => {
    const clock = comments.get(m.after)?.match(/\[%clk (\d+):(\d+):([\d.]+)\]/);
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
    const pos = m.before.split(" ").slice(0, 4).join(" ");
    if (visited.has(pos)) return [];
    visited.add(pos);
    if (
      i < opening ||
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
// This tab only. Never persist pasted games or send positions to an engine API.
type Result = Omit<Row, "game" | "url">;
const completed = new Map<string, { id: string; rows: Result[] }>();
function engine(worker: Worker, signal: AbortSignal) {
  return function evaluate(fen: string) {
    signal.throwIfAborted();
    return new Promise<{ score: number; best: string }>((resolve, reject) => {
      const fail = () => {
        cleanup();
        reject(Error("The local engine stopped. Try a smaller scan."));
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
  };
}

export async function scan(
  list: Game[],
  name: string,
  signal: AbortSignal,
  update: (rows: Row[], progress: number) => void,
) {
  signal.throwIfAborted();
  const book = await loadOpeningEco();
  const seen = new Set<string>();
  const results: Row[][] = [];
  const tasks: {
    moves: ReturnType<typeof positions>;
    key: string;
    id: string;
    game: number;
    url: string;
  }[] = [];
  for (const { pgn, url } of list) {
    signal.throwIfAborted();
    const key = name.toLowerCase() + "\n" + pgn;
    const cached = completed.get(key);
    if (cached) {
      if (!seen.has(cached.id)) {
        seen.add(cached.id);
        const game = results.length;
        results.push(cached.rows.map((row) => ({ ...row, game, url })));
      }
      continue;
    }
    await new Promise((resolve) => setTimeout(resolve, 0));
    let moves;
    try {
      moves = positions(pgn, name, book);
    } catch {
      continue;
    }
    if (!moves.length) continue;
    const id = moves.map((t) => t.uci).join(" ") + moves[0].fen;
    if (seen.has(id)) continue;
    seen.add(id);
    const game = results.length;
    results.push([]);
    tasks.push({ moves, key, game, url, id });
  }
  const total = tasks.reduce((n, t) => n + t.moves.length, 0);
  let finished = 0,
    cursor = 0;
  const workers: Worker[] = [];
  const lanes = Math.min(
    tasks.length,
    Math.max(
      1,
      Math.min(3, Math.floor((navigator.hardwareConcurrency || 2) / 2)),
    ),
  );
  const run = async () => {
    const worker = new Worker(
      typeof WebAssembly === "object"
        ? "/fair-engine/stockfish.wasm.js"
        : "/stockfish.js",
    );
    workers.push(worker);
    const evaluate = engine(worker, signal);
    worker.postMessage("uci");
    worker.postMessage("setoption name Hash value 16");
    while (cursor < tasks.length) {
      const { moves, game, key, url, id } = tasks[cursor++];
      // A clean hash at each game boundary keeps results independent of worker order.
      worker.postMessage("ucinewgame");
      const rows: Result[] = [];
      let previous: { fen: string; score: number; best: string } | undefined;
      for (const t of moves) {
        signal.throwIfAborted();
        const { score, best }: { score: number; best: string } =
          previous && previous.fen === t.fen ? previous : await evaluate(t.fen);
        previous = undefined;
        if (Math.abs(score) < 400) {
          const match = t.uci === best;
          let loss = 0;
          if (!match) {
            previous = { fen: t.after, ...(await evaluate(t.after)) };
            loss = Math.max(0, Math.min(1000, score + previous.score));
          }
          const row = {
            peer: t.peer,
            opponent: t.opponent,
            fen: t.fen,
            move: t.move,
            seconds: t.seconds,
            best: new Chess(t.fen).move(best).san,
            match,
            loss,
          };
          rows.push(row);
          results[game].push({ ...row, game, url });
        }
        finished++;
        if (finished < total && (finished === 1 || finished % 5 === 0))
          update([], finished / total);
      }
      if (completed.size >= 30)
        completed.delete(completed.keys().next().value!);
      completed.set(key, { id, rows });
    }
  };
  try {
    await Promise.all(Array.from({ length: lanes }, run));
    signal.throwIfAborted();
    const rows = results.flat();
    if (!rows.some((r) => !r.peer))
      throw Error(
        "No close positions found. Check the player name and try more completed games.",
      );
    update(rows, 1);
  } finally {
    for (const w of workers) w.terminate();
  }
}
