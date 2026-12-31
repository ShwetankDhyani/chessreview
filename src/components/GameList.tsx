import { StudioIcon } from "./StudioArt";
import React, { useState, useEffect, useRef, useCallback } from "react";
import type { GameListItem } from "../types";
import {
  fetchChesscomPlayerStats,
  fetchRecentGames,
  getResultLabel,
  formatDate,
} from "../utils/chesscomApi";
import { RatingStat, TimeClassIcon } from "./TimeClassIcon";
import { fetchLichessGames, fetchLichessPlayerStats } from "../utils/lichessApi";
import { AccountLinkPromo } from "./AccountLinkPromo";
import { PgnPastePanel } from "./PgnPastePanel";
import { GameUrlImport } from "./GameUrlImport";
import { InlineErrorNotice } from "./InlineErrorNotice";
import { PlayerAvatar } from "./PlayerAvatar";
import { hapticSelection, hapticSoft, hapticTap } from "../utils/chessSounds";
import { setChesscomBackoffListener } from "../utils/chesscomClient";
import {
  safeGetItem,
  safeGetJson,
  safeRemoveItem,
  safeSetItem,
} from "../utils/safeStorage";
import { normalizeCachedGames } from "../utils/reviewPayload";
import {
  normalizeGameLoadError,
  trackAppError,
  type AppError,
} from "../utils/appError";

type Platform = "chesscom" | "lichess";

const STORAGE_KEY_USER    = "cr_username";
const STORAGE_KEY_PLAT    = "cr_platform";
const STORAGE_KEY_GAMES   = "cr_games";
/** Which account the cached games belong to, and when they were fetched. */
const STORAGE_KEY_GAMES_META = "cr_games_meta";
/** Older cached games still render immediately, but trigger a quiet refresh. */
const GAMES_CACHE_TTL_MS = 5 * 60_000;

type GamesCacheMeta = { user: string; platform: Platform; at: number };

function readGamesCacheMeta(): GamesCacheMeta | null {
  try {
    const raw = safeGetItem(STORAGE_KEY_GAMES_META);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<GamesCacheMeta>;
    if (typeof parsed?.user !== "string" || typeof parsed?.at !== "number") {
      return null;
    }
    return {
      user: parsed.user,
      platform: parsed.platform === "lichess" ? "lichess" : "chesscom",
      at: parsed.at,
    };
  } catch {
    return null;
  }
}

function writeGamesCacheMeta(user: string, platform: Platform): void {
  try {
    safeSetItem(
      STORAGE_KEY_GAMES_META,
      JSON.stringify({ user, platform, at: Date.now() } satisfies GamesCacheMeta)
    );
  } catch {
    /* storage full or unavailable — cache metadata is best-effort */
  }
}

function cacheMatchesAccount(
  meta: GamesCacheMeta | null,
  user: string,
  platform: Platform
): boolean {
  if (!meta) return false;
  return (
    meta.platform === platform &&
    meta.user.trim().toLowerCase() === user.trim().toLowerCase()
  );
}

/** In-tab review session shown while browsing Games without a full refresh. */
export interface ActiveReviewSession {
  gameId: string | null;
  label: string;
  pgn: string;
  running: boolean;
  done: boolean;
  progressPercent: number;
}

interface GameListProps {
  username: string;
  onGameSelect: (pgn: string, meta?: { id?: string }) => void;
  onLinkProfile?: (platform: Platform) => void;
  selectedGameId?: string;
  activeReview?: ActiveReviewSession | null;
  onOpenActiveReview?: () => void;
}

type ResultFilter = "all" | "win" | "loss" | "draw";
type RatingSort   = "none" | "high" | "low";

export const GameList: React.FC<GameListProps> = ({
  onGameSelect,
  onLinkProfile,
  selectedGameId,
  activeReview = null,
  onOpenActiveReview,
}) => {
  const [platform, setPlatform] = useState<Platform>(
    () => (safeGetItem(STORAGE_KEY_PLAT) as Platform) ?? "chesscom"
  );
  const [inputVal, setInputVal] = useState(
    () => safeGetItem(STORAGE_KEY_USER) ?? ""
  );
  const [games, setGames] = useState<GameListItem[]>(() => {
    // Rows call .toLowerCase() on player names during render, so an entry with
    // a missing field would crash the Games tab on every paint.
    const raw = safeGetJson<unknown>(STORAGE_KEY_GAMES, []);
    return normalizeCachedGames(raw) as unknown as GameListItem[];
  });
  const [loading, setLoading] = useState(false);
  /** Quiet refresh behind already-visible games; never blocks the list. */
  const [refreshing, setRefreshing] = useState(false);
  const [showSlowRetry, setShowSlowRetry] = useState(false);
  const [gamesError, setGamesError] = useState<AppError | null>(null);
  /** Set when a platform asks us to wait, so the delay isn't unexplained. */
  const [backoffNotice, setBackoffNotice] = useState<string | null>(null);
  const slowTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const loadSucceededRef = useRef(false);
  const loadGenRef = useRef(0);
  /** Set after a successful fetch for the current linked account (even if empty). */
  const fetchedForAccountRef = useRef<string | null>(null);
  const gamesRef = useRef(games);
  gamesRef.current = games;
  /**
   * Aborts the in-flight load. Superseding a request must actually cancel it:
   * Chess.com is fetched through a serial queue, so an abandoned request would
   * otherwise keep delaying the retry the user just asked for.
   */
  const loadAbortRef = useRef<AbortController | null>(null);

  const abortInFlightLoad = useCallback(() => {
    loadAbortRef.current?.abort();
    loadAbortRef.current = null;
  }, []);

  const clearSlowTimer = useCallback(() => {
    if (slowTimerRef.current) {
      clearTimeout(slowTimerRef.current);
      slowTimerRef.current = null;
    }
  }, []);

  const startSlowTimer = useCallback(() => {
    clearSlowTimer();
    setShowSlowRetry(false);
    loadSucceededRef.current = false;
    slowTimerRef.current = setTimeout(() => {
      if (!loadSucceededRef.current && gamesRef.current.length === 0) {
        setShowSlowRetry(true);
      }
    }, 5000);
  }, [clearSlowTimer]);

  useEffect(
    () => () => {
      clearSlowTimer();
      loadAbortRef.current?.abort();
    },
    [clearSlowTimer]
  );

  const [stats, setStats] = useState<{ bullet?: number, blitz?: number, rapid?: number } | null>(() => {
    try {
      const raw = safeGetItem("cr_stats");
      return raw ? JSON.parse(raw) : null;
    } catch { return null; }
  });

  // Filters
  const [opponentSearch, setOpponentSearch] = useState("");
  const [resultFilter, setResultFilter]     = useState<ResultFilter>("all");
  const [formatFilter, setFormatFilter]     = useState("all");
  const [ratingSort, setRatingSort]         = useState<RatingSort>("none");

  // Persist platform selection
  useEffect(() => { safeSetItem(STORAGE_KEY_PLAT, platform); }, [platform]);

  /**
   * On mount, decide between showing cache, refreshing quietly, or loading.
   *
   * Cached games previously persisted indefinitely and were only replaced when
   * the user pressed refresh, so a returning visitor could sit on a stale list
   * with no indication anything was out of date.
   */
  useEffect(() => {
    const saved = safeGetItem(STORAGE_KEY_USER);
    if (!saved) return;
    const savedPlat =
      (safeGetItem(STORAGE_KEY_PLAT) as Platform) ?? "chesscom";

    const meta = readGamesCacheMeta();
    const cacheUsable =
      games.length > 0 && cacheMatchesAccount(meta, saved, savedPlat);

    if (!cacheUsable) {
      // Cache is empty, or belongs to a different account than the active one.
      if (games.length > 0) {
        setGames([]);
        gamesRef.current = [];
      }
      fetchedForAccountRef.current = null;
      loadGames(saved, savedPlat);
      return;
    }

    fetchedForAccountRef.current = `${savedPlat}:${saved.trim().toLowerCase()}`;
    if (!meta || Date.now() - meta.at > GAMES_CACHE_TTL_MS) {
      loadGames(saved, savedPlat, { background: true });
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Explain Chess.com throttling pauses instead of appearing frozen.
  useEffect(() => {
    setChesscomBackoffListener(({ status, delayMs }) => {
      const seconds = Math.max(1, Math.round(delayMs / 1000));
      setBackoffNotice(
        status === 429 || status === 403
          ? `Chess.com is throttling — retrying in ${seconds}s`
          : `Chess.com is slow — retrying in ${seconds}s`
      );
    });
    return () => setChesscomBackoffListener(null);
  }, []);

  // Listen for profile switches from the header dock
  useEffect(() => {
    const onSwitch = (e: Event) => {
      const detail = (e as CustomEvent).detail as { name: string; platform: Platform } | null;
      loadGenRef.current += 1;
      abortInFlightLoad();
      setGames([]);
      gamesRef.current = [];
      setStats(null);
      setLoading(false);
      setShowSlowRetry(false);
      setGamesError(null);
      clearSlowTimer();

      if (detail?.name) {
        setInputVal(detail.name);
        setPlatform(detail.platform);
        fetchedForAccountRef.current = null;
        loadGames(detail.name, detail.platform);
      } else {
        setInputVal("");
        fetchedForAccountRef.current = null;
      }
    };
    window.addEventListener("cr_profile_switch", onSwitch);
    return () => window.removeEventListener("cr_profile_switch", onSwitch);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /**
   * A linked profile must never sit idle with an empty Games tab.
   * Covers missed switch events, cancelled fetches, and remount races.
   * Skips accounts that already completed a fetch (including empty archives).
   */
  useEffect(() => {
    const name = inputVal.trim();
    if (!name) return;
    if (loading || refreshing) return;
    if (games.length > 0) return;
    if (gamesError) return;
    const accountKey = `${platform}:${name.toLowerCase()}`;
    if (fetchedForAccountRef.current === accountKey) return;
    loadGames(name, platform);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inputVal, platform, loading, refreshing, games.length, gamesError]);

  /** Ratings are decorative — never let them delay or fail the game list. */
  const loadStatsInBackground = useCallback(
    (uname: string, plat: Platform, gen: number, signal: AbortSignal) => {
      void (async () => {
        try {
          const newStats =
            plat === "chesscom"
              ? await fetchChesscomPlayerStats(uname, { signal })
              : await fetchLichessPlayerStats(uname, { signal });

          if (gen !== loadGenRef.current || signal.aborted) return;
          setStats(newStats);
          if (newStats) {
            safeSetItem("cr_stats", JSON.stringify(newStats));
          } else {
            safeRemoveItem("cr_stats");
          }
        } catch {
          /* ratings are optional */
        }
      })();
    },
    []
  );

  const loadGames = async (
    uname: string,
    plat: Platform,
    opts: { background?: boolean } = {}
  ) => {
    const name = uname.trim();
    if (!name) return;
    const background = !!opts.background;

    // Supersede any previous load before starting a new one.
    abortInFlightLoad();
    const controller = new AbortController();
    loadAbortRef.current = controller;

    const gen = ++loadGenRef.current;
    if (background) {
      setRefreshing(true);
    } else {
      setLoading(true);
      setGamesError(null);
      startSlowTimer();
    }

    try {
      const list =
        plat === "chesscom"
          ? await fetchRecentGames(name, { signal: controller.signal })
          : await fetchLichessGames(name, { signal: controller.signal });

      if (gen !== loadGenRef.current) return;

      setGames(list);
      gamesRef.current = list;
      loadSucceededRef.current = true;
      fetchedForAccountRef.current = `${plat}:${name.toLowerCase()}`;
      clearSlowTimer();
      setShowSlowRetry(false);
      setGamesError(null);
      setBackoffNotice(null);

      safeSetItem(STORAGE_KEY_USER, name);
      safeSetItem(STORAGE_KEY_PLAT, plat);
      safeSetItem(STORAGE_KEY_GAMES, JSON.stringify(list));
      writeGamesCacheMeta(name, plat);

      // Games are on screen now; ratings can arrive whenever they arrive.
      loadStatsInBackground(name, plat, gen, controller.signal);
    } catch (error) {
      // A superseded or cancelled load is not a failure worth reporting.
      if (controller.signal.aborted || gen !== loadGenRef.current) return;

      const normalized = normalizeGameLoadError(error, plat);
      clearSlowTimer();
      setShowSlowRetry(false);
      setBackoffNotice(null);

      // A failed quiet refresh keeps the cached list on screen. Surfacing an
      // error over usable games would be a downgrade, not a warning.
      const keepQuiet = background && gamesRef.current.length > 0;
      if (!keepQuiet) setGamesError(normalized);

      trackAppError({
        code: normalized.code,
        message: normalized.message,
        context: {
          platform: plat,
          username: name,
          source: background ? "game-list-refresh" : "game-list",
        },
      });
      // Only a confirmed 404 may unlink the profile.
      if (normalized.code === "GAME_SOURCE_NOT_FOUND") {
        window.dispatchEvent(
          new CustomEvent("cr_profile_invalid", {
            detail: { name, platform: plat },
          })
        );
      }
    } finally {
      if (gen === loadGenRef.current) {
        setLoading(false);
        setRefreshing(false);
        if (loadAbortRef.current === controller) loadAbortRef.current = null;
      }
    }
  };

  const handleGo = () => {
    hapticTap();
    loadGames(inputVal, platform);
  };
  const cancelLoad = useCallback(() => {
    loadGenRef.current += 1;
    abortInFlightLoad();
    setLoading(false);
    clearSlowTimer();
    setShowSlowRetry(false);
    fetchedForAccountRef.current = null;
    // Keep a retryable error so a linked profile never looks "loaded but empty".
    setGamesError({
      code: "GAME_LOAD_CANCELLED",
      message: "Fetch cancelled — tap retry to load games.",
      retryable: true,
    });
  }, [clearSlowTimer, abortInFlightLoad]);

  const handleRetry = () => {
    hapticSelection();
    // Allow retry to take over even if a prior request is still pending.
    cancelLoad();
    void loadGames(inputVal, platform);
  };


  const resultBadge = (result: "win" | "loss" | "draw", isWhite: boolean) => {
    const score = result === "draw" 
      ? "½-½" 
      : result === "win" 
        ? (isWhite ? "1-0" : "0-1") 
        : (isWhite ? "0-1" : "1-0");
    const label = result === "draw" ? "½-½" : result === "win" ? `W ${score}` : `L ${score}`;
    const cls = result === "win" 
      ? "mobile-result-badge--win" 
      : result === "loss" 
        ? "mobile-result-badge--loss" 
        : "mobile-result-badge--draw";
    return (
      <span className={`mobile-result-badge ${cls}`}>{label}</span>
    );
  };

  const storedUser = safeGetItem(STORAGE_KEY_USER);

  // Derive filtered + sorted games
  const activeUser = storedUser ?? inputVal.trim();
  const availableFormats = Array.from(new Set(games.map(g => g.timeClass))).filter(Boolean);

  const filteredGames = games
    .filter(g => {
      const isWhite = g.white.toLowerCase() === activeUser.toLowerCase();
      const opponent = isWhite ? g.black : g.white;
      const result = getResultLabel(isWhite ? g.whiteResult : g.blackResult, isWhite ? "white" : "black", g);
      if (opponentSearch && !opponent.toLowerCase().includes(opponentSearch.toLowerCase())) return false;
      if (resultFilter !== "all" && result !== resultFilter) return false;
      if (formatFilter !== "all" && g.timeClass !== formatFilter) return false;
      return true;
    })
    .sort((a, b) => {
      if (ratingSort === "none") return 0;
      const aIsWhite = a.white.toLowerCase() === activeUser.toLowerCase();
      const bIsWhite = b.white.toLowerCase() === activeUser.toLowerCase();
      const aOppRating = (aIsWhite ? a.blackRating : a.whiteRating) ?? 0;
      const bOppRating = (bIsWhite ? b.blackRating : b.whiteRating) ?? 0;
      return ratingSort === "high" ? bOppRating - aOppRating : aOppRating - bOppRating;
    });

  const pinnedGame =
    activeReview?.gameId != null
      ? games.find((g) => g.id === activeReview.gameId) ?? null
      : activeReview
        ? games.find(
            (g) =>
              g.pgn.replace(/\s+/g, " ").trim() ===
              activeReview.pgn.replace(/\s+/g, " ").trim()
          ) ?? null
        : null;

  const showActivePin =
    !!activeReview &&
    !!activeReview.pgn.trim() &&
    (activeReview.running || activeReview.done);

  // Never drop the reviewed game from Games while its session pin is live —
  // keep it in the sticky header only; the scroll list excludes that one row.
  const listGames =
    showActivePin && pinnedGame
      ? filteredGames.filter((g) => g.id !== pinnedGame.id)
      : filteredGames;

  const handleRowSelect = (game: GameListItem) => {
    onGameSelect(game.pgn, { id: game.id });
  };

  const renderActivePin = () => {
    if (!showActivePin || !activeReview) return null;
    const pct = Math.min(
      100,
      Math.max(0, Math.round(activeReview.progressPercent))
    );
    const fillPct = activeReview.done ? 100 : Math.max(pct, 4);
    const statusLabel = activeReview.running
      ? `Analyzing · ${pct}%`
      : "Previous review";

    return (
      <button
        type="button"
        onClick={() => { hapticTap(); onOpenActiveReview?.(); }}
        className="mobile-list-row relative overflow-hidden mobile-list-row--active"
        aria-label={`${activeReview.label}, ${statusLabel}. Open previous review.`}
      >
        <div
          className="pointer-events-none absolute inset-y-0 left-0 bg-chess-accent/25 transition-[width] duration-300"
          style={{ width: `${fillPct}%` }}
          aria-hidden
        />
        <div className="relative z-10 flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-full bg-chess-accent/20">
          <span className="h-2 w-2 rounded-full bg-chess-accent animate-pulse" />
        </div>
        <div className="relative z-10 min-w-0 flex-1">
          <div className="truncate text-[13px] font-semibold text-chess-text">
            {activeReview.label}
          </div>
          <div className="mt-0.5 text-[10px] font-semibold uppercase tracking-wide text-white/90">
            {statusLabel}
            {pinnedGame ? ` · ${pinnedGame.timeClass}` : ""}
          </div>
        </div>
        <span className="relative z-10 flex-shrink-0 text-[11px] font-bold tabular-nums text-white">
          {activeReview.done ? "Back" : `${pct}%`}
        </span>
      </button>
    );
  };

  return (
    <div className="flex flex-col h-full min-h-0 flex-1">
      {inputVal ? (
        <div className="page-inline-pad flex flex-col flex-1 min-h-0 pt-1.5 pb-1.5">
          <div className="mobile-surface flex flex-col flex-1 min-h-0 w-full overflow-hidden">
            <div className="mobile-surface-section flex-shrink-0 py-2">
              <GameUrlImport onImported={onGameSelect} compact />
            </div>

            <div className="mobile-surface-section flex-shrink-0 py-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <PlayerAvatar
                  username={inputVal}
                  platformHint={platform}
                  size={34}
                  className="ring-1 ring-white/10 shadow-sm"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 truncate text-sm font-semibold tracking-tight text-chess-text">
                    <span className="text-chess-muted leading-none">
                      {platform === "lichess" ? "♞" : "♟"}
                    </span>
                    <span className="truncate">{inputVal}</span>
                  </div>
                  {stats && (
                    <div className="mt-1 flex items-center gap-2 text-chess-muted">
                      <RatingStat type="bullet" value={stats.bullet} />
                      <RatingStat type="blitz" value={stats.blitz} />
                      <RatingStat type="rapid" value={stats.rapid} />
                    </div>
                  )}
                  {games.length > 0 && !loading && (
                    <p className="mt-0.5 flex items-center gap-1.5 text-[10px] tabular-nums text-chess-subtext">
                      <span>
                        {filteredGames.length} of {games.length} games
                      </span>
                      {refreshing && (
                        <span className="text-chess-accent/90">updating…</span>
                      )}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={handleGo}
                  disabled={loading}
                  className="mobile-icon-btn"
                  title="Fetch latest games"
                  aria-label="Fetch latest games"
                >
                  {loading || refreshing ? (
                    <span className="inline-block h-3 w-3 animate-spin rounded-full border-2 border-chess-muted border-t-transparent" />
                  ) : (
                    "↻"
                  )}
                </button>
                {loading && (
                  <button
                    type="button"
                    onClick={() => {
                      hapticSoft();
                      cancelLoad();
                    }}
                    className="mobile-chip"
                    title="Cancel loading"
                    aria-label="Cancel loading"
                  >
                    Cancel
                  </button>
                )}
              </div>

              {gamesError ? (
                <InlineErrorNotice
                  className="mt-2"
                  tone="soft"
                  message={gamesError.message}
                  onRetry={gamesError.retryable ? handleRetry : undefined}
                  onDismiss={() => setGamesError(null)}
                />
              ) : showSlowRetry && loading ? (
                <div className="mt-2 flex items-center gap-2.5 rounded-lg border border-chess-hairline bg-chess-panel/70 px-3 py-2 text-[11px] leading-snug text-chess-subtext shadow-elev-1">
                  <span className="inline-block h-3 w-3 flex-shrink-0 animate-spin rounded-full border-2 border-chess-accent/40 border-t-chess-accent" />
                  <span className="min-w-0 flex-1 font-medium">
                    {backoffNotice ??
                      `Still waiting on ${
                        platform === "lichess" ? "Lichess" : "Chess.com"
                      }…`}
                  </span>
                  <button
                    type="button"
                    onClick={handleRetry}
                    className="flex-shrink-0 font-semibold text-chess-accent transition-colors duration-200 ease-soft hover:text-chess-accent-hover"
                  >
                    Retry
                  </button>
                </div>
              ) : null}
            </div>

            {games.length > 0 && !loading && (
              <div className="mobile-surface-section flex-shrink-0 py-2 space-y-2">
                <div className="relative">
                  <span className="absolute inset-y-0 left-3 flex items-center pointer-events-none text-chess-muted text-[11px]">
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                      <circle cx="11" cy="11" r="8" />
                      <line x1="21" y1="21" x2="16.65" y2="16.65" />
                    </svg>
                  </span>
                  <input
                    type="text"
                    value={opponentSearch}
                    onChange={(e) => setOpponentSearch(e.target.value)}
                    placeholder="Search opponent…"
                    className="w-full h-8 pl-8 pr-3 rounded-xl border border-chess-hairline bg-chess-canvas/80 text-xs text-chess-text placeholder:text-chess-muted/80 focus:outline-none focus:border-chess-accent/60 transition-all shadow-inner"
                  />
                </div>
                <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 scrollbar-none">
                  <div className="flex gap-1 flex-shrink-0">
                    {(["all", "win", "loss", "draw"] as ResultFilter[]).map((r) => (
                      <button
                        key={r}
                        type="button"
                        onClick={() => { hapticSelection(); setResultFilter(r); }}
                        className={`mobile-chip ${
                          resultFilter === r ? "mobile-chip--active" : ""
                        }`}
                      >
                        {r === "all" ? "All" : r === "win" ? "Wins" : r === "loss" ? "Losses" : "Draws"}
                      </button>
                    ))}
                  </div>
                  <select
                    value={ratingSort}
                    onChange={(e) => setRatingSort(e.target.value as RatingSort)}
                    className="h-6 px-2 text-[10px] font-semibold rounded-full border border-chess-hairline bg-chess-panel/90 text-chess-muted focus:outline-none focus:text-chess-text ml-auto flex-shrink-0"
                    aria-label="Sort by opponent rating"
                  >
                    <option value="none">Rating ↕</option>
                    <option value="high">Rating ↓</option>
                    <option value="low">Rating ↑</option>
                  </select>
                </div>
                {availableFormats.length > 1 && (
                  <div className="flex flex-wrap gap-1">
                    {["all", ...availableFormats].map((f) => (
                      <button
                        key={f}
                        type="button"
                        onClick={() => { hapticSelection(); setFormatFilter(f); }}
                        className={`mobile-chip ${formatFilter === f ? "mobile-chip--active" : ""}`}
                      >
                        {f === "all" ? "All Speeds" : f}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {showActivePin ? (
              <div className="flex-shrink-0 z-10 border-t border-chess-hairline bg-chess-panel shadow-elev-2">
                {renderActivePin()}
              </div>
            ) : null}

            <div className="mobile-surface-list flex-1 min-h-0 overflow-y-auto overscroll-contain">
              {games.length === 0 && !loading && !gamesError && (
                <div className="mobile-surface-section py-4 flex flex-col gap-2 items-center">
                  <p className="text-xs text-chess-subtext text-center px-3">
                    No games found for this profile yet.
                  </p>
                  <button type="button" onClick={handleGo} className="mobile-chip mobile-chip--active">
                    Fetch games
                  </button>
                  <PgnPastePanel onLoad={onGameSelect} compact />
                </div>
              )}
              {games.length === 0 && !loading && gamesError && (
                <div className="mobile-surface-section py-3 flex flex-col gap-2 items-center">
                  <PgnPastePanel onLoad={onGameSelect} compact />
                </div>
              )}
              {loading && showSlowRetry && games.length === 0 && (
                <div className="flex flex-col items-center justify-center py-8 text-chess-subtext text-xs gap-2 px-4 text-center">
                  <div className="w-4 h-4 border-2 border-chess-accent/40 border-t-chess-accent rounded-full animate-spin" />
                  <span>
                    Still loading games. If this keeps waiting, cancel and retry, or paste PGN/game URL to continue.
                  </span>
                </div>
              )}
              {loading && !showSlowRetry && games.length === 0 && (
                <div className="flex flex-col items-center justify-center py-8 text-chess-subtext text-xs gap-2 px-4 text-center">
                  <div className="w-4 h-4 border-2 border-chess-accent/40 border-t-chess-accent rounded-full animate-spin" />
                  <span>
                    Fetching games from {platform === "lichess" ? "Lichess" : "Chess.com"}…
                  </span>
                  <span className="text-[11px] text-chess-muted">
                    Some profiles respond slowly under platform load. You can cancel anytime.
                  </span>
                </div>
              )}
              {!loading && games.length > 0 && filteredGames.length === 0 && (
                <div className="flex flex-col items-center justify-center py-6 text-chess-muted text-xs gap-1">
                  <span>No games match filters</span>
                  <button
                    type="button"
                    onClick={() => {
                      hapticSoft();
                      setOpponentSearch("");
                      setResultFilter("all");
                      setFormatFilter("all");
                      setRatingSort("none");
                    }}
                    className="font-semibold text-chess-accent transition-colors duration-200 ease-soft hover:text-chess-accent-hover"
                  >
                    Clear filters
                  </button>
                </div>
              )}
              {listGames.map((game) => {
                const isWhite = game.white.toLowerCase() === activeUser.trim().toLowerCase();
                const color = isWhite ? "white" : "black";
                const opponent = isWhite ? game.black : game.white;
                const oppRating = isWhite ? game.blackRating : game.whiteRating;
                const result = getResultLabel(
                  isWhite ? game.whiteResult : game.blackResult,
                  color,
                  game
                );

                return (
                  <button
                    key={game.id}
                    type="button"
                    onClick={() => handleRowSelect(game)}
                    className={`mobile-list-row ${
                      selectedGameId === game.id ? "mobile-list-row--active" : ""
                    }`}
                  >
                    <div className="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-full bg-white/[0.055] ring-1 ring-inset ring-white/[0.06]">
                      <TimeClassIcon timeClass={game.timeClass} size={13} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <PlayerAvatar
                          username={opponent}
                          platformHint={platform}
                          color={isWhite ? "black" : "white"}
                          size={18}
                          showColorBadge
                        />
                        <span className="truncate text-[13px] font-semibold tracking-tight text-chess-text">
                          {opponent}
                        </span>
                        <span className="flex-shrink-0 text-[11px] text-chess-subtext tabular-nums">
                          {oppRating}
                        </span>
                      </div>
                      <div className="mt-0.5 text-[10px] capitalize tracking-wide text-chess-subtext">
                        {game.timeClass} · {formatDate(game.endTime)}
                      </div>
                    </div>
                    {resultBadge(result, isWhite)}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      ) : (
        <div className="page-inline-pad flex flex-col flex-1 min-h-0 pt-1.5 pb-1.5 overflow-hidden">
          <div className="mobile-surface game-import-surface flex min-h-0 w-full flex-1 flex-col overflow-hidden">
            {showActivePin ? (
              <div className="z-10 flex-shrink-0 border-b border-chess-hairline bg-chess-panel shadow-elev-2">
                {renderActivePin()}
              </div>
            ) : null}
            <div className="mobile-surface-list flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain">
              {onLinkProfile && (
                <div className="mobile-surface-section">
                  <AccountLinkPromo onConnect={onLinkProfile} embedded />
                </div>
              )}
              <div className="mobile-surface-section py-2">
                <p className="text-xs font-semibold text-chess-subtext mb-2">
                  <StudioIcon name="link" /> Paste a game link
                </p>
                <GameUrlImport onImported={onGameSelect} compact />
              </div>
              <div className="mobile-surface-section flex flex-col py-3">
                <p className="text-xs font-semibold text-chess-subtext mb-2">
                  <StudioIcon name="file" /> Or use PGN notation
                </p>
                <PgnPastePanel onLoad={onGameSelect} compact />
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
