import { fetchWithTimeout } from "./netRetry";

export type ToolEventInput =
  | {
      tool: "cheat";
      username: string;
      platform: "chesscom" | "lichess" | "pgn";
      speed?: string | null;
      sampleSize?: number | null;
      score?: number | null;
      verdict?: string | null;
      durationMs?: number | null;
    }
  | {
      tool: "predictor";
      username: string;
      opponentUsername: string;
      platform: "chesscom" | "lichess";
      speed?: string | null;
      sampleSize?: number | null;
      aWinPct?: number | null;
      bWinPct?: number | null;
      durationMs?: number | null;
    };

/**
 * Best-effort usage ping for Cheat Detect and Match Predictor.
 * Never throws or blocks UI.
 */
export function recordToolEvent(input: ToolEventInput): void {
  void recordToolEventAsync(input);
}

async function recordToolEventAsync(input: ToolEventInput): Promise<void> {
  const payload = {
    ...input,
    timezone:
      typeof Intl !== "undefined"
        ? Intl.DateTimeFormat().resolvedOptions().timeZone
        : undefined,
    locale: typeof navigator !== "undefined" ? navigator.language : undefined,
  };
  try {
    await fetchWithTimeout(
      "/api/stats/tool",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        keepalive: true,
      },
      8_000,
    );
  } catch {
    /* analytics must never break the feature */
  }
}
