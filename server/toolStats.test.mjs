import { describe, expect, it } from "vitest";
import {
  aggregateToolEvents,
  extractToolsAndLegacyCount,
  normalizeToolPayload,
  toolRowToCompatPrepPayload,
} from "./toolStats.mjs";

describe("toolStats", () => {
  it("normalizes cheat and predictor payloads and rejects unknown tools", () => {
    const cheat = normalizeToolPayload(
      {
        tool: "cheat",
        username: "MagnusCarlsen",
        platform: "chesscom",
        speed: "rapid",
        sampleSize: 20,
        score: 18,
        verdict: "Looks clean",
        durationMs: 4200,
      },
      { country_code: "NO", region: null, city: null, latitude: null, longitude: null }
    );
    expect(cheat.tool).toBe("cheat");
    expect(cheat.score).toBe(18);
    expect(cheat.country_code).toBe("NO");

    expect(() => normalizeToolPayload({ tool: "h2h", username: "a" })).toThrow();
  });

  it("round-trips through compat prep payload", () => {
    const row = normalizeToolPayload({
      tool: "predictor",
      username: "MagnusCarlsen",
      opponentUsername: "Hikaru",
      platform: "chesscom",
      speed: "blitz",
      sampleSize: 160,
      aWinPct: 48.2,
      bWinPct: 30.1,
      durationMs: 900,
    });
    const compat = toolRowToCompatPrepPayload(row);
    expect(compat.source).toBe("predictor");
    expect(compat.self_username).toBe("Hikaru");

    const agg = aggregateToolEvents([{ ...compat, looked_up_at: "2026-12-30T10:00:00Z" }]);
    expect(agg.predictorRuns).toBe(1);
    expect(agg.recent[0].a_win_pct).toBe(48.2);
    expect(agg.recent[0].b_win_pct).toBe(30.1);
    expect(agg.recent[0].speed).toBe("blitz");
  });

  it("separates legacy H2H rows from tagged tool events", () => {
    const res = extractToolsAndLegacyCount({
      prep: {
        recent: [
          {
            source: "h2h",
            username: "old_user",
            platform: "chesscom",
            looked_up_at: "2026-10-01T00:00:00Z",
          },
          {
            source: "cheat",
            username: "tal-clone",
            platform: "chesscom",
            compare_skip_reason: "spd=rapid;sc=7;v=Looks clean",
            looked_up_at: "2026-12-30T10:00:00Z",
          },
        ],
      },
    });
    expect(res.cheatScans).toBe(1);
    expect(res.legacyH2hCount).toBe(1);
    expect(res.recent[0].username).toBe("tal-clone");
  });
});
