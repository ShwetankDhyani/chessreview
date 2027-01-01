// Public account-status lookups, made straight from the visitor's browser.
// Both platforms allow cross-origin reads, and using the visitor's own
// connection avoids serverless egress blocks and shared-IP rate limits.
// The server proxy (/api/game-import?view=opponents) stays as a fallback for
// browsers that block third-party requests.
export type BanStatus = "fair_play" | "closed" | "ok";

const CACHE_MS = 10 * 60 * 1000;
const cache = new Map<string, { status: BanStatus; expires: number }>();

function remember(name: string, status: BanStatus) {
  cache.set(name, { status, expires: Date.now() + CACHE_MS });
  if (cache.size > 200) cache.delete(cache.keys().next().value as string);
}

// Missing profiles cannot establish closure.
function classify(platform: string, d: Record<string, unknown>) {
  if (platform === "Lichess")
    return d.tosViolation
      ? ("fair_play" as BanStatus)
      : d.disabled
        ? ("closed" as BanStatus)
        : ("ok" as BanStatus);
  const status = String(d.status || "");
  return status.startsWith("closed")
    ? status.includes("fair_play")
      ? ("fair_play" as BanStatus)
      : ("closed" as BanStatus)
    : ("ok" as BanStatus);
}

export async function opponentStatus(
  platform: string,
  names: string[],
  signal?: AbortSignal,
): Promise<{ statuses: Record<string, BanStatus>; failed: string[] }> {
  const statuses: Record<string, BanStatus> = {};
  const failed: string[] = [];
  const now = Date.now();
  const list = [...new Set(names.map((n) => n.toLowerCase()))]
    .filter((n) => /^[-a-z0-9_]{2,30}$/.test(n))
    .slice(0, 40);
  const pending: string[] = [];
  for (const name of list) {
    const hit = cache.get(platform + ":" + name);
    if (hit && hit.expires > now) statuses[name] = hit.status;
    else pending.push(name);
  }
  for (const name of pending) {
    if (signal?.aborted) break;
    const url =
      (platform === "Lichess"
        ? "https://lichess.org/api/user/"
        : "https://api.chess.com/pub/player/") + name;
    try {
      const r = await fetch(url, { signal });
      if (r.status === 429) break;
      if (!r.ok) throw Error("unavailable");
      const d = await r.json();
      const status = classify(platform, d);
      if (!status) throw Error("unavailable");
      remember(platform + ":" + name, status);
      statuses[name] = status;
    } catch {
      if (!signal?.aborted) failed.push(name);
    }
  }
  return { statuses, failed };
}

// The scanned player's own account status: the most decisive public fact
// about them, checked automatically after every scan.
export async function accountStatus(
  platform: string,
  name: string,
  signal?: AbortSignal,
): Promise<BanStatus | null> {
  const key = platform + ":" + name.toLowerCase();
  const hit = cache.get(key);
  if (hit && hit.expires > Date.now()) return hit.status;
  const url =
    (platform === "Lichess"
      ? "https://lichess.org/api/user/"
      : "https://api.chess.com/pub/player/") + name.toLowerCase();
  try {
    const r = await fetch(url, { signal });
    if (r.status === 404 || r.status === 429) return null;
    if (!r.ok) throw Error("unavailable");
    const status = classify(platform, await r.json());
    remember(key, status);
    return status;
  } catch {
    if (signal?.aborted) return null;
    try {
      const params = new URLSearchParams({
        view: "opponents",
        platform,
        names: name.toLowerCase(),
      });
      const fallback = await fetch("/api/game-import?" + params, { signal });
      if (!fallback.ok) return null;
      const value = (await fallback.json())[name.toLowerCase()];
      if (value !== "fair_play" && value !== "closed" && value !== "ok")
        return null;
      remember(key, value);
      return value;
    } catch {
      return null;
    }
  }
}

export type AccountContext = {
  rating: number | null;
  status: BanStatus | null;
  joined: number | null;
  ageDays: number | null;
  games: number | null;
  winRate: number | null;
  title: string | null;
};

/**
 * Fetch the scanned player's public status + age / games / win-rate context
 * straight from Chess.com or Lichess (with proxy fallback for status).
 */
export async function accountContext(
  platform: string,
  name: string,
  speed: string,
  signal?: AbortSignal,
): Promise<AccountContext> {
  const lower = name.toLowerCase();
  const base: AccountContext = {
    rating: null,
    status: null,
    joined: null,
    ageDays: null,
    games: null,
    winRate: null,
    title: null,
  };
  const now = Date.now();
  if (platform === "Lichess") {
    try {
      const r = await fetch("https://lichess.org/api/user/" + lower, {
        signal,
      });
      if (r.ok) {
        const u = await r.json();
        const status = classify(platform, u);
        remember(platform + ":" + lower, status);
        const joined = Number.isFinite(u.createdAt)
          ? Number(u.createdAt)
          : null;
        const perf = u.perfs?.[speed];
        return {
          status,
          joined,
          ageDays:
            joined != null
              ? Math.max(0, Math.floor((now - joined) / 86400000))
              : null,
          games: Number.isInteger(perf?.games) ? perf.games : null,
          rating: Number.isInteger(perf?.rating) ? perf.rating : null,
          // count.win covers all formats. A format win rate isn't in this response.
          winRate: null,
          title: u.title || null,
        };
      }
    } catch {
      /* fallback below */
    }
    return { ...base, status: await accountStatus(platform, name, signal) };
  }
  // Chess.com: fetch player profile and stats in parallel.
  try {
    const [pr, sr] = await Promise.all([
      fetch("https://api.chess.com/pub/player/" + lower, { signal }),
      fetch("https://api.chess.com/pub/player/" + lower + "/stats", {
        signal,
      }).catch(() => null),
    ]);
    if (pr.ok) {
      const u = await pr.json();
      const status = classify(platform, u);
      remember(platform + ":" + lower, status);
      const joined = Number.isFinite(u.joined) ? Number(u.joined) * 1000 : null;
      let rating: number | null = null;
      let games: number | null = null;
      let winRate: number | null = null;
      if (sr?.ok) {
        const stats = await sr.json();
        const perf = stats?.["chess_" + speed];
        rating = Number.isInteger(perf?.last?.rating) ? perf.last.rating : null;
        const rec = perf?.record;
        if (rec) {
          const w = Number(rec.win || 0);
          const l = Number(rec.loss || 0);
          const d = Number(rec.draw || 0);
          const total = w + l + d;
          if (total > 0) {
            games = total;
            winRate = Math.round((100 * w) / total);
          }
        }
      }
      return {
        status,
        joined,
        ageDays:
          joined != null
            ? Math.max(0, Math.floor((now - joined) / 86400000))
            : null,
        games,
        rating,
        winRate,
        title: u.title || null,
      };
    }
  } catch {
    /* fallback below */
  }
  return { ...base, status: await accountStatus(platform, name, signal) };
}

export function statusLabel(platform: string, status: string | null) {
  if (status === "fair_play")
    return platform === "Lichess"
      ? "Lichess marked a terms violation"
      : "Chess.com closed this account for fair-play violations";
  if (status === "closed")
    return (
      platform + " reports a closed account. No fair-play reason was confirmed."
    );
  if (status === "ok")
    return platform + " returned no public closure or violation flag.";
  return status === "unavailable"
    ? "Account status unavailable"
    : "Checking account status…";
}

// The player's own profile, for the account panel.
export async function playerProfile(
  platform: string,
  name: string,
): Promise<{
  joined: number | null;
  games: number | null;
  title: string | null;
  status: string | null;
}> {
  const url =
    (platform === "Lichess"
      ? "https://lichess.org/api/user/"
      : "https://api.chess.com/pub/player/") + name.toLowerCase();
  try {
    const r = await fetch(url);
    if (!r.ok) throw Error();
    const u = await r.json();
    const status = classify(platform, u);
    return {
      joined:
        platform === "Lichess"
          ? (u.createdAt ?? null)
          : Number.isFinite(u.joined)
            ? u.joined * 1000
            : null,
      games:
        platform === "Lichess" && Number.isInteger(u.count?.all)
          ? u.count.all
          : null,
      title: u.title || null,
      status:
        status === "fair_play"
          ? statusLabel(platform, status)
          : status === "closed"
            ? "Account closed"
            : null,
    };
  } catch {
    // Fall back to the server proxy for blocked browsers.
    const params = new URLSearchParams({
      player: name.toLowerCase(),
      platform,
      speed: "blitz",
      view: "profile",
    });
    const r = await fetch("/api/game-import?" + params);
    if (!r.ok) throw Error("Profile unavailable");
    return r.json();
  }
}
