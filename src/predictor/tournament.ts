import { project, type Format, type History, type Profile } from "./fide";
import type { ParsedGame } from "./fetchPlayer";
import {
  bound,
  expectation,
  form,
  mainLine,
  matchSides,
  points,
  type ColorMode,
} from "./matchup";

export function ratingTrend(
  history: History | null,
  format: Format,
  current: number | null,
  now = new Date(),
) {
  if (!history || !current) return null;
  const month = now.getUTCFullYear() * 12 + now.getUTCMonth();
  // Lichess packs a monthly rating as YYYYMMRRRR. A month without an entry
  // is not evidence that a player took a break or played zero games.
  const samples = history[format]
    .map((x) => {
      const ym = Math.floor(x / 10000);
      return {
        ago: month - (Math.floor(ym / 100) * 12 + (ym % 100) - 1),
        rating: x % 10000,
      };
    })
    .filter((x) => x.ago >= 0 && x.ago <= 6)
    .sort((a, b) => a.ago - b.ago);
  if (samples.length < 2 || samples[0].rating !== current || samples[0].ago > 2)
    return null;
  const oldest = samples[samples.length - 1];
  const change = current - oldest.rating;
  return {
    change,
    months: oldest.ago,
    shift: Math.round(bound(change * 0.15, 12)),
  };
}

// The user chooses the format of a single tournament file. Explicit numeric
// controls take precedence so a mixed file cannot cross rating pools.
function controlFormat(raw: string): Format | null {
  if (!raw || raw === "-" || raw === "?") return null;
  const first = raw.split(":")[0].split("/").pop() || "";
  const match = /^(\d+)(?:\+(\d+))?$/.exec(first);
  if (!match) return null;
  const seconds = Number(match[1]) + 60 * Number(match[2] || 0);
  return seconds <= 600 ? "blitz" : seconds < 3600 ? "rapid" : "standard";
}

export function tournamentGames(text: string, ids: number[], format: Format) {
  const games: ParsedGame[][] = [[], []];
  const seen = new Set<string>();
  for (const pgn of text.replace(/\r/g, "").split(/(?=^\[Event\s+")/m)) {
    const headers: Record<string, string> = {};
    for (const m of pgn.matchAll(/^\[(\w+)\s+"([^"]*)"\]/gm))
      headers[m[1]] = m[2];
    const white = Number(headers.WhiteFideId),
      black = Number(headers.BlackFideId);
    if (!ids.includes(white) && !ids.includes(black)) continue;
    if (
      white === black ||
      !["1-0", "0-1", "1/2-1/2"].includes(headers.Result) ||
      headers.FEN ||
      (headers.Variant && !/^(standard|chess|normal)$/i.test(headers.Variant))
    )
      continue;
    const control = controlFormat(headers.TimeControl);
    if (control && control !== format) continue;
    const date = headers.UTCDate || headers.Date;
    if (!/^\d{4}\.\d{2}\.\d{2}$/.test(date)) continue;
    const endTime = Date.parse(
      date.split(".").join("-") + "T" + (headers.UTCTime || "00:00:00") + "Z",
    );
    if (!Number.isFinite(endTime) || endTime > Date.now()) continue;
    let body = pgn.replace(/^\[.*$/gm, "").replace(/\{[^}]*\}/g, " ");
    for (let i = 0; i < 10 && body.includes("("); i++)
      body = body.replace(/\([^()]*\)/g, " ");
    const sans = mainLine(body);
    if (sans.length < 4) continue;
    const key = [white, black, date, sans.join(" ")].join("/");
    if (seen.has(key)) continue;
    seen.add(key);
    ids.forEach((id, index) => {
      if (id !== white && id !== black) return;
      const w = id === white;
      games[index].push({
        color: w ? "white" : "black",
        playerRating: Number(headers[w ? "WhiteElo" : "BlackElo"]) || 0,
        opponent: String(w ? black : white),
        opponentRating: Number(headers[w ? "BlackElo" : "WhiteElo"]) || 0,
        result:
          headers.Result === "1/2-1/2"
            ? "draw"
            : (headers.Result === "1-0") === w
              ? "win"
              : "loss",
        moves: Math.ceil(sans.length / 2),
        termination: "other",
        endTime,
        openingEco: headers.ECO || "",
        openingName: headers.Opening || "",
        line: sans.slice(0, 8).join(" "),
        timeControl: headers.TimeControl || "",
        hasIncrement: false,
        url: headers.GameURL || "",
      });
    });
  }
  return games.map((row) =>
    row.sort((a, b) => b.endTime - a.endTime).slice(0, 80),
  );
}

export function tournamentForecast(
  pair: [Profile, Profile],
  format: Format,
  mode: ColorMode,
  histories: (History | null)[],
  games: ParsedGame[][],
) {
  const baseline = project(pair[0], pair[1], format);
  const ra = pair[0][format],
    rb = pair[1][format];
  if (!baseline || !ra || !rb) return null;
  const trends = pair.map((p, i) =>
    ratingTrend(histories[i], format, p[format]),
  );
  const sides = matchSides(games[0], games[1], mode, 25, 180);
  const forms = games.map((g) => form(g, 25, 180));
  // Prefer game results to a rating trend, which can reflect the same events.
  // A file may cover just one event or one player. Use days played only
  // when both sides are represented. Absence is not evidence of inactivity.
  const activeDays = games.map(
    (row) =>
      new Set(
        row
          .filter((g) => Date.now() - g.endTime <= 90 * 86400000)
          .map((g) => Math.floor(g.endTime / 86400000)),
      ).size,
  );
  const activity = activeDays.map((n) =>
    Math.min(...activeDays) >= 3 ? Math.min(8, n) - 3 : 0,
  );
  const adjustments = pair.map(
    (_, i) =>
      activity[i] +
      (forms[i] === null
        ? (trends[i]?.shift ?? 0)
        : Math.round(forms[i] * 0.24)),
  );
  const base = ra - rb + adjustments[0] - adjustments[1];
  function scenario(whiteA: boolean) {
    const diff =
      base +
      (whiteA ? sides.aWhite + sides.openingA : -sides.bWhite - sides.openingB);
    const direct = games[0].filter(
      (g) =>
        g.opponent === String(pair[1].id) &&
        (g.color === "white") === whiteA &&
        Date.now() - g.endTime < 365 * 86400000,
    );
    const score = direct.reduce((s, g) => s + points(g), 0);
    const headToHead = bound(
      ((score - expectation(diff) * direct.length) / (direct.length + 6)) * 90,
      25,
    );
    return expectation(diff + headToHead);
  }
  const expected =
    mode === "balanced"
      ? (scenario(true) + scenario(false)) / 2
      : scenario(mode === "a_white");
  const tenths = Math.round(expected * 100);
  return {
    a: tenths / 10,
    b: (100 - tenths) / 10,
    gap: baseline.gap,
    trends,
    forms,
    adjustments,
    activeDays,
    lines: sides.lines,
  };
}
