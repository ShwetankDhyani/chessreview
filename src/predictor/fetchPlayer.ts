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
  termination: "checkmate" | "resign" | "timeout" | "abandon" | "draw" | "other";
  openingEco: string;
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
  statusFlag: "fair_play" | "closed" | "ok";
};

const FETCH_TIMEOUT_MS = 12_000;

async function fetchJson(url: string, accept = "application/json", signal?: AbortSignal) {
  const timeout = AbortSignal.timeout(FETCH_TIMEOUT_MS);
  const combined = signal ? AbortSignal.any([signal, timeout]) : timeout;
  const r = await fetch(url, { signal: combined, headers: { Accept: accept } });
  if (r.status === 404) throw new Error("Player not found on this platform.");
  if (r.status === 429) throw new Error("Platform rate limit hit. Wait a minute and try again.");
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
  if (["agreed", "repetition", "stalemate", "insufficient", "50move", "timevsinsufficient"].includes(s))
    return "draw";
  return "other";
}

function parseLichessTermination(status: string): ParsedGame["termination"] {
  const s = (status || "").toLowerCase();
  if (s === "mate") return "checkmate";
  if (s === "resign") return "resign";
  if (s === "outoftime" || s === "timeout") return "timeout";
  if (["draw", "stalemate", "repetition", "insufficient", "fifty"].includes(s)) return "draw";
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
  const [profile, stats, archivesRes] = await Promise.all([
    fetchJson(base, "application/json", signal),
    fetchJson(`${base}/stats`, "application/json", signal),
    fetchJson(`${base}/games/archives`, "application/json", signal),
  ]);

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
      const list = Array.isArray(monthData?.games) ? [...monthData.games].reverse() : [];
      for (const g of list) {
        if (!g?.rated || g.rules !== "chess" || g.time_class !== speed) continue;
        const isWhite = String(g.white?.username || "").toLowerCase() === lower;
        const me = isWhite ? g.white : g.black;
        const opp = isWhite ? g.black : g.white;
        const myRes = String(me?.result || "");
        const oppRes = String(opp?.result || "");
        const result: GameResult =
          myRes === "win"
            ? "win"
            : ["checkmated", "timeout", "resigned", "abandoned", "lose"].includes(myRes)
              ? "loss"
              : "draw";
        const headers = g.pgn ? parsePgnHeaders(g.pgn) : {};
        const ecoUrl = String(headers.ECOUrl || "");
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
          openingEco: headers.ECO || "",
          openingName: openingName.slice(0, 42),
          timeControl: tc,
          hasIncrement: tc.includes("+"),
          url: String(g.url || ""),
        });
        if (games.length >= 80) break;
      }
    } catch {
      /* tolerate partial month fetch failure */
    }
  }

  const fmt = formats[speed];
  const currentRating =
    fmt.rating ?? games[0]?.playerRating ?? formats.blitz.rating ?? formats.rapid.rating ?? 1200;
  const joined = Number.isFinite(profile?.joined) ? Number(profile.joined) * 1000 : null;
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
    ageDays: joined ? Math.max(0, Math.floor((Date.now() - joined) / 86400000)) : null,
    speed,
    currentRating,
    rd: fmt.rd ?? 70,
    peakRating: fmt.best,
    totalFormatGames: fmt.games || games.length,
    careerWinRate: fmt.games > 0 ? Math.round((100 * fmt.wins) / fmt.games) : null,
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

  const [profile, gamesText] = await Promise.all([
    fetchJson(profileUrl, "application/json", signal),
    fetch(gamesUrl, {
      signal: combined,
      headers: { Accept: "application/x-ndjson" },
    }).then(async (r) => {
      if (r.status === 429) throw new Error("Lichess rate limit hit. Wait a minute and try again.");
      if (!r.ok) return "";
      return r.text();
    }),
  ]);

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
      if (g?.variant !== "standard") continue;
      const whiteName = String(g.players?.white?.user?.id || g.players?.white?.user?.name || "").toLowerCase();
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
  const currentRating =
    fmt.rating ?? games[0]?.playerRating ?? formats.blitz.rating ?? formats.rapid.rating ?? 1500;
  const joined = Number.isFinite(profile?.createdAt) ? Number(profile.createdAt) : null;
  const countAll = Number(profile?.count?.all || 0);
  const countWin = Number(profile?.count?.win || 0);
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
    ageDays: joined ? Math.max(0, Math.floor((Date.now() - joined) / 86400000)) : null,
    speed,
    currentRating,
    rd: fmt.rd ?? 70,
    peakRating: null,
    totalFormatGames: fmt.games || games.length,
    careerWinRate: countAll > 0 ? Math.round((100 * countWin) / countAll) : null,
    formats,
    games,
    profileUrl: `https://lichess.org/@/${encodeURIComponent(lower)}`,
    statusFlag,
  };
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
  return platform === "lichess"
    ? fetchLichessPlayer(clean, speed, signal)
    : fetchChesscomPlayer(clean, speed, signal);
}
