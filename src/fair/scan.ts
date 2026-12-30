import type { ClockTrace } from "./clockReview";
import {
  loadOpeningEco,
  matchOpeningEco,
  type OpeningEcoEntry,
} from "../utils/openingEcoLookup";
import { Chess } from "chess.js";
export type Game = { pgn: string; url: string };
export type Line = { score: number; uci: string };
export type Row = {
  clockTrace?: ClockTrace;
  rank: number;
  choices: Line[];
  date: string;
  rating: number | null;
  opponentRating: number | null;
  result: string;
  remaining: number | null;
  phase: string;
  played: string;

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
// The endpoint already returns up to thirty games. Expanding a report should
// not trigger a second import, even when the browser cache is disabled.
const recent = new Map<string, { expires: number; games: Game[] }>();
const paused = new Map<string, number>();
export class ImportPaused extends Error {
  constructor(readonly until: number) {
    super("Game imports temporarily paused.");
  }
}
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
  const cached = recent.get(query);
  if (cached && cached.expires > Date.now())
    return cached.games.slice(0, count);
  const until = paused.get(platform);
  if (until && until > Date.now()) throw new ImportPaused(until);
  const r = await fetch("/api/game-import?" + params, { signal });
  if (r.status === 429) {
    const retry = r.headers.get("Retry-After") || "60";
    const now = Date.now();
    const deadline = /^\d+$/.test(retry)
      ? now + Number(retry) * 1000
      : Date.parse(retry);
    const next =
      Number.isFinite(deadline) && deadline > now ? deadline : now + 60000;
    paused.set(platform, next);
    throw new ImportPaused(next);
  }
  if (!r.ok)
    throw Error(
      r.status === 404
        ? "No public games found. Check the username and platform."
        : "Platform unavailable. Retry later or paste a PGN.",
    );
  const list: Game[] = await r.json();
  recent.set(query, { expires: Date.now() + 120000, games: list });
  if (recent.size > 8) recent.delete(recent.keys().next().value!);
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
  const history = chess.history({ verbose: true });
  const clockTrace: ClockTrace = {
    times: [],
    duration: tc ? parseInt(h.TimeControl, 10) + 40 * Number(tc[1] || 0) : 0,
  };
  const opening = Math.max(
    16,
    matchOpeningEco(
      history.slice(0, 100).map((m) => m.san),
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
    if (!peer)
      clockTrace.times.push(
        elapsed != null && elapsed >= 0 && Number.isFinite(elapsed)
          ? Math.round(elapsed * 100) / 100
          : null,
      );
    if (i >= 100) return [];
    const pos = m.before.split(" ").slice(0, 4).join(" ");
    if (visited.has(pos)) return [];
    visited.add(pos);
    if (
      i < opening ||
      (peer && !similar) ||
      new Chess(m.before).moves().length < 4
    )
      return [];
    return [
      {
        clockTrace: peer ? undefined : clockTrace,
        rating: Number(white ? h.WhiteElo : h.BlackElo) || null,
        opponentRating: Number(white ? h.BlackElo : h.WhiteElo) || null,
        result:
          h.Result === "1/2-1/2"
            ? "Draw"
            : (white ? h.Result === "1-0" : h.Result === "0-1")
              ? "Win"
              : "Loss",
        date: (h.UTCDate || h.Date || "").split(".").join("-"),
        phase:
          (m.before.split(" ")[0].match(/[qrbn]/gi)?.length || 0) <= 4
            ? "Endgame"
            : "Middlegame",
        remaining: prev ?? null,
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
  let dead = false;
  return function evaluate(fen: string) {
    signal.throwIfAborted();
    // A dead worker answers nothing; skip instead of stalling the scan.
    if (dead) return Promise.resolve<Line[]>([]);
    return new Promise<Line[]>((resolve, reject) => {
      const lines: Line[] = [];
      let stopping = false;
      let timer: ReturnType<typeof setTimeout>;
      // Cancellation is the only fatal outcome. Anything else skips one
      // position and lets the scan continue.
      const abort = () => {
        cleanup();
        reject(Error("Scan stopped."));
      };
      function cleanup() {
        clearTimeout(timer);
        signal.removeEventListener("abort", abort);
      }
      const giveUp = () => {
        cleanup();
        resolve(lines[0] ? lines : []);
      };
      timer = setTimeout(() => {
        // Ask a long search to wrap up, then take whatever it found.
        if (stopping) return giveUp();
        stopping = true;
        worker.postMessage("stop");
        timer = setTimeout(giveUp, 2500);
      }, 20000);
      signal.addEventListener("abort", abort, { once: true });
      worker.onerror = () => {
        dead = true;
        cleanup();
        resolve([]);
      };
      worker.onmessage = ({ data }) => {
        const text = String(data);
        const m = text.match(
          /^info depth 10 .*?multipv (\d+) score (cp|mate) (-?\d+) .*? pv (\S+)/,
        );
        if (m && !text.includes("bound"))
          lines[Number(m[1]) - 1] = {
            score:
              m[2] === "cp" ? Number(m[3]) : Math.sign(Number(m[3])) * 10000,
            uci: m[4],
          };
        if (text.startsWith("bestmove ")) {
          cleanup();
          resolve(lines[0] && lines[0].uci === text.split(" ")[1] ? lines : []);
        }
      };
      worker.postMessage("position fen " + fen);
      worker.postMessage("go depth 10");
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
    worker.postMessage("setoption name MultiPV value 3");
    while (cursor < tasks.length) {
      const { moves, game, key, url, id } = tasks[cursor++];
      // A clean hash at each game boundary keeps results independent of worker order.
      worker.postMessage("ucinewgame");
      const rows: Result[] = [];
      let previous: { fen: string; lines: Line[] } | undefined;
      for (const t of moves) {
        signal.throwIfAborted();
        const choices: Line[] =
          previous && previous.fen === t.fen
            ? previous.lines
            : await evaluate(t.fen);
        previous = undefined;
        if (!choices.length) {
          // The engine could not finish this position; leave it out.
          finished++;
          continue;
        }
        const score = choices[0].score;
        // Ignore decided positions. Every other real decision counts,
        // including sharp ones where one move is clearly best.
        if (
          choices.length === 3 &&
          choices[1] &&
          choices[2] &&
          Math.abs(score) < 400
        ) {
          const rank = choices.findIndex((line) => line.uci === t.uci) + 1;
          let playedScore;
          if (rank) playedScore = choices[rank - 1].score;
          else {
            const reply = await evaluate(t.after);
            if (!reply.length) {
              finished++;
              continue;
            }
            previous = { fen: t.after, lines: reply };
            playedScore = -reply[0].score;
          }
          const { uci, after, ...info } = t;
          const row = {
            ...info,
            choices,
            played: uci,
            rank,
            match: rank === 1,
            best: new Chess(t.fen).move(choices[0].uci).san,
            loss: Math.max(0, Math.min(1000, score - playedScore)),
          };
          rows.push(row);
          results[game].push({ ...row, game, url });
        }
        finished++;
        if (finished < total && (finished === 1 || finished % 5 === 0))
          update(
            results.flat().filter((r) => !r.peer),
            finished / total,
          );
      }
      if (completed.size >= 50)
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
