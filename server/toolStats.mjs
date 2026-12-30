/**
 * Cheat Detect & Match Predictor analytics + legacy H2H purge.
 *
 * Works seamlessly with both updated engine servers (/stats/tool) and older
 * engine servers (fallback to /stats/prep tagged with source="cheat"|"predictor").
 */

import {
  engineStatsUrl,
  geoFromHeaders,
  isSupabaseConfigured,
} from "./reviewStats.mjs";

const MAX_NAME = 64;
const LOOKUP_CACHE_PREFIX = "lookup_event:";

export { geoFromHeaders };

function clip(value, max = MAX_NAME) {
  if (value == null) return null;
  const s = String(value).trim();
  if (!s) return null;
  return s.slice(0, max);
}

function intOrNull(value) {
  if (value == null || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? Math.round(n) : null;
}

function floatOrNull(value) {
  if (value == null || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? Math.round(n * 10) / 10 : null;
}

export function isToolSource(source) {
  const s = String(source ?? "").trim().toLowerCase();
  return s === "cheat" || s === "predictor";
}

export function isLegacyH2hSource(source) {
  const s = String(source ?? "").trim().toLowerCase();
  if (s === "cheat" || s === "predictor") return false;
  return true;
}

export function emptyToolsAdminStats() {
  return {
    totalRuns: 0,
    cheatScans: 0,
    predictorRuns: 0,
    countryCount: 0,
    countries: [],
    byPlatform: [],
    bySpeed: [],
    avgDurationMs: null,
    recent: [],
    recentTotal: 0,
    legacyH2hCount: 0,
  };
}

export function normalizeToolPayload(body = {}, geo = {}) {
  const rawTool = String(body.tool ?? body.source ?? "").trim().toLowerCase();
  const tool = rawTool === "predictor" ? "predictor" : rawTool === "cheat" ? "cheat" : null;
  if (!tool) {
    throw new Error("Invalid tool (expected 'cheat' or 'predictor')");
  }

  return {
    tool,
    username: clip(body.username, MAX_NAME) ?? "Unknown",
    opponent_username: clip(
      body.opponentUsername ?? body.opponent_username ?? body.selfUsername,
      MAX_NAME
    ),
    platform: clip(body.platform, 16)?.toLowerCase() ?? "unknown",
    speed: clip(body.speed, 16)?.toLowerCase() ?? null,
    sample_size: intOrNull(body.sampleSize ?? body.sample_size),
    score: intOrNull(body.score),
    verdict: clip(body.verdict, 40),
    a_win_pct: floatOrNull(body.aWinPct ?? body.a_win_pct),
    b_win_pct: floatOrNull(body.bWinPct ?? body.b_win_pct),
    duration_ms: intOrNull(body.durationMs ?? body.duration_ms),
    timezone: clip(body.timezone, 64),
    locale: clip(body.locale, 16),
    country_code:
      clip(body.countryCode ?? body.country_code, 8) ?? geo.country_code,
    region: clip(body.region, 80) ?? geo.region,
    city: clip(body.city, 80) ?? geo.city,
    latitude: geo.latitude ?? null,
    longitude: geo.longitude ?? null,
    created_at: new Date().toISOString(),
  };
}

/** Encode a tool row into the legacy /stats/prep shape for older engine VMs. */
export function toolRowToCompatPrepPayload(row) {
  let meta = row.speed ? `spd=${row.speed}` : "";
  if (row.tool === "cheat" && row.score != null) {
    meta = [meta, `sc=${row.score}`, row.verdict ? `v=${row.verdict}` : ""]
      .filter(Boolean)
      .join(";");
  } else if (row.tool === "predictor" && row.a_win_pct != null && row.b_win_pct != null) {
    meta = [meta, `a=${row.a_win_pct}`, `b=${row.b_win_pct}`]
      .filter(Boolean)
      .join(";");
  }

  return {
    username: row.username,
    platform: row.platform,
    self_username: row.opponent_username ?? null,
    self_platform: row.opponent_username ? row.platform : null,
    compare: row.tool === "predictor",
    compare_skipped: false,
    compare_skip_reason: clip(meta, 40),
    cache_hit: null,
    self_cache_hit: null,
    sample_size: row.sample_size,
    self_sample_size: null,
    duration_ms: row.duration_ms,
    timezone: row.timezone,
    locale: row.locale,
    source: row.tool,
    country_code: row.country_code,
    region: row.region,
    city: row.city,
    latitude: row.latitude,
    longitude: row.longitude,
  };
}

function parseCompatMeta(raw) {
  const out = {};
  if (!raw || typeof raw !== "string") return out;
  for (const part of raw.split(";")) {
    const idx = part.indexOf("=");
    if (idx <= 0) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (k === "spd") out.speed = v;
    else if (k === "sc") out.score = intOrNull(v);
    else if (k === "v") out.verdict = v;
    else if (k === "a") out.a_win_pct = floatOrNull(v);
    else if (k === "b") out.b_win_pct = floatOrNull(v);
  }
  return out;
}

/** Convert a stored tool event OR tagged prep event into a unified RecentToolEventRow. */
export function normalizeStoredToolEvent(raw) {
  if (!raw || typeof raw !== "object") return null;
  const toolRaw = String(raw.tool ?? raw.source ?? "").trim().toLowerCase();
  if (toolRaw !== "cheat" && toolRaw !== "predictor") return null;
  const meta = parseCompatMeta(raw.compare_skip_reason);
  return {
    created_at: raw.created_at ?? raw.looked_up_at ?? new Date().toISOString(),
    tool: toolRaw,
    username: raw.username ?? "Unknown",
    opponent_username: raw.opponent_username ?? raw.self_username ?? null,
    platform: raw.platform ?? "unknown",
    speed: raw.speed ?? meta.speed ?? null,
    sample_size: raw.sample_size ?? null,
    score: raw.score ?? meta.score ?? null,
    verdict: raw.verdict ?? meta.verdict ?? null,
    a_win_pct: raw.a_win_pct ?? meta.a_win_pct ?? null,
    b_win_pct: raw.b_win_pct ?? meta.b_win_pct ?? null,
    duration_ms: raw.duration_ms ?? null,
    country_code: raw.country_code ?? null,
    region: raw.region ?? null,
    city: raw.city ?? null,
  };
}

export function aggregateToolEvents(rawEvents, legacyH2hCount = 0) {
  const events = [];
  for (const r of Array.isArray(rawEvents) ? rawEvents : []) {
    const norm = normalizeStoredToolEvent(r);
    if (norm) events.push(norm);
  }
  events.sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));

  const countriesMap = new Map();
  const platformMap = new Map();
  const speedMap = new Map();
  let cheatScans = 0;
  let predictorRuns = 0;
  let durationSum = 0;
  let durationCount = 0;

  for (const e of events) {
    if (e.tool === "cheat") cheatScans += 1;
    else if (e.tool === "predictor") predictorRuns += 1;
    if (e.country_code) {
      countriesMap.set(e.country_code, (countriesMap.get(e.country_code) ?? 0) + 1);
    }
    const platform = e.platform || "unknown";
    platformMap.set(platform, (platformMap.get(platform) ?? 0) + 1);
    if (e.speed) {
      speedMap.set(e.speed, (speedMap.get(e.speed) ?? 0) + 1);
    }
    if (e.duration_ms != null) {
      durationSum += e.duration_ms;
      durationCount += 1;
    }
  }

  return {
    totalRuns: events.length,
    cheatScans,
    predictorRuns,
    countryCount: countriesMap.size,
    countries: [...countriesMap.entries()]
      .map(([countryCode, count]) => ({ countryCode, count }))
      .sort((a, b) => b.count - a.count),
    byPlatform: [...platformMap.entries()]
      .map(([platform, count]) => ({ platform, count }))
      .sort((a, b) => b.count - a.count),
    bySpeed: [...speedMap.entries()]
      .map(([speed, count]) => ({ speed, count }))
      .sort((a, b) => b.count - a.count),
    avgDurationMs: durationCount ? Math.round(durationSum / durationCount) : null,
    recent: events,
    recentTotal: events.length,
    legacyH2hCount,
  };
}

/**
 * Derive unified `tools` stats from whatever came back in `stats` (native
 * `stats.tools` + any tagged `cheat`/`predictor` rows inside `stats.prep.recent`),
 * and count remaining legacy H2H records.
 */
export function extractToolsAndLegacyCount(stats) {
  const seenKeys = new Set();
  const collected = [];
  const pushUnique = (raw) => {
    const norm = normalizeStoredToolEvent(raw);
    if (!norm) return;
    const key = `${norm.tool}|${norm.created_at}|${norm.username}|${norm.opponent_username ?? ""}`;
    if (seenKeys.has(key)) return;
    seenKeys.add(key);
    collected.push(norm);
  };

  if (Array.isArray(stats?.tools?.recent)) {
    for (const r of stats.tools.recent) pushUnique(r);
  }
  let legacyPrepCount = 0;
  if (Array.isArray(stats?.prep?.recent)) {
    for (const r of stats.prep.recent) {
      if (isToolSource(r?.source)) {
        pushUnique(r);
      } else {
        legacyPrepCount += 1;
      }
    }
  }
  const reportedLegacy = Number(stats?.tools?.legacyH2hCount ?? 0);
  const legacyH2hCount = Math.max(reportedLegacy, legacyPrepCount);
  return aggregateToolEvents(collected, legacyH2hCount);
}

async function postEngineTool(row) {
  const base = engineStatsUrl();
  if (!base) return null;

  // Prefer native /stats/tool on updated engine servers.
  try {
    const res = await fetch(`${base}/stats/tool`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(row),
      signal: AbortSignal.timeout(10_000),
    });
    if (res.ok) {
      const data = await res.json();
      return { ...data, via: "engine-tool" };
    }
  } catch {
    /* fall through to compat path */
  }

  // Fallback for older engine VMs: piggyback on /stats/prep tagged by source.
  try {
    const res = await fetch(`${base}/stats/prep`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(toolRowToCompatPrepPayload(row)),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) return null;
    const data = await res.json();
    return { ...data, via: "engine-prep-compat" };
  } catch {
    return null;
  }
}

export async function recordToolEvent(row) {
  try {
    const engine = await postEngineTool(row);
    if (engine?.ok) return { ok: true, via: engine.via };

    try {
      const { fileLogTool } = await import("./reviewStatsFile.mjs");
      return { ok: true, via: "file", ...fileLogTool(row) };
    } catch (fileErr) {
      return {
        ok: false,
        reason: fileErr instanceof Error ? fileErr.message : "file_store_failed",
      };
    }
  } catch (e) {
    console.warn(
      "[toolStats] record failed:",
      e instanceof Error ? e.message : e
    );
    return { ok: false, reason: e instanceof Error ? e.message : "failed" };
  }
}

function supabaseHeaders() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY.trim();
  return {
    apikey: key,
    Authorization: `Bearer ${key}`,
    "Content-Type": "application/json",
    Prefer: "return=representation",
  };
}

function supabaseBase() {
  return process.env.SUPABASE_URL.trim().replace(/\/$/, "");
}

/**
 * Purge legacy H2H rows from engine server, Supabase (if configured), and local file.
 * Preserves all game reviews and all Cheat Detect / Match Predictor events.
 */
export async function purgeLegacyH2h(adminKey = "") {
  const result = {
    ok: true,
    removedEngine: 0,
    removedSupabase: 0,
    removedLocal: 0,
    engineSupported: false,
  };

  const base = engineStatsUrl();
  if (base) {
    try {
      const res = await fetch(`${base}/stats/admin`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Admin-Key": adminKey || process.env.ADMIN_SECRET || process.env.STATS_READ_KEY || "",
        },
        body: JSON.stringify({ action: "purge-h2h" }),
        signal: AbortSignal.timeout(10_000),
      });
      if (res.ok) {
        const data = await res.json();
        result.removedEngine = Number(data?.removed ?? 0);
        result.engineSupported = true;
      }
    } catch {
      /* older engine VM may not support purge-h2h yet */
    }
  }

  if (isSupabaseConfigured()) {
    try {
      const res = await fetch(
        `${supabaseBase()}/rest/v1/prep_lookup_events?or=(source.is.null,source.not.in.(cheat,predictor))`,
        { method: "DELETE", headers: supabaseHeaders() }
      );
      if (res.ok) {
        const rows = await res.json().catch(() => []);
        result.removedSupabase += Array.isArray(rows) ? rows.length : 0;
      }
    } catch {
      /* ignore if table missing */
    }
    try {
      const res = await fetch(
        `${supabaseBase()}/rest/v1/prep_form_cache?cache_key=not.like.${encodeURIComponent(
          `${LOOKUP_CACHE_PREFIX}*`
        )}`,
        { method: "DELETE", headers: supabaseHeaders() }
      );
      if (res.ok) {
        const rows = await res.json().catch(() => []);
        result.removedSupabase += Array.isArray(rows) ? rows.length : 0;
      }
    } catch {
      /* ignore if table missing */
    }
  }

  if (!base) {
    try {
      const { filePurgeH2h } = await import("./reviewStatsFile.mjs");
      const local = filePurgeH2h();
      result.removedLocal = Number(local?.removed ?? 0);
      result.engineSupported = true;
    } catch {
      /* ignore */
    }
  }

  return result;
}
