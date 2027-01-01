// Run with Node 24. See docs/fide-games.md for the source and data licence.
import {
  readFileSync,
  writeFileSync,
  mkdirSync,
  existsSync,
  createReadStream,
} from "node:fs";
import { createZstdDecompress } from "node:zlib";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { createInterface } from "node:readline";
import { setTimeout as delay } from "node:timers/promises";
import { mainLine } from "../src/predictor/matchup.ts";
import {
  shard,
  validGame,
  type Broadcast,
} from "../src/predictor/broadcasts.ts";

const pool = (seconds: number) =>
  seconds <= 600 ? "blitz" : seconds < 3600 ? "rapid" : "standard";

function gameFormat(raw: string, body: string, event?: string) {
  const clock = body.match(/\[%clk (\d+):(\d\d):(\d\d)/);
  const left = clock && +clock[1] * 3600 + +clock[2] * 60 + +clock[3];
  const control = /^(\d+)(?:\+(\d+))?$/.exec(raw);
  if (!control) {
    if (left && left >= 3600) return "standard";
    return null;
  }
  const base = +control[1],
    extra = +(control[2] || 0);
  if (!base || extra > 120 || base > 43200) return null;
  // Broadcast PGNs use both minutes and seconds for the starting clock.
  const seconds = pool(base + 60 * extra),
    minutes = pool(base * 60 + 60 * extra);
  if (base >= 180 || minutes === seconds) return seconds;
  if (left && left > base + extra + 2 && left <= base * 60 + extra + 5)
    return minutes;
  if (left && left > 0 && left <= base + extra + 2) return seconds;
  return event === seconds || event === minutes ? event : null;
}

export function parseGame(
  pgn: string,
  event?: string,
  now = Date.now(),
): Broadcast | null {
  const h: Record<string, string> = Object.create(null);
  for (const m of pgn.matchAll(/^\[(\w+)\s+"([^"\n]*)"\]/gm)) h[m[1]] = m[2];
  if (
    h.FEN ||
    h.SetUp === "1" ||
    (h.Variant && !/^(standard|normal|chess)$/i.test(h.Variant))
  )
    return null;
  const date = (h.UTCDate || h.Date || "").replaceAll(".", "-");
  const time = Date.parse(date + "T" + (h.UTCTime || "00:00:00") + "Z");
  if (
    !Number.isFinite(time) ||
    new Date(time).toISOString().slice(0, 10) !== date
  )
    return null;
  const key = h.GameURL?.match(
    /^https:\/\/lichess\.org\/broadcast\/.+\/([A-Za-z0-9]{8})$/,
  )?.[1];
  const body = pgn.replace(/^\[.*$/gm, "").trim();
  if (!key || !body.endsWith(" " + h.Result)) return null;
  const format = gameFormat(h.TimeControl, body, event);
  if (!format) return null;
  let text = body.replace(/\{[^}]*\}/g, " ");
  for (let i = 0; i < 10 && text.includes("("); i++)
    text = text.replace(/\([^()]*\)/g, " ");
  if (/[(){}]/.test(text)) return null;
  const moves = mainLine(text);
  const row = [
    key,
    time,
    format,
    +h.WhiteFideId,
    +h.BlackFideId,
    Number(h.WhiteElo) || 0,
    Number(h.BlackElo) || 0,
    h.Result,
    Math.ceil(moves.length / 2),
    moves.slice(0, 8).join(" "),
  ];
  return validGame(row, now) ? row : null;
}

async function ingest(
  stream: NodeJS.ReadableStream,
  rows: Map<string, Broadcast>,
  event?: string,
) {
  let game = "";
  function save() {
    const row = parseGame(game, event);
    if (row) rows.set(row[0], row);
  }
  for await (const line of createInterface({
    input: stream,
    crlfDelay: Infinity,
  })) {
    if (line.startsWith("[Event ") && game) {
      save();
      game = "";
    }
    game += line + "\n";
  }
  save();
}

export async function update(dir: string) {
  const db = dir + "/v1";
  mkdirSync(db, { recursive: true });
  const metaFile = dir + "/sources.json";
  const sources: Record<string, number> = existsSync(metaFile)
    ? JSON.parse(readFileSync(metaFile, "utf8"))
    : {};
  const rows = new Map<string, Broadcast>();
  for (let i = 0; i < 512; i++) {
    const file = db + "/" + i + ".json";
    if (existsSync(file))
      for (const row of JSON.parse(readFileSync(file, "utf8")))
        if (validGame(row)) rows.set(row[0], row);
  }
  for (const row of JSON.parse(
    readFileSync("public/fide-broadcasts.json", "utf8"),
  ))
    if (validGame(row) && !rows.has(row[0])) rows.set(row[0], row);
  for (const [id, ts] of Object.entries(sources))
    if (ts < Date.now() - 190 * 86400000) delete sources[id];
  // Backfill each complete month once, retaining previous downloads on failure.
  const now = new Date();
  for (let n = 1; n <= 6; n++) {
    const month = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - n, 1),
    )
      .toISOString()
      .slice(0, 7);
    if (sources[month]) continue;
    const url =
      "https://database.lichess.org/broadcast/lichess_db_broadcast_" +
      month +
      ".pgn.zst";
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(120000) });
      if (!res.ok || !res.body) throw Error(String(res.status));
      const downloaded = new Map<string, Broadcast>();
      await pipeline(
        Readable.fromWeb(res.body),
        createZstdDecompress(),
        async (chunks) => {
          await ingest(Readable.from(chunks), downloaded);
        },
      );
      for (const [id, row] of downloaded) rows.set(id, row);
      sources[month] = Date.now();
      console.log(month, downloaded.size);
    } catch (e) {
      console.warn("::warning::Will retry " + month + " next run. " + e);
    }
  }
  // Serial public API requests. Stop the run's API work on rate limits.
  const base = "https://lichess.org/api/broadcast/";
  const recent = await fetch(base + "top?page=1", {
    signal: AbortSignal.timeout(30000),
  });
  if (!recent.ok) throw Error("Broadcast directory failed " + recent.status);
  const directory = await recent.json();
  for (const { tour } of directory.past.currentPageResults) {
    if (!/^[a-zA-Z0-9]{8}$/.test(tour.id) || sources[tour.id]) continue;
    await delay(1500);
    try {
      const res = await fetch(
        base + tour.id + ".pgn?comments=false&clocks=true",
        { signal: AbortSignal.timeout(60000) },
      );
      if (!res.ok || !res.body) {
        console.warn("::warning::Event " + tour.id + " returned " + res.status);
        if (res.status === 429) break;
        continue;
      }
      const games = new Map<string, Broadcast>();
      await ingest(Readable.fromWeb(res.body), games, tour.info?.fideTC);
      for (const [key, game] of games) rows.set(key, game);
      sources[tour.id] = Date.now();
    } catch (error) {
      console.warn(
        "::warning::Skipped " + tour.id + " after a download error. " + error,
      );
    }
  }
  if (!rows.size) throw Error("No recent games to publish");
  const buckets: Broadcast[][] = Array.from({ length: 512 }, () => []);
  for (const row of rows.values())
    for (const i of new Set([shard(row[3]), shard(row[4])]))
      buckets[i].push(row);
  buckets.forEach((bucket, i) =>
    writeFileSync(
      db + "/" + i + ".json",
      JSON.stringify(
        bucket.sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])),
      ),
    ),
  );
  writeFileSync(metaFile, JSON.stringify(sources, null, 2));
  console.log(rows.size, "recent games");
}

if (import.meta.main) {
  const [target, ...files] = process.argv.slice(2);
  if (!target) throw Error("Specify an output folder or snapshot file");
  if (files.length) {
    const rows = new Map<string, Broadcast>();
    for (const file of files) {
      const [format, path] = file.split("=");
      await ingest(createReadStream(path), rows, format);
    }
    if (!rows.size) throw Error("Empty snapshot");
    writeFileSync(target, JSON.stringify([...rows.values()]));
    console.log(rows.size, "snapshot games");
  } else await update(target);
}
