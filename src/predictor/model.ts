import type { ParsedGame, PlayerSnapshot, PredictorSpeed } from "./fetchPlayer";

import {
  type ColorMode,
  form,
  matchSides,
  expectation,
  bound,
  type OpeningLine,
} from "./matchup";
export type { ColorMode } from "./matchup";

export type PlayerProfileMetrics = {
  recentScore: number | null; // 0..100 last 20 games
  recentEloPerf: number | null; // opponent-adjusted Elo performance
  formDelta: number; // recentEloPerf - currentRating
  whiteScore: number | null; // 0..100
  blackScore: number | null; // 0..100
  drawRate: number; // 0..1
  tiltScore: number | null; // score% immediately after a loss (lower = tilts harder)
  currentStreak: { type: "W" | "L" | "D"; count: number };
  timeoutLossRate: number; // % of losses by flagging
  timeoutWinRate: number; // % of wins by flagging
  longGameScore: number | null; // >= 40 moves
  shortGameScore: number | null; // <= 25 moves
  vsStrongerScore: number | null; // opp >= rating + 75
  vsWeakerScore: number | null; // opp <= rating - 75
  resignLossRate: number; // % of losses resigned (vs fighting to mate/flag)
  daysSinceLastGame: number | null;
  gamesLast24h: number;
  last10: ("W" | "D" | "L")[];
  topOpenings: { eco: string; name: string; count: number; score: number }[];
  crossFormatEdge: number; // difference between speed rating and avg of other formats
};

export type FactorItem = {
  key: string;
  label: string;
  category: "Objective" | "Format & Speed" | "Psychological" | "Style";
  aDisplay: string;
  bDisplay: string;
  eloShift: number; // positive = favors A, negative = favors B
  summary: string;
};

export type MatchPrediction = {
  aWin: number; // 0..100 (1 decimal)
  draw: number; // 0..100 (1 decimal)
  bWin: number; // 0..100 (1 decimal)
  effectiveEloDiff: number; // A - B after all factors
  expectedScoreA: number; // 0..1
  predicted10: { a: number; b: number };
  odds: { a: number; draw: number; b: number };
  confidence: "Low" | "Medium" | "High";
  upsetRisk: number; // probability weaker side wins or draws (%)
  h2h: { total: number; aWins: number; draws: number; bWins: number };
  metricsA: PlayerProfileMetrics;
  metricsB: PlayerProfileMetrics;
  factors: FactorItem[];
  verdictTitle: string;
  verdictBody: string;
  wildcard: string;
  colorMode: ColorMode;
  lines: OpeningLine[];
};

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function scoreValue(r: ParsedGame["result"]): number {
  return r === "win" ? 1 : r === "draw" ? 0.5 : 0;
}

function pctScore(games: ParsedGame[], minGames = 3): number | null {
  if (games.length < minGames) return null;
  return Math.round(
    (100 * games.reduce((s, g) => s + scoreValue(g.result), 0)) / games.length,
  );
}

function computeStreak(games: ParsedGame[]): {
  type: "W" | "L" | "D";
  count: number;
} {
  if (!games.length) return { type: "D", count: 0 };
  const map = (r: ParsedGame["result"]): "W" | "L" | "D" =>
    r === "win" ? "W" : r === "loss" ? "L" : "D";
  const first = map(games[0].result);
  let count = 0;
  for (const g of games) {
    if (map(g.result) === first) count++;
    else break;
  }
  return { type: first, count };
}

export function extractMetrics(
  p: PlayerSnapshot,
  color?: ParsedGame["color"],
): PlayerProfileMetrics {
  const games = p.games;
  const selected = color ? games.filter((g) => g.color === color) : games;
  const style = selected.length >= 8 ? selected : games;
  const recent20 = games.slice(0, 20);
  const delta = form(recent20);
  const recentEloPerf = delta == null ? null : p.currentRating + delta;
  const formDelta = delta ?? 0;

  const whiteGames = games.filter((g) => g.color === "white");
  const blackGames = games.filter((g) => g.color === "black");
  const draws = style.filter((g) => g.result === "draw").length;
  const drawRate = style.length >= 6 ? draws / style.length : 0.06;

  // Post-loss performance (games played chronologically right after a loss).
  // `games` is newest-first, so game[i] was played AFTER game[i+1].
  const afterLoss: ParsedGame[] = [];
  for (let i = 0; i + 1 < games.length; i++) {
    if (games[i + 1].result === "loss") afterLoss.push(games[i]);
  }
  const tiltScore = pctScore(afterLoss, 4);

  const losses = style.filter((g) => g.result === "loss");
  const wins = style.filter((g) => g.result === "win");
  const timeoutLossRate =
    losses.length >= 4
      ? Math.round(
          (100 * losses.filter((g) => g.termination === "timeout").length) /
            losses.length,
        )
      : 0;
  const timeoutWinRate =
    wins.length >= 4
      ? Math.round(
          (100 * wins.filter((g) => g.termination === "timeout").length) /
            wins.length,
        )
      : 0;
  const resignLossRate =
    losses.length >= 4
      ? Math.round(
          (100 * losses.filter((g) => g.termination === "resign").length) /
            losses.length,
        )
      : 0;

  const longGames = style.filter((g) => g.moves >= 40);
  const shortGames = style.filter((g) => g.moves > 0 && g.moves <= 25);
  const vsStronger = style.filter(
    (g) =>
      g.opponentRating > 0 &&
      g.opponentRating >= (g.playerRating || p.currentRating) + 75,
  );
  const vsWeaker = style.filter(
    (g) =>
      g.opponentRating > 0 &&
      g.opponentRating <= (g.playerRating || p.currentRating) - 75,
  );

  const now = Date.now();
  const latestEnd = games[0]?.endTime || 0;
  const daysSinceLastGame =
    latestEnd > 0
      ? Math.max(0, Math.round((now - latestEnd) / 86400000))
      : null;
  const gamesLast24h = games.filter(
    (g) => g.endTime > 0 && now - g.endTime <= 86400000,
  ).length;

  const openingMap = new Map<
    string,
    { eco: string; name: string; count: number; pts: number }
  >();
  for (const g of selected) {
    const key = g.openingEco || g.openingName;
    if (!key) continue;
    const prev = openingMap.get(key) || {
      eco: g.openingEco,
      name: g.openingName || g.openingEco,
      count: 0,
      pts: 0,
    };
    prev.count++;
    prev.pts += scoreValue(g.result);
    openingMap.set(key, prev);
  }
  const topOpenings = [...openingMap.values()]
    .sort((a, b) => b.count - a.count)
    .slice(0, 3)
    .map((o) => ({
      eco: o.eco,
      name: o.name,
      count: o.count,
      score: Math.round((100 * o.pts) / o.count),
    }));

  const otherRatings = (["bullet", "blitz", "rapid"] as PredictorSpeed[])
    .filter((s) => s !== p.speed)
    .filter((s) => p.formats[s].games >= 10)
    .map((s) => p.formats[s].rating)
    .filter((r): r is number => r != null && r > 0);
  const otherAvg = otherRatings.length
    ? otherRatings.reduce((a, b) => a + b, 0) / otherRatings.length
    : p.currentRating;
  const crossFormatEdge = Math.round(p.currentRating - otherAvg);

  return {
    recentScore: pctScore(recent20, 4),
    recentEloPerf,
    formDelta,
    whiteScore: pctScore(whiteGames, 4),
    blackScore: pctScore(blackGames, 4),
    drawRate,
    tiltScore,
    currentStreak: computeStreak(games),
    timeoutLossRate,
    timeoutWinRate,
    longGameScore: pctScore(longGames, 5),
    shortGameScore: pctScore(shortGames, 5),
    vsStrongerScore: pctScore(vsStronger, 4),
    vsWeakerScore: pctScore(vsWeaker, 4),
    resignLossRate,
    daysSinceLastGame,
    gamesLast24h,
    last10: games
      .slice(0, 10)
      .map((g) => (g.result === "win" ? "W" : g.result === "loss" ? "L" : "D")),
    topOpenings,
    crossFormatEdge,
  };
}

/** Direct head-to-head record found inside either player's recent game archive. */
function findDirectH2H(a: PlayerSnapshot, b: PlayerSnapshot, mode: ColorMode) {
  const seen = new Set<string>();
  let aWins = 0,
    draws = 0,
    bWins = 0;
  for (const g of a.games) {
    if (
      g.opponent.toLowerCase() !== b.username ||
      (mode !== "balanced" && (g.color === "white") !== (mode === "a_white"))
    )
      continue;
    const key = g.url || `${Math.round(g.endTime / 10000)}-${g.color}`;
    if (seen.has(key)) continue;
    seen.add(key);
    if (g.result === "win") aWins++;
    else if (g.result === "draw") draws++;
    else bWins++;
  }
  for (const g of b.games) {
    if (
      g.opponent.toLowerCase() !== a.username ||
      (mode !== "balanced" && (g.color === "white") !== (mode === "b_white"))
    )
      continue;
    const key =
      g.url ||
      `${Math.round(g.endTime / 10000)}-${g.color === "white" ? "black" : "white"}`;
    if (seen.has(key)) continue;
    seen.add(key);
    if (g.result === "win") bWins++;
    else if (g.result === "draw") draws++;
    else aWins++;
  }
  return { total: aWins + draws + bWins, aWins, draws, bWins };
}

/** Davidson model converts Elo diff + draw affinity into exact Win/Draw/Loss %. */
function davidsonWDL(eloDiff: number, drawAffinity: number) {
  // Expected ratio r = 10^(eloDiff / 400).
  const r = Math.pow(10, clamp(eloDiff, -1200, 1200) / 400);
  const sqrtR = Math.sqrt(r);
  // Davidson draw parameter nu derived from target equal-rating draw probability d0:
  // d0 = nu / (2 + nu) => nu = 2*d0 / (1 - d0)
  const d0 = clamp(drawAffinity, 0.025, 0.42);
  const nu = (2 * d0) / (1 - d0);
  const denom = r + 1 + nu * sqrtR;
  const pA = r / denom;
  const pD = (nu * sqrtR) / denom;
  const pB = 1 / denom;
  return { pA, pD, pB };
}

export function predictMatch(
  a: PlayerSnapshot,
  b: PlayerSnapshot,
  colorMode: ColorMode = "balanced",
): MatchPrediction {
  if (a.speed !== b.speed || a.platform !== b.platform)
    throw new Error(
      "Choose two players on the same platform and time control.",
    );
  const mA = extractMetrics(
    a,
    colorMode === "balanced"
      ? undefined
      : colorMode === "a_white"
        ? "white"
        : "black",
  );
  const mB = extractMetrics(
    b,
    colorMode === "balanced"
      ? undefined
      : colorMode === "b_white"
        ? "white"
        : "black",
  );
  const h2h = findDirectH2H(a, b, colorMode);
  const sides = matchSides(a.games, b.games, colorMode);
  const { aw, ab, bw, bb, lines } = sides;
  const factors: FactorItem[] = [];

  // 1. Objective Rating Baseline
  const ratingDiff = a.currentRating - b.currentRating;
  factors.push({
    key: "rating",
    label: "Elo rating",
    category: "Objective",
    aDisplay: `${a.currentRating} (${a.speed})`,
    bDisplay: `${b.currentRating} (${b.speed})`,
    eloShift: Math.round(ratingDiff),
    summary:
      Math.abs(ratingDiff) < 15
        ? "Virtually identical ratings in this format."
        : `${ratingDiff > 0 ? a.displayName : b.displayName} holds a ${Math.abs(ratingDiff)} Elo edge.`,
  });

  // 2. Recent Form (exponentially weighted last 20 games)
  const formShift = Math.round(
    clamp((mA.formDelta - mB.formDelta) * 0.28, -75, 75),
  );
  factors.push({
    key: "form",
    label: "Recent form (last 20)",
    category: "Objective",
    aDisplay: mA.recentEloPerf
      ? `${mA.recentEloPerf} perf (${mA.formDelta >= 0 ? "+" : ""}${mA.formDelta})`
      : "—",
    bDisplay: mB.recentEloPerf
      ? `${mB.recentEloPerf} perf (${mB.formDelta >= 0 ? "+" : ""}${mB.formDelta})`
      : "—",
    eloShift: formShift,
    summary:
      mA.recentEloPerf == null || mB.recentEloPerf == null
        ? "Missing recent results make no adjustment for that player."
        : Math.abs(formShift) < 8
          ? "Similar results relative to the strength of their opponents."
          : `${formShift > 0 ? a.displayName : b.displayName} is in noticeably sharper recent form.`,
  });

  const colorShift =
    colorMode === "a_white"
      ? sides.aWhite
      : colorMode === "b_white"
        ? -sides.bWhite
        : 0;
  const display = (w: typeof aw, b: typeof ab) =>
    [w, b]
      .map(
        (v, i) =>
          (i ? "B " : "W ") +
          (v.score == null ? "—" : v.score + "% (" + v.games.length + ")"),
      )
      .join(" · ");
  factors.push({
    key: "color",
    label: "Score by color",
    category: "Objective",
    aDisplay: display(aw, ab),
    bDisplay: display(bw, bb),
    eloShift: colorShift,
    summary:
      colorMode === "balanced"
        ? "Each player gets White half the time. Scores include half a point per draw."
        : "White starts with a 25-point model bonus. Each player’s results by color adjust it for opponent strength.",
  });
  const openingShift =
    colorMode === "a_white"
      ? sides.openingA
      : colorMode === "b_white"
        ? -sides.openingB
        : Math.round((sides.openingA - sides.openingB) / 2);
  const top = [...lines].sort(
    (x, y) => Math.abs(y.shift) - Math.abs(x.shift),
  )[0];
  const lineCount = (side: "a" | "b") => {
    const n =
      colorMode === "balanced"
        ? lines.filter((l) => l.white === side).length
        : lines.length;
    const isWhite =
      colorMode === "balanced" || (side === "a") === (colorMode === "a_white");
    return (
      n +
      " " +
      (n === 1 ? "line" : "lines") +
      " as " +
      (isWhite ? "White" : "Black")
    );
  };
  factors.push({
    key: "openings",
    label: "Opening matchup",
    category: "Style",
    aDisplay: lineCount("a"),
    bDisplay: lineCount("b"),
    eloShift: openingShift,
    summary: top
      ? "Combined effect of all repeated lines. Opposing advantages can cancel out."
      : "No repeated opening in common with these colors.",
  });

  // 4. Direct H2H (Bayesian-shrunk toward 0 for small sample sizes)
  if (h2h.total > 0) {
    const aPts = h2h.aWins + 0.5 * h2h.draws;
    const h2hShift = Math.round(
      bound(
        ((aPts - h2h.total * expectation(ratingDiff + colorShift)) /
          (h2h.total + 5)) *
          150,
        55,
      ),
    );
    factors.push({
      key: "h2h",
      label: "Direct head-to-head",
      category: "Objective",
      aDisplay: `${h2h.aWins}W–${h2h.draws}D–${h2h.bWins}L`,
      bDisplay: `${h2h.bWins}W–${h2h.draws}D–${h2h.aWins}L`,
      eloShift: h2hShift,
      summary: `Found ${h2h.total} recent game${h2h.total === 1 ? "" : "s"} directly between these two accounts.`,
    });
  }

  // 5. Format & Speed Specialization (bullet/blitz/rapid comfort)
  const expDiff = Math.log10(
    (a.totalFormatGames + 20) / (b.totalFormatGames + 20),
  );
  const crossDiff = mA.crossFormatEdge - mB.crossFormatEdge;
  const speedWeight =
    a.speed === "bullet" ? 1.25 : a.speed === "blitz" ? 1.0 : 0.7;
  const formatShift =
    a.archiveOnly || b.archiveOnly
      ? 0
      : Math.round(
          clamp((expDiff * 18 + crossDiff * 0.08) * speedWeight, -45, 45),
        );
  factors.push({
    key: "format",
    label: "Format & speed fit",
    category: "Format & Speed",
    aDisplay: a.archiveOnly
      ? "Archive only"
      : `${a.totalFormatGames.toLocaleString()} ${a.speed} games`,
    bDisplay: b.archiveOnly
      ? "Archive only"
      : `${b.totalFormatGames.toLocaleString()} ${b.speed} games`,
    eloShift: formatShift,
    summary:
      a.archiveOnly || b.archiveOnly
        ? "Lifetime statistics unavailable. No experience adjustment."
        : Math.abs(formatShift) < 6
          ? "Similar experience and comfort level at this time control."
          : `${formatShift > 0 ? a.displayName : b.displayName} is more specialized in ${a.speed}.`,
  });

  // 6. Time-Trouble & Flagging Edge (weighted heavier in bullet/blitz!)
  const timeMult =
    a.speed === "bullet" ? 1.3 : a.speed === "blitz" ? 0.9 : 0.45;
  const flagEdgeA = mA.timeoutWinRate - mA.timeoutLossRate;
  const flagEdgeB = mB.timeoutWinRate - mB.timeoutLossRate;
  const timeShift = Math.round(
    clamp((flagEdgeA - flagEdgeB) * 0.35 * timeMult, -42, 42),
  );
  factors.push({
    key: "clock",
    label: "Time trouble & flagging",
    category: "Format & Speed",
    aDisplay: `${mA.timeoutWinRate}% flag W · ${mA.timeoutLossRate}% flag L`,
    bDisplay: `${mB.timeoutWinRate}% flag W · ${mB.timeoutLossRate}% flag L`,
    eloShift: timeShift,
    summary:
      Math.abs(timeShift) < 6
        ? "Neither player shows a major clock-scramble advantage."
        : `${timeShift > 0 ? a.displayName : b.displayName} manages clock scrambles more effectively.`,
  });

  // 7. Tilt & Psychological Resilience (post-loss score + active streak)
  const tiltDiff =
    mA.tiltScore != null && mB.tiltScore != null
      ? (mA.tiltScore - mB.tiltScore) * 0.45
      : 0;
  const streakA =
    mA.currentStreak.type === "W"
      ? Math.min(5, mA.currentStreak.count) * 4
      : mA.currentStreak.type === "L"
        ? -Math.min(5, mA.currentStreak.count) * 5
        : 0;
  const streakB =
    mB.currentStreak.type === "W"
      ? Math.min(5, mB.currentStreak.count) * 4
      : mB.currentStreak.type === "L"
        ? -Math.min(5, mB.currentStreak.count) * 5
        : 0;
  const psychShift = Math.round(
    clamp(tiltDiff + (streakA - streakB) * 0.8, -45, 45),
  );
  factors.push({
    key: "psych",
    label: "Results after a loss",
    category: "Psychological",
    aDisplay: `${mA.currentStreak.type}${mA.currentStreak.count} · ${mA.tiltScore ?? "—"}% post-loss`,
    bDisplay: `${mB.currentStreak.type}${mB.currentStreak.count} · ${mB.tiltScore ?? "—"}% post-loss`,
    eloShift: psychShift,
    summary:
      Math.abs(psychShift) < 6
        ? "Recent streaks and results after losses give little advantage."
        : `${psychShift > 0 ? a.displayName : b.displayName} has a better combination of recent streak and results after a loss.`,
  });

  // Recent playing days matter more than cramming many games into one day.
  function activity(p: PlayerSnapshot, m: PlayerProfileMetrics) {
    const days = new Set(
      p.games
        .filter((g) => g.endTime > 0 && Date.now() - g.endTime < 28 * 86400000)
        .map((g) => Math.floor(g.endTime / 86400000)),
    ).size;
    const idle = m.daysSinceLastGame;
    const shift =
      idle == null
        ? 0
        : Math.min(days, 8) - Math.min(20, Math.max(0, idle - 14) * 0.5);
    return {
      days,
      shift,
      display:
        idle === null
          ? "No history"
          : days + " days / 28 · " + m.gamesLast24h + " games in 24h",
    };
  }
  const activeA = activity(a, mA),
    activeB = activity(b, mB);
  const activityShift = Math.round(activeA.shift - activeB.shift);
  factors.push({
    key: "activity",
    label: "Recent activity",
    category: "Objective",
    aDisplay: activeA.display,
    bDisplay: activeB.display,
    eloShift: activityShift,
    summary:
      "Active days in the last four weeks, based on the games loaded. Long breaks reduce the estimate slightly.",
  });

  // 9. Clutch Factor (vs stronger/weaker opponents)
  const clutchEdge =
    ratingDiff > 40 && mB.vsStrongerScore != null
      ? (50 - mB.vsStrongerScore) * 0.45
      : ratingDiff < -40 && mA.vsStrongerScore != null
        ? (mA.vsStrongerScore - 50) * 0.45
        : mA.vsStrongerScore != null && mB.vsStrongerScore != null
          ? (mA.vsStrongerScore - mB.vsStrongerScore) * 0.35
          : 0;
  const clutchShift = Math.round(clamp(clutchEdge, -28, 28));
  factors.push({
    key: "clutch",
    label: "Against stronger players",
    category: "Psychological",
    aDisplay: `${mA.vsStrongerScore ?? "—"}% vs +75 Elo`,
    bDisplay: `${mB.vsStrongerScore ?? "—"}% vs +75 Elo`,
    eloShift: clutchShift,
    summary:
      Math.abs(clutchShift) < 5
        ? "Little difference in results against stronger opponents."
        : `${clutchShift > 0 ? a.displayName : b.displayName} handles stronger opponents better.`,
  });

  // Compare results in short and long games without assuming how they ended.
  const longEdge =
    mA.longGameScore != null && mB.longGameScore != null
      ? (mA.longGameScore - mB.longGameScore) * 0.3
      : 0;
  const gritEdge =
    mA.shortGameScore != null && mB.shortGameScore != null
      ? (mA.shortGameScore - mB.shortGameScore) * 0.15
      : 0;
  const styleShift = Math.round(clamp(longEdge + gritEdge, -28, 28));
  factors.push({
    key: "endgame",
    label: "Short and long games",
    category: "Style",
    aDisplay: `${mA.longGameScore ?? "—"}% long · ${mA.shortGameScore ?? "—"}% short`,
    bDisplay: `${mB.longGameScore ?? "—"}% long · ${mB.shortGameScore ?? "—"}% short`,
    eloShift: styleShift,
    summary:
      Math.abs(styleShift) < 5
        ? "Little difference in games of up to 25 moves or at least 40 moves."
        : `${styleShift > 0 ? a.displayName : b.displayName} scores better across short and long games.`,
  });

  // Run both assignments independently. Averaging probabilities preserves the
  // effect of nonlinear draw rates and color-specific head-to-head records.
  const both =
    colorMode === "balanced"
      ? [predictMatch(a, b, "a_white"), predictMatch(a, b, "b_white")]
      : null;
  if (both) {
    for (const factor of factors) {
      const shifts = both.map(
        (p) => p.factors.find((f) => f.key === factor.key)?.eloShift ?? 0,
      );
      factor.eloShift = Math.round((shifts[0] + shifts[1]) / 2);
    }
  }
  if (!a.games.length || !b.games.length) {
    for (const factor of factors)
      if (!["rating", "color", "format"].includes(factor.key)) {
        factor.eloShift = 0;
        factor.summary = "Insufficient game history for a comparison.";
      }
    const color = factors.find((f) => f.key === "color")!;
    color.eloShift =
      colorMode === "balanced" ? 0 : colorMode === "a_white" ? 25 : -25;
  }
  const effectiveEloDiff = factors.reduce((sum, f) => sum + f.eloShift, 0);

  // Estimated draw affinity from rating level, time control, and actual draw rates.
  const avgRating = (a.currentRating + b.currentRating) / 2;
  const speedDrawBase =
    a.speed === "rapid" ? 0.09 : a.speed === "blitz" ? 0.055 : 0.032;
  const ratingDrawBoost = clamp((avgRating - 1200) / 1400, 0, 1) * 0.14;
  const empiricalDraw =
    a.games.length && b.games.length ? (mA.drawRate + mB.drawRate) / 2 : 0.06;
  const drawAffinity = clamp(
    speedDrawBase + ratingDrawBoost * 0.7 + empiricalDraw * 0.45,
    0.03,
    0.38,
  );

  const { pA, pD, pB } = both
    ? {
        pA: (both[0].aWin + both[1].aWin) / 200,
        pD: (both[0].draw + both[1].draw) / 200,
        pB: (both[0].bWin + both[1].bWin) / 200,
      }
    : davidsonWDL(effectiveEloDiff, drawAffinity);
  const aWin = Math.round(pA * 1000) / 10;
  const draw =
    Math.min(1000 - Math.round(aWin * 10), Math.round(pD * 1000)) / 10;
  const bWin = Math.max(0, Math.round((100 - aWin - draw) * 10) / 10);

  const expectedScoreA = pA + 0.5 * pD;
  const predA = Math.round(expectedScoreA * 100) / 10;
  const predB = Math.round((10 - predA) * 10) / 10;

  const totalGames =
    colorMode === "balanced"
      ? Math.min(
          aw.games.length,
          ab.games.length,
          bw.games.length,
          bb.games.length,
        ) * 2
      : colorMode === "a_white"
        ? Math.min(aw.games.length, bb.games.length)
        : Math.min(ab.games.length, bw.games.length);
  const maxRd = Math.max(a.rd, b.rd);
  const confidence: MatchPrediction["confidence"] =
    totalGames >= 40 && maxRd <= 65
      ? "High"
      : totalGames >= 15 && maxRd <= 110
        ? "Medium"
        : "Low";

  const favIsA = aWin >= bWin;
  const favName = favIsA ? a.displayName : b.displayName;
  const dogName = favIsA ? b.displayName : a.displayName;
  const favProb = favIsA ? aWin : bWin;
  const upsetRisk = Math.round((favIsA ? pB + pD : pA + pD) * 100);

  const nonRatingTop = factors
    .filter((f) => f.key !== "rating")
    .sort((x, y) => Math.abs(y.eloShift) - Math.abs(x.eloShift))[0];

  const wildcardFactor = factors
    .filter(
      (f) => f.key !== "rating" && (favIsA ? f.eloShift < -4 : f.eloShift > 4),
    )
    .sort((x, y) => Math.abs(y.eloShift) - Math.abs(x.eloShift))[0];

  const verdictTitle =
    Math.abs(aWin - bWin) < 5
      ? "Dead heat — coin flip matchup"
      : Math.abs(aWin - bWin) < 16
        ? `${favName} has a slight edge`
        : Math.abs(aWin - bWin) < 32
          ? `${favName} is the clear favorite`
          : `${favName} is heavily favored`;

  const verdictBody =
    `${favName} projects at ${favProb.toFixed(1)}% to win (${draw.toFixed(1)}% draw) based on the selected colors and available results.` +
    (nonRatingTop && Math.abs(nonRatingTop.eloShift) >= 6
      ? ` Largest adjustment from ${nonRatingTop.label} (+${Math.abs(nonRatingTop.eloShift)} Elo for ${nonRatingTop.eloShift > 0 ? a.displayName : b.displayName}).`
      : "");

  const wildcard = wildcardFactor
    ? `Upset angle for ${dogName}: ${wildcardFactor.label.toLowerCase()} (${wildcardFactor.summary})`
    : `Upset risk: ${dogName} wins or draws ${upsetRisk}% of the time.`;

  return {
    aWin,
    draw,
    bWin,
    effectiveEloDiff,
    expectedScoreA,
    predicted10: { a: predA, b: predB },
    odds: {
      a: Math.round((100 / Math.max(1, aWin)) * 100) / 100,
      draw: Math.round((100 / Math.max(1, draw)) * 100) / 100,
      b: Math.round((100 / Math.max(1, bWin)) * 100) / 100,
    },
    confidence,
    upsetRisk,
    h2h,
    metricsA: mA,
    metricsB: mB,
    factors,
    verdictTitle,
    verdictBody,
    wildcard,
    colorMode,
    lines,
  };
}
