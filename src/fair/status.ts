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
  if (cache.size > 200)
    cache.delete(cache.keys().next().value as string);
}

// Chess.com reports status strings like "basic", "premium" or
// "closed:fair_play_violations"; Lichess sets tosViolation for engine marks
// and disabled for closed accounts. A profile that no longer resolves was
// closed or removed by the platform.
function classify(platform: string, r: Response, d: Record<string, unknown>) {
  // A profile that no longer resolves was closed or removed by the platform.
  if (r.status === 404) return "closed" as BanStatus;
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
  const list = [
    ...new Set(names.map((n) => n.toLowerCase())),
  ]
    .filter((n) => /^[-a-z0-9_]{2,30}$/.test(n))
    .slice(0, 40);
  const pending: string[] = [];
  for (const name of list) {
    const hit = cache.get(name);
    if (hit && hit.expires > now) statuses[name] = hit.status;
    else pending.push(name);
  }
  for (let i = 0; i < pending.length; i += 5)
    await Promise.all(
      pending.slice(i, i + 5).map(async (name) => {
        if (signal?.aborted) return;
        const url =
          (platform === "Lichess"
            ? "https://lichess.org/api/user/"
            : "https://api.chess.com/pub/player/") + name;
        try {
          const r = await fetch(url, { signal });
          // A missing profile is itself an answer: the account is gone.
          const d = r.status === 404 ? {} : await r.json();
          const status = r.ok || r.status === 404 ? classify(platform, r, d) : null;
          if (!status) throw Error("unavailable");
          remember(name, status);
          statuses[name] = status;
        } catch {
          if (!signal?.aborted) failed.push(name);
        }
      }),
    );
  return { statuses, failed };
}

// The scanned player's own account status: the most decisive public fact
// about them, checked automatically after every scan.
export async function accountStatus(
  platform: string,
  name: string,
  signal?: AbortSignal,
): Promise<BanStatus | null> {
  const key = "__player__" + name.toLowerCase();
  const hit = cache.get(key);
  if (hit && hit.expires > Date.now()) return hit.status;
  const url =
    (platform === "Lichess"
      ? "https://lichess.org/api/user/"
      : "https://api.chess.com/pub/player/") + name.toLowerCase();
  try {
    const r = await fetch(url, { signal });
    if (r.status === 404) return "closed";
    if (!r.ok) throw Error("unavailable");
    const status = classify(platform, r, await r.json());
    remember(key, status);
    return status;
  } catch {
    return null;
  }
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
    const status = classify(platform, r, u);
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
          ? "Closed by the platform for fair play violations"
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
