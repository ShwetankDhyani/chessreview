import { safeGetJson, safeSetItem } from "../utils/safeStorage";

export const formats = ["standard", "rapid", "blitz"] as const;
export type Format = (typeof formats)[number];
export type Profile = {
  id: number;
  name: string;
  federation: string;
  title: string;
  inactive: boolean;
  checked: number;
} & Record<Format, number | null>;

const cacheKey = "cr_fide_profiles_v1";
const day = 86400000;
export const isStale = (p: Profile) => Date.now() - p.checked >= day;

function profile(data: unknown, checked = Date.now()): Profile | null {
  if (!data || typeof data !== "object") return null;
  const row = data as Record<string, unknown>;
  if (
    typeof row.id !== "number" ||
    !Number.isSafeInteger(row.id) ||
    row.id <= 0 ||
    typeof row.name !== "string" ||
    !row.name.trim()
  )
    return null;
  const rating = (v: unknown) =>
    typeof v === "number" && Number.isInteger(v) && v > 0 && v < 4000
      ? v
      : null;
  return {
    id: row.id,
    name: row.name,
    checked,
    federation: typeof row.federation === "string" ? row.federation : "",
    title: typeof row.title === "string" ? row.title : "",
    inactive: row.inactive === true,
    standard: rating(row.standard),
    rapid: rating(row.rapid),
    blitz: rating(row.blitz),
  };
}

export function recentProfiles(): Profile[] {
  const rows = safeGetJson<Profile[]>(cacheKey, []);
  if (!Array.isArray(rows)) return [];
  return rows
    .flatMap((row) => {
      if (
        !Number.isFinite(row?.checked) ||
        row.checked > Date.now() ||
        Date.now() - row.checked >= 30 * day
      )
        return [];
      const valid = profile(row, row.checked);
      return valid ? [valid] : [];
    })
    .slice(0, 24);
}

export function remember(p: Profile) {
  const rows = recentProfiles().filter((row) => row.id !== p.id);
  safeSetItem(cacheKey, JSON.stringify([p, ...rows].slice(0, 24)));
}

// Serialize lookups across the two search fields and respect directory cooldowns.
let queue = Promise.resolve();
let retryAt = 0;
async function request(path: string, signal: AbortSignal): Promise<unknown> {
  const job = queue.then(async () => {
    signal.throwIfAborted();
    if (Date.now() < retryAt)
      throw new Error("Too many directory searches. Try again in a minute.");
    const controller = new AbortController();
    const cancel = () => controller.abort();
    signal.addEventListener("abort", cancel);
    const timer = setTimeout(cancel, 10000);
    try {
      const response = await fetch(
        "https://lichess.org/api/fide/player" + path,
        { signal: controller.signal },
      );
      if (response.status === 404) return null;
      if (response.status === 429) {
        retryAt =
          Date.now() +
          Math.max(60, Number(response.headers.get("Retry-After")) || 0) * 1000;
        throw new Error("Too many directory searches. Try again in a minute.");
      }
      if (!response.ok) throw new Error();
      return await response.json();
    } catch (error) {
      signal.throwIfAborted();
      if (Date.now() < retryAt) throw error;
      throw new Error("The FIDE directory is unavailable. Try again shortly.");
    } finally {
      clearTimeout(timer);
      signal.removeEventListener("abort", cancel);
    }
  });
  queue = job.then(
    () => {},
    () => {},
  );
  return job;
}

export async function searchFide(query: string, signal: AbortSignal) {
  const rows = await request("?q=" + encodeURIComponent(query.trim()), signal);
  if (!Array.isArray(rows)) return [];
  return rows
    .map((row) => profile(row))
    .filter((p): p is Profile => !!p)
    .slice(0, 12);
}

export function fideId(input: string) {
  const match = input
    .trim()
    .match(/^(?:https?:\/\/ratings\.fide\.com\/profile\/)?(\d{1,10})\/?$/i);
  return match ? Number(match[1]) : 0;
}

export async function getFide(
  id: number,
  signal: AbortSignal,
): Promise<Profile> {
  if (!Number.isSafeInteger(id) || id <= 0)
    throw new Error("Choose a player or enter a FIDE ID.");
  const saved = recentProfiles().find((p) => p.id === id);
  if (saved && !isStale(saved)) return saved;
  let data;
  try {
    data = await request("/" + id, signal);
  } catch (error) {
    if (saved && !signal.aborted) return saved;
    throw error;
  }
  const player = profile(data);
  if (!player || player.id !== id)
    throw new Error("Could not verify FIDE ID " + id + ". Check the number.");
  remember(player);
  return player;
}

// Logistic Elo expectation, not FIDE's official rating-change calculation.
export function project(a: Profile, b: Profile, format: Format) {
  if (a.id === b.id) throw new Error("Choose two different FIDE players.");
  const ra = a[format],
    rb = b[format];
  if (!ra || !rb) return null;
  const tenths = Math.round(100 / (1 + 10 ** ((rb - ra) / 400)));
  return { a: tenths / 10, b: (100 - tenths) / 10, gap: Math.abs(ra - rb) };
}

export type History = Record<Format, number[]>;
export async function fideHistory(
  id: number,
  signal: AbortSignal,
): Promise<History> {
  const key = "cr_fide_history_v1";
  type Snapshot = { id: number; checked: number; history: History };
  const cache = () => {
    const rows = safeGetJson<Snapshot[]>(key, []);
    return Array.isArray(rows)
      ? rows.filter(
          (r) =>
            r &&
            r.checked <= Date.now() &&
            Date.now() - r.checked < day &&
            formats.every((f) => Array.isArray(r.history?.[f])),
        )
      : [];
  };
  const saved = cache().find((r) => r.id === id);
  if (saved) return saved.history;
  const json = (await request("/" + id + "/ratings", signal)) as Record<
    string,
    unknown
  >;
  const history: History = { standard: [], rapid: [], blitz: [] };
  for (const f of formats) {
    const rows = json?.[f];
    if (Array.isArray(rows))
      history[f] = rows
        .filter(
          (v) =>
            Number.isInteger(v) &&
            v > 1900000000 &&
            v % 10000 > 0 &&
            v % 10000 < 4000,
        )
        .slice(-15);
  }
  safeSetItem(
    key,
    JSON.stringify(
      [
        { id, checked: Date.now(), history },
        ...cache().filter((r) => r.id !== id),
      ].slice(0, 24),
    ),
  );
  return history;
}
