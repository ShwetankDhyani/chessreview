import type { ClockTrace } from "./clockReview";
import {
  loadOpeningEco,
  matchOpeningEco,
  type OpeningEcoEntry,
} from "../utils/openingEcoLookup";
import { Chess } from "chess.js";
export type GameSpeed = "bullet" | "blitz" | "rapid";
export type Platform = "Lichess" | "Chess.com";
export type Game = {
  pgn: string;
  url: string;
  platform?: Platform;
  speed?: GameSpeed;
  whiteRating?: number;
  blackRating?: number;
  provisional?: boolean;
};
export const ratingWindow = 150;
export type Line = { score: number; uci: string };
export type Row = {
  platform?: Platform;
  provisional?: boolean;
  duration?: number;
  clockTrace?: ClockTrace;
  speed?: GameSpeed;
  clockStep?: 0.1 | 1;
  isCapture?: boolean;
  isCheck?: boolean;
  legalMoves?: number;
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

/** Infer standard online time-control bucket from PGN TimeControl ("base+inc"). */
export function inferSpeedFromTimeControl(
  tc?: string,
  site?: Platform,
): GameSpeed | null {
  const m = /^(\d+)(?:\+(\d+))?$/.exec((tc || "").trim());
  if (!m) return null;
  const total = Number(m[1]) + 40 * Number(m[2] || 0);
  if (!Number.isFinite(total) || total <= 0) return null;
  // Both platforms count 40 increments. A bare PGN can be ambiguous.
  if (total >= 86400 || (site !== "Chess.com" && (total < 30 || total >= 1500)))
    return null;
  if (!site && total >= 480 && total < 600) return null;
  if (total < 180) return "bullet";
  if (total < (site === "Chess.com" ? 600 : 480)) return "blitz";
  return "rapid";
}

/**
 * Split multi-game PGN text reliably, whether games start with [Event "..."]
 * or with another header block after a blank line.
 */
export function splitPgns(raw: string): string[] {
  const normalized = raw.replace(/\r\n?/g, "\n").trim();
  if (!normalized) return [];
  const byEvent = normalized.split(/\n+(?=\[Event\s)/);
  const parts =
    byEvent.length > 1
      ? byEvent
      : normalized.split(
          /\n{2,}(?=\[(?:White|Black|Site|Round|Date|TimeControl)\s)/,
        );
  return parts
    .map((p) => p.trim())
    .filter((p) => /\[\s*(?:White|Black)\s+"/.test(p));
}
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
  const payload: Game[] = await r.json();
  const list = payload
    .filter(
      (g) =>
        (!g.platform || g.platform === platform) &&
        (!g.speed || g.speed === speed),
    )
    .map((g) => ({
      ...g,
      platform: platform as Platform,
      speed: speed as GameSpeed,
    }));
  recent.set(query, { expires: Date.now() + 120000, games: list });
  if (recent.size > 8) recent.delete(recent.keys().next().value!);
  return list.slice(0, count);
}
export function positions(
  pgn: string,
  name: string,
  book: OpeningEcoEntry[] = [],
  imported?: Game,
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
  const site = (h.Site || "").trim();
  const platform =
    imported?.platform ??
    (/^(?:https?:\/\/)?(?:www\.)?chess\.com(?:\/|$)/i.test(site)
      ? "Chess.com"
      : /^(?:https?:\/\/)?(?:www\.)?lichess\.org(?:\/|$)/i.test(site)
        ? "Lichess"
        : undefined);
  const valid = (r: number) => (Number.isSafeInteger(r) && r > 0 ? r : null);
  const wr = valid(imported?.whiteRating ?? Number(h.WhiteElo));
  const br = valid(imported?.blackRating ?? Number(h.BlackElo));
  const similar = wr && br && Math.abs(wr - br) <= ratingWindow;
  const provisional =
    imported?.provisional ||
    /\b(?:casual|unrated)\b/i.test(h.Event || "") ||
    /\?$/.test(h.WhiteElo || "") ||
    /\?$/.test(h.BlackElo || "");
  const tc = /^\d+(?:\+(\d+))?$/.exec(h.TimeControl);
  const speed =
    imported?.speed ??
    inferSpeedFromTimeControl(h.TimeControl, platform) ??
    undefined;
  const comments = new Map(chess.getComments().map((c) => [c.fen, c.comment]));
  const hasFractionalClock = [...comments.values()].some((c) =>
    /\[%clk \d+:\d+:\d+\.\d+\]/.test(c),
  );
  const clockStep: 0.1 | 1 = hasFractionalClock ? 0.1 : 1;
  const last: Record<string, number | undefined> = {};
  const history = chess.history({ verbose: true });
  const clockTrace: ClockTrace = {
    times: [],
    duration: tc ? parseInt(h.TimeControl, 10) + 40 * Number(tc[1] || 0) : 0,
    clockStep,
    speed,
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
    if (i < opening || (peer && !similar)) return [];
    const legalMoves = new Chess(m.before).moves().length;
    if (legalMoves < 4) return [];
    return [
      {
        duration: clockTrace.duration,
        clockTrace: peer ? undefined : clockTrace,
        speed,
        clockStep,
        isCapture: Boolean(m.captured),
        isCheck: m.san.includes("+") || m.san.includes("#"),
        legalMoves,
        platform,
        provisional,
        rating: white ? wr : br,
        opponentRating: white ? br : wr,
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
  function evaluate(fen: string) {
    signal.throwIfAborted();
    // A dead or desynced worker must never answer subsequent positions.
    if (dead) return Promise.resolve<Line[]>([]);
    return new Promise<Line[]>((resolve, reject) => {
      const lines: Line[] = [];
      let stopping = false;
      let timer: ReturnType<typeof setTimeout>;
      // Cancellation is the only fatal outcome. Anything else skips one
      // position and marks a timed-out worker for respawn so stale bestmove
      // lines cannot corrupt the next FEN.
      const abort = () => {
        cleanup();
        reject(Error("Scan stopped."));
      };
      function cleanup() {
        clearTimeout(timer);
        signal.removeEventListener("abort", abort);
        worker.onmessage = null;
      }
      const giveUp = () => {
        dead = true;
        cleanup();
        resolve(lines[0] ? lines : []);
      };
      timer = setTimeout(() => {
        // Ask a long search to wrap up, then take whatever it found and
        // mark the worker for replacement if it fails to emit bestmove.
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
              m[2] === "cp"
                ? Number(m[3])
                : Number(m[3]) === 0
                  ? 0
                  : Math.sign(Number(m[3])) * 10000,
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
  }
  return { evaluate, isDead: () => dead };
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
  for (const imported of list) {
    const { pgn, url } = imported;
    signal.throwIfAborted();
    const key = JSON.stringify([
      name.toLowerCase(),
      imported.platform,
      imported.speed,
      imported.whiteRating,
      imported.blackRating,
      imported.provisional,
      pgn,
    ]);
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
      moves = positions(pgn, name, book, imported);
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
  const createWorker = () => {
    const worker = new Worker(
      typeof WebAssembly === "object"
        ? "/fair-engine/stockfish.wasm.js"
        : "/stockfish.js",
    );
    workers.push(worker);
    worker.postMessage("uci");
    worker.postMessage("setoption name Hash value 16");
    worker.postMessage("setoption name MultiPV value 3");
    return { worker, handle: engine(worker, signal) };
  };
  const run = async () => {
    let { worker, handle } = createWorker();
    const respawn = () => {
      try {
        worker.terminate();
      } catch {
        /* ignore */
      }
      const next = createWorker();
      worker = next.worker;
      handle = next.handle;
    };
    while (cursor < tasks.length) {
      const { moves, game, key, url, id } = tasks[cursor++];
      if (handle.isDead()) respawn();
      // A clean hash at each game boundary keeps results independent of worker order.
      worker.postMessage("ucinewgame");
      const rows: Result[] = [];
      let previous: { fen: string; lines: Line[] } | undefined;
      for (const t of moves) {
        signal.throwIfAborted();
        if (handle.isDead()) respawn();
        const choices: Line[] =
          previous && previous.fen === t.fen
            ? previous.lines
            : await handle.evaluate(t.fen);
        previous = undefined;
        if (!choices.length) {
          if (handle.isDead()) respawn();
          // The engine could not finish this position; leave it out.
          finished++;
          continue;
        }
        const score = choices[0].score;
        // Ignore decided positions. Every other real decision counts;
        // downstream scoring weights moves by complexity (#1 - #2 gap).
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
            const afterGame = new Chess(t.after);
            if (afterGame.isGameOver()) {
              playedScore = afterGame.isCheckmate() ? 10000 : 0;
            } else {
              const reply = await handle.evaluate(t.after);
              if (!reply.length) {
                if (handle.isDead()) respawn();
                finished++;
                continue;
              }
              previous = { fen: t.after, lines: reply };
              playedScore = -reply[0].score;
            }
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
