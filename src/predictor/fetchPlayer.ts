import { mainLine } from "./matchup";
export type PredictorPlatform = "chesscom" | "lichess";
export type PredictorSpeed = "bullet" | "blitz" | "rapid";

export type GameResult = "win" | "draw" | "loss";
export type GameColor = "white" | "black";

export type ParsedGame = {
  endTime: number; // unix ms
  color: GameColor;
  result: GameResult;
  playerRating: number;
  opponent: string;
  opponentRating: number;
  moves: number;
  termination:
    "checkmate" | "resign" | "timeout" | "abandon" | "draw" | "other";
  openingEco: string;
  line?: string;
  openingName: string;
  timeControl: string;
  hasIncrement: boolean;
  url: string;
};

export type FormatSnapshot = {
  rating: number | null;
  rd: number | null;
  best: number | null;
  games: number;
  wins: number;
  losses: number;
  draws: number;
};

export type PlayerSnapshot = {
  platform: PredictorPlatform;
  username: string;
  displayName: string;
  avatar: string | null;
  title: string | null;
  joined: number | null;
  ageDays: number | null;
  speed: PredictorSpeed;
  currentRating: number;
  rd: number;
  peakRating: number | null;
  totalFormatGames: number;
  careerWinRate: number | null;
  formats: Record<PredictorSpeed, FormatSnapshot>;
  games: ParsedGame[];
  profileUrl: string;
  archiveOnly?: boolean;
  statusFlag: "fair_play" | "closed" | "ok";
};

const FETCH_TIMEOUT_MS = 12_000;

async function fetchJson(
  url: string,
  accept = "application/json",
  signal?: AbortSignal,
) {
  const timeout = AbortSignal.timeout(FETCH_TIMEOUT_MS);
  const combined = signal ? AbortSignal.any([signal, timeout]) : timeout;
  const r = await fetch(url, { signal: combined, headers: { Accept: accept } });
  if (r.status === 404) throw new Error("Player not found on this platform.");
  if (r.status === 429)
    throw new Error("Platform rate limit hit. Wait a minute and try again.");
  if (!r.ok) throw new Error(`Could not load profile (${r.status}).`);
  return r.json();
}

function parsePgnHeaders(pgn: string): Record<string, string> {
  const headers: Record<string, string> = {};
  const matches = pgn.matchAll(/\[(\w+)\s+"([^"]*)"\]/g);
  for (const m of matches) headers[m[1]] = m[2];
  return headers;
}

function countPgnMoves(pgn: string): number {
  const body = pgn.replace(/\[[^\]]*\]/g, " ").replace(/\{[^}]*\}/g, " ");
  const nums = body.match(/\b(\d+)\./g);
  if (!nums?.length) return 0;
  return parseInt(nums[nums.length - 1], 10) || 0;
}

function parseChesscomTermination(raw: string): ParsedGame["termination"] {
  const s = (raw || "").toLowerCase();
  if (s === "checkmated") return "checkmate";
  if (s === "resigned") return "resign";
  if (s === "timeout") return "timeout";
  if (s === "abandoned") return "abandon";
  if (
    [
      "agreed",
      "repetition",
      "stalemate",
      "insufficient",
      "50move",
      "timevsinsufficient",
    ].includes(s)
  )
    return "draw";
  return "other";
}

function parseLichessTermination(status: string): ParsedGame["termination"] {
  const s = (status || "").toLowerCase();
  if (s === "mate") return "checkmate";
  if (s === "resign") return "resign";
  if (s === "outoftime" || s === "timeout") return "timeout";
  if (["draw", "stalemate", "repetition", "insufficient", "fifty"].includes(s))
    return "draw";
  return "other";
}

function safeChesscomFormat(obj: any): FormatSnapshot {
  const rec = obj?.record || {};
  const wins = Number(rec.win || 0);
  const losses = Number(rec.loss || 0);
  const draws = Number(rec.draw || 0);
  return {
    rating: Number.isFinite(obj?.last?.rating) ? Number(obj.last.rating) : null,
    rd: Number.isFinite(obj?.last?.rd) ? Number(obj.last.rd) : null,
    best: Number.isFinite(obj?.best?.rating) ? Number(obj.best.rating) : null,
    games: wins + losses + draws,
    wins,
    losses,
    draws,
  };
}

function safeLichessFormat(obj: any): FormatSnapshot {
  const games = Number(obj?.games || 0);
  return {
    rating: Number.isFinite(obj?.rating) ? Number(obj.rating) : null,
    rd: Number.isFinite(obj?.rd) ? Number(obj.rd) : null,
    best: null,
    games,
    wins: 0,
    losses: 0,
    draws: 0,
  };
}

async function fetchChesscomPlayer(
  rawName: string,
  speed: PredictorSpeed,
  signal?: AbortSignal,
): Promise<PlayerSnapshot> {
  const lower = rawName.trim().toLowerCase();
  const base = `https://api.chess.com/pub/player/${encodeURIComponent(lower)}`;
  const profile = await fetchJson(base, "application/json", signal);
  const stats = await fetchJson(base + "/stats", "application/json", signal);
  const archivesRes = await fetchJson(
    base + "/games/archives",
    "application/json",
    signal,
  );

  const formats: Record<PredictorSpeed, FormatSnapshot> = {
    bullet: safeChesscomFormat(stats?.chess_bullet),
    blitz: safeChesscomFormat(stats?.chess_blitz),
    rapid: safeChesscomFormat(stats?.chess_rapid),
  };

  const archives: string[] = Array.isArray(archivesRes?.archives)
    ? archivesRes.archives.slice(-4).reverse()
    : [];

  const games: ParsedGame[] = [];
  for (const url of archives) {
    if (games.length >= 80 || signal?.aborted) break;
    try {
      const monthData = await fetchJson(url, "application/json", signal);
      const list = Array.isArray(monthData?.games)
        ? [...monthData.games].reverse()
        : [];
      for (const g of list) {
        if (!g?.rated || g.rules !== "chess" || g.time_class !== speed)
          continue;
        if (
          ![g.white, g.black].some((p) => p?.username?.toLowerCase() === lower)
        )
          continue;
        const isWhite = String(g.white?.username || "").toLowerCase() === lower;
        const me = isWhite ? g.white : g.black;
        const opp = isWhite ? g.black : g.white;
        const myRes = String(me?.result || "");
        const oppRes = String(opp?.result || "");
        const result: GameResult =
          myRes === "win"
            ? "win"
            : [
                  "checkmated",
                  "timeout",
                  "resigned",
                  "abandoned",
                  "lose",
                ].includes(myRes)
              ? "loss"
              : "draw";
        const headers = g.pgn ? parsePgnHeaders(g.pgn) : {};
        const ecoUrl = String(headers.ECOUrl || g.eco || "");
        const openingName = ecoUrl
          ? ecoUrl.split("/").pop()?.replace(/-/g, " ") || headers.ECO || ""
          : headers.ECO || "";
        const tc = String(g.time_control || "");
        games.push({
          endTime: Number(g.end_time || 0) * 1000,
          color: isWhite ? "white" : "black",
          result,
          playerRating: Number(me?.rating || 0),
          opponent: String(opp?.username || "Unknown"),
          opponentRating: Number(opp?.rating || 0),
          moves: g.pgn ? countPgnMoves(g.pgn) : 0,
          termination:
            result === "win"
              ? parseChesscomTermination(oppRes)
              : result === "loss"
                ? parseChesscomTermination(myRes)
                : parseChesscomTermination(myRes),
          line: mainLine(g.pgn || "")
            .slice(0, 8)
            .join(" "),
          openingEco: headers.ECO || "",
          openingName: openingName.slice(0, 42),
          timeControl: tc,
          hasIncrement: Number(tc.split("+")[1]) > 0,
          url: String(g.url || ""),
        });
        if (games.length >= 80) break;
      }
    } catch (err) {
      if (
        signal?.aborted ||
        (err instanceof Error && /rate limit/.test(err.message))
      )
        throw err;
      /* tolerate partial month fetch failure */
    }
  }

  const fmt = formats[speed];
  games.sort((a, b) => b.endTime - a.endTime);
  const currentRating = fmt.rating || games[0]?.playerRating;
  if (!currentRating)
    throw new Error(
      `No Chess.com ${speed} rating for ${rawName}. Try another format.`,
    );
  const joined = Number.isFinite(profile?.joined)
    ? Number(profile.joined) * 1000
    : null;
  const st = String(profile?.status || "");
  const statusFlag: PlayerSnapshot["statusFlag"] = st.startsWith("closed")
    ? st.includes("fair_play")
      ? "fair_play"
      : "closed"
    : "ok";

  return {
    platform: "chesscom",
    username: lower,
    displayName: String(profile?.username || rawName.trim()),
    avatar: typeof profile?.avatar === "string" ? profile.avatar : null,
    title: typeof profile?.title === "string" ? profile.title : null,
    joined,
    ageDays: joined
      ? Math.max(0, Math.floor((Date.now() - joined) / 86400000))
      : null,
    speed,
    currentRating,
    rd: fmt.rd ?? 70,
    peakRating: fmt.best,
    totalFormatGames: fmt.games || games.length,
    careerWinRate:
      fmt.games > 0 ? Math.round((100 * fmt.wins) / fmt.games) : null,
    formats,
    games,
    profileUrl: `https://www.chess.com/member/${encodeURIComponent(lower)}`,
    statusFlag,
  };
}

async function fetchLichessPlayer(
  rawName: string,
  speed: PredictorSpeed,
  signal?: AbortSignal,
): Promise<PlayerSnapshot> {
  const lower = rawName.trim().toLowerCase();
  const profileUrl = `https://lichess.org/api/user/${encodeURIComponent(lower)}`;
  const gamesUrl =
    `https://lichess.org/api/games/user/${encodeURIComponent(lower)}` +
    `?max=80&rated=true&ongoing=false&finished=true&opening=true&perfType=${speed}`;

  const timeout = AbortSignal.timeout(FETCH_TIMEOUT_MS);
  const combined = signal ? AbortSignal.any([signal, timeout]) : timeout;

  const profile = await fetchJson(profileUrl, "application/json", signal);
  const gamesText = await fetch(gamesUrl, {
    signal: combined,
    headers: { Accept: "application/x-ndjson" },
  }).then(async (r) => {
    if (r.status === 429)
      throw new Error("Lichess rate limit hit. Wait a minute and try again.");
    if (!r.ok) return "";
    return r.text();
  });

  const formats: Record<PredictorSpeed, FormatSnapshot> = {
    bullet: safeLichessFormat(profile?.perfs?.bullet),
    blitz: safeLichessFormat(profile?.perfs?.blitz),
    rapid: safeLichessFormat(profile?.perfs?.rapid),
  };

  const games: ParsedGame[] = [];
  for (const line of gamesText.split("\n")) {
    if (!line.trim()) continue;
    try {
      const g = JSON.parse(line);
      if (
        g?.variant !== "standard" ||
        g.speed !== speed ||
        g.rated !== true ||
        (g.perf && g.perf !== speed) ||
        ["created", "started", "aborted", "noStart"].includes(g.status)
      )
        continue;
      if (
        ![g.players?.white, g.players?.black].some(
          (p) => (p?.user?.id || p?.user?.name)?.toLowerCase() === lower,
        )
      )
        continue;
      const whiteName = String(
        g.players?.white?.user?.id || g.players?.white?.user?.name || "",
      ).toLowerCase();
      const isWhite = whiteName === lower;
      const me = isWhite ? g.players?.white : g.players?.black;
      const opp = isWhite ? g.players?.black : g.players?.white;
      const winner = g.winner as "white" | "black" | undefined;
      const result: GameResult = !winner
        ? "draw"
        : (winner === "white") === isWhite
          ? "win"
          : "loss";
      const movesStr = typeof g.moves === "string" ? g.moves.trim() : "";
      const plies = movesStr ? movesStr.split(/\s+/).length : 0;
      const inc = Number(g.clock?.increment || 0);
      games.push({
        endTime: Number(g.lastMoveAt || g.createdAt || 0),
        color: isWhite ? "white" : "black",
        result,
        playerRating: Number(me?.rating || 0),
        opponent: String(opp?.user?.name || opp?.user?.id || "Anonymous"),
        opponentRating: Number(opp?.rating || 0),
        moves: Math.ceil(plies / 2),
        termination: parseLichessTermination(String(g.status || "")),
        line: movesStr.split(/\s+/).slice(0, 8).join(" "),
        openingEco: String(g.opening?.eco || ""),
        openingName: String(g.opening?.name || "").slice(0, 42),
        timeControl: g.clock ? `${g.clock.initial}+${inc}` : "",
        hasIncrement: inc > 0,
        url: `https://lichess.org/${g.id}`,
      });
    } catch {
      /* skip malformed ndjson line */
    }
  }

  const fmt = formats[speed];
  games.sort((a, b) => b.endTime - a.endTime);
  const currentRating = (fmt.games && fmt.rating) || games[0]?.playerRating;
  if (!currentRating)
    throw new Error(
      `No Lichess ${speed} rating for ${rawName}. Try another format.`,
    );
  const joined = Number.isFinite(profile?.createdAt)
    ? Number(profile.createdAt)
    : null;

  const statusFlag: PlayerSnapshot["statusFlag"] = profile?.tosViolation
    ? "fair_play"
    : profile?.disabled
      ? "closed"
      : "ok";

  return {
    platform: "lichess",
    username: lower,
    displayName: String(profile?.username || rawName.trim()),
    avatar: null,
    title: typeof profile?.title === "string" ? profile.title : null,
    joined,
    ageDays: joined
      ? Math.max(0, Math.floor((Date.now() - joined) / 86400000))
      : null,
    speed,
    currentRating,
    rd: fmt.rd ?? 70,
    peakRating: null,
    totalFormatGames: fmt.games || games.length,
    careerWinRate: null,
    formats,
    games,
    profileUrl: `https://lichess.org/@/${encodeURIComponent(lower)}`,
    statusFlag,
  };
}

// Reuse the same cached, format-filtered import as Cheat Detect when an
// archive cannot be reached from the browser. Never retry a rate limit.
async function archiveSnapshot(
  platform: PredictorPlatform,
  username: string,
  speed: PredictorSpeed,
  signal?: AbortSignal,
) {
  const player = username.toLowerCase();
  const site = platform === "lichess" ? "Lichess" : "Chess.com";
  const params = new URLSearchParams({ player, platform: site, speed });
  const rows = await fetchJson(
    "/api/game-import?" + params,
    "application/json",
    signal,
  );
  const games: ParsedGame[] = [];
  let displayName = username;
  for (const row of rows) {
    if (row.platform !== site || row.speed !== speed || !row.pgn) continue;
    const h = parsePgnHeaders(row.pgn);
    if (
      ![h.White, h.Black].some((n) => n?.toLowerCase() === player) ||
      !["1-0", "0-1", "1/2-1/2"].includes(h.Result)
    )
      continue;
    const white = h.White.toLowerCase() === player;
    displayName = white ? h.White : h.Black;
    const moves = mainLine(row.pgn);
    const tc = h.TimeControl || "";
    const endTime = Date.parse(
      (h.EndDate || h.UTCDate || h.Date || "").split(".").join("-") +
        "T" +
        (h.EndTime || h.UTCTime || "00:00:00") +
        "Z",
    );
    if (!Number.isFinite(endTime)) continue;
    const termination = h.Termination || "";
    games.push({
      color: white ? "white" : "black",
      endTime,
      result:
        h.Result === "1/2-1/2"
          ? "draw"
          : (h.Result === "1-0") === white
            ? "win"
            : "loss",
      opponent: white ? h.Black : h.White,
      playerRating: Number(white ? row.whiteRating : row.blackRating) || 0,
      opponentRating: Number(white ? row.blackRating : row.whiteRating) || 0,
      moves: Math.ceil(moves.length / 2),
      line: moves.slice(0, 8).join(" "),
      openingEco: h.ECO || "",
      openingName:
        h.Opening || h.ECOUrl?.split("/").pop()?.replace(/-/g, " ") || "",
      timeControl: tc,
      hasIncrement: Number(tc.split("+")[1]) > 0,
      url: row.url,
      termination: /time forfeit|on time/i.test(termination)
        ? "timeout"
        : /resign/i.test(termination)
          ? "resign"
          : /checkmate/i.test(termination)
            ? "checkmate"
            : "other",
    });
  }
  games.sort((a, b) => b.endTime - a.endTime);
  const rating = games[0]?.playerRating;
  if (!rating) return null;
  const formats = {
    bullet: safeChesscomFormat(null),
    blitz: safeChesscomFormat(null),
    rapid: safeChesscomFormat(null),
  };
  formats[speed].rating = rating;
  return {
    platform,
    username: player,
    displayName,
    avatar: null,
    title: null,
    joined: null,
    ageDays: null,
    speed,
    currentRating: rating,
    rd: 120,
    peakRating: null,
    totalFormatGames: 0,
    careerWinRate: null,
    formats,
    games,
    profileUrl:
      (platform === "lichess"
        ? "https://lichess.org/@/"
        : "https://www.chess.com/member/") + player,
    statusFlag: "ok",
    archiveOnly: true,
  } satisfies PlayerSnapshot;
}

export async function fetchPlayerSnapshot(
  platform: PredictorPlatform,
  username: string,
  speed: PredictorSpeed,
  signal?: AbortSignal,
): Promise<PlayerSnapshot> {
  const clean = username.trim();
  if (!/^[-A-Za-z0-9_]{2,32}$/.test(clean)) {
    throw new Error(`Invalid username: "${clean}"`);
  }
  let profile: PlayerSnapshot | undefined;
  let failure: unknown;
  try {
    profile =
      platform === "lichess"
        ? await fetchLichessPlayer(clean, speed, signal)
        : await fetchChesscomPlayer(clean, speed, signal);
    if (profile.games.length) return profile;
  } catch (err) {
    if (
      signal?.aborted ||
      (err instanceof Error && /rate limit|Player not found/.test(err.message))
    )
      throw err;
    failure = err;
  }
  signal?.throwIfAborted();
  try {
    const fallback = await archiveSnapshot(platform, clean, speed, signal);
    if (fallback)
      return profile ? { ...profile, games: fallback.games } : fallback;
  } catch (err) {
    if (
      signal?.aborted ||
      (err instanceof Error && /rate limit|Player not found/.test(err.message))
    )
      throw err;
  }
  if (profile) return profile;
  if (failure instanceof Error && /rating for/.test(failure.message))
    throw failure;
  throw new Error(
    "Could not load " +
      clean +
      "’s " +
      speed +
      " history. Please try again shortly.",
  );
}
