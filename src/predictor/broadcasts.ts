import type { ParsedGame } from "./fetchPlayer";
import type { Format } from "./fide";

// Static shards contain only the facts needed by the predictor, never whole PGNs.
export type Broadcast = [
  key: string,
  time: number,
  format: Format,
  white: number,
  black: number,
  whiteElo: number,
  blackElo: number,
  result: string,
  moves: number,
  line: string,
];
export const shard = (id: number) => id % 512;
const maxAge = 180 * 86400000;
export function validGame(
  value: unknown,
  now = Date.now(),
): value is Broadcast {
  if (!Array.isArray(value) || value.length !== 10) return false;
  const [key, time, format, w, b, we, be, result, moves, line] = value;
  return (
    typeof key === "string" &&
    /^[a-zA-Z0-9]{8}$/.test(key) &&
    Number.isSafeInteger(time) &&
    time <= now &&
    time >= now - maxAge &&
    ["standard", "rapid", "blitz"].includes(format) &&
    w !== b &&
    [w, b].every((id) => Number.isSafeInteger(id) && id > 0) &&
    [we, be].every((n) => Number.isInteger(n) && n >= 0 && n < 4000) &&
    ["1-0", "0-1", "1/2-1/2"].includes(result) &&
    Number.isInteger(moves) &&
    moves >= 2 &&
    moves <= 1000 &&
    typeof line === "string" &&
    line.length <= 80 &&
    /^[a-zA-Z0-9+#= -]+$/.test(line) &&
    line.split(" ").length >= 4 &&
    line.split(" ").length <= 8
  );
}

export function playerGames(rows: unknown[], id: number, now = Date.now()) {
  const games: Record<Format, ParsedGame[]> = {
    standard: [],
    rapid: [],
    blitz: [],
  };
  const seen = new Set<string>();
  for (const row of rows
    .filter((r): r is Broadcast => validGame(r, now))
    .sort((a, b) => b[1] - a[1])) {
    const [key, endTime, format, w, b, we, be, result, moves, line] = row;
    if ((w !== id && b !== id) || seen.has(key) || games[format].length >= 80)
      continue;
    seen.add(key);
    const white = w === id;
    games[format].push({
      endTime,
      moves,
      line,
      color: white ? "white" : "black",
      opponent: String(white ? b : w),
      result:
        result === "1/2-1/2"
          ? "draw"
          : (result === "1-0") === white
            ? "win"
            : "loss",
      playerRating: white ? we : be,
      opponentRating: white ? be : we,
      termination: "other",
      openingEco: "",
      openingName: "",
      timeControl: "",
      hasIncrement: false,
      url: "",
    });
  }
  return games;
}

async function download(url: string, signal: AbortSignal): Promise<unknown[]> {
  const ctrl = new AbortController();
  const cancel = () => ctrl.abort();
  if (signal.aborted) throw new Error("Cancelled");
  signal.addEventListener("abort", cancel, { once: true });
  const timer = setTimeout(cancel, 5000);
  try {
    const response = await fetch(url, {
      signal: ctrl.signal,
      referrerPolicy: "no-referrer",
    });
    if (!response.ok) throw new Error("Index unavailable");
    const rows = await response.json();
    if (!Array.isArray(rows)) throw new Error("Invalid index");
    return rows;
  } finally {
    clearTimeout(timer);
    signal.removeEventListener("abort", cancel);
  }
}

export async function recentBroadcasts(ids: number[], signal: AbortSignal) {
  const base =
    "https://raw.githubusercontent.com/ShwetankDhyani/chessreview/fide-data/v1/";
  const requests = new Map<number, Promise<unknown[]>>();
  let backup: Promise<unknown[]> | undefined;
  return Promise.all(
    ids.map(async (id) => {
      const bucket = shard(id);
      let req = requests.get(bucket);
      if (!req) {
        req = download(base + bucket + ".json", signal);
        requests.set(bucket, req);
      }
      try {
        return { games: playerGames(await req, id), source: "index" as const };
      } catch {
        try {
          backup ??= download("/fide-broadcasts.json", signal);
          return {
            games: playerGames(await backup, id),
            source: "snapshot" as const,
          };
        } catch {
          return { games: playerGames([], id), source: "offline" as const };
        }
      }
    }),
  );
}
