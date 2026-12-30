import type { ParsedGame, PlayerSnapshot, PredictorSpeed } from "./fetchPlayer";

export type ColorMode = "balanced" | "a_white" | "b_white";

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
};

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function scoreValue(r: ParsedGame["result"]): number {
  return r === "win" ? 1 : r === "draw" ? 0.5 : 0;
}

function pctScore(games: ParsedGame[], minGames = 3): number | null {
  if (games.length < minGames) return null;
  return Math.round((100 * games.reduce((s, g) => s + scoreValue(g.result), 0)) / games.length);
}

/** Smooth Elo performance estimate using logistic inverse with shrinkage. */
function performanceRating(games: ParsedGame[], anchor: number): number | null {
  const usable = games.filter((g) => g.opponentRating > 0);
  if (usable.length < 5) return null;
  // Exponential recency weighting: newest game weight = 1, 20th game ~ 0.45.
  let wSum = 0;
  let oppSum = 0;
  let sSum = 0;
  usable.forEach((g, i) => {
    const w = Math.exp(-i * 0.04);
    wSum += w;
    oppSum += w * g.opponentRating;
    sSum += w * scoreValue(g.result);
  });
  const avgOpp = oppSum / wSum;
  // Shrink toward 0.5 with 3 virtual games to prevent 5-0 blowing up to +800.
  const shrunk = (sSum + 1.5) / (wSum + 3);
  const clamped = clamp(shrunk, 0.05, 0.95);
  const delta = -400 * Math.log10(1 / clamped - 1);
  return Math.round(avgOpp + clamp(delta, -320, 320));
}

function computeStreak(games: ParsedGame[]): { type: "W" | "L" | "D"; count: number } {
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

export function extractMetrics(p: PlayerSnapshot): PlayerProfileMetrics {
  const games = p.games;
  const recent20 = games.slice(0, 20);
  const recentEloPerf = performanceRating(recent20, p.currentRating);
  const formDelta =
    recentEloPerf != null ? clamp(recentEloPerf - p.currentRating, -260, 260) : 0;

  const whiteGames = games.filter((g) => g.color === "white");
  const blackGames = games.filter((g) => g.color === "black");
  const draws = games.filter((g) => g.result === "draw").length;
  const drawRate = games.length >= 6 ? draws / games.length : 0.06;

  // Post-loss performance (games played chronologically right after a loss).
  // `games` is newest-first, so game[i] was played AFTER game[i+1].
  const afterLoss: ParsedGame[] = [];
  for (let i = 0; i + 1 < games.length; i++) {
    if (games[i + 1].result === "loss") afterLoss.push(games[i]);
  }
  const tiltScore = pctScore(afterLoss, 4);

  const losses = games.filter((g) => g.result === "loss");
  const wins = games.filter((g) => g.result === "win");
  const timeoutLossRate = losses.length >= 4
    ? Math.round((100 * losses.filter((g) => g.termination === "timeout").length) / losses.length)
    : 0;
  const timeoutWinRate = wins.length >= 4
    ? Math.round((100 * wins.filter((g) => g.termination === "timeout").length) / wins.length)
    : 0;
  const resignLossRate = losses.length >= 4
    ? Math.round((100 * losses.filter((g) => g.termination === "resign").length) / losses.length)
    : 0;

  const longGames = games.filter((g) => g.moves >= 40);
  const shortGames = games.filter((g) => g.moves > 0 && g.moves <= 25);
  const vsStronger = games.filter(
    (g) => g.opponentRating > 0 && g.opponentRating >= p.currentRating + 75,
  );
  const vsWeaker = games.filter(
    (g) => g.opponentRating > 0 && g.opponentRating <= p.currentRating - 75,
  );

  const now = Date.now();
  const latestEnd = games[0]?.endTime || 0;
  const daysSinceLastGame =
    latestEnd > 0 ? Math.max(0, Math.round((now - latestEnd) / 86400000)) : null;
  const gamesLast24h = games.filter((g) => g.endTime > 0 && now - g.endTime <= 86400000).length;

  const openingMap = new Map<string, { eco: string; name: string; count: number; pts: number }>();
  for (const g of games) {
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
    last10: games.slice(0, 10).map((g) => (g.result === "win" ? "W" : g.result === "loss" ? "L" : "D")),
    topOpenings,
    crossFormatEdge,
  };
}

/** Direct head-to-head record found inside either player's recent game archive. */
function findDirectH2H(a: PlayerSnapshot, b: PlayerSnapshot) {
  const seen = new Set<string>();
  let aWins = 0,
    draws = 0,
    bWins = 0;
  for (const g of a.games) {
    if (g.opponent.toLowerCase() !== b.username) continue;
    const key = g.url || `${Math.round(g.endTime / 10000)}-${g.color}`;
    if (seen.has(key)) continue;
    seen.add(key);
    if (g.result === "win") aWins++;
    else if (g.result === "draw") draws++;
    else bWins++;
  }
  for (const g of b.games) {
    if (g.opponent.toLowerCase() !== a.username) continue;
    const key = g.url || `${Math.round(g.endTime / 10000)}-${g.color === "white" ? "black" : "white"}`;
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
  const mA = extractMetrics(a);
  const mB = extractMetrics(b);
  const h2h = findDirectH2H(a, b);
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
  const formShift = Math.round(clamp((mA.formDelta - mB.formDelta) * 0.28, -75, 75));
  factors.push({
    key: "form",
    label: "Recent form (last 20)",
    category: "Objective",
    aDisplay: mA.recentEloPerf ? `${mA.recentEloPerf} perf (${mA.formDelta >= 0 ? "+" : ""}${mA.formDelta})` : "—",
    bDisplay: mB.recentEloPerf ? `${mB.recentEloPerf} perf (${mB.formDelta >= 0 ? "+" : ""}${mB.formDelta})` : "—",
    eloShift: formShift,
    summary:
      Math.abs(formShift) < 8
        ? "Both players are performing close to their official rating."
        : `${formShift > 0 ? a.displayName : b.displayName} is in noticeably sharper recent form.`,
  });

  // 3. Color Advantage (actual White/Black performance + base 30 Elo first-move edge)
  let colorShift = 0;
  let colorSummary = "Balanced colors (average of White and Black games).";
  if (colorMode === "a_white") {
    const aBias = mA.whiteScore != null ? (mA.whiteScore - 50) * 0.5 : 0;
    const bBias = mB.blackScore != null ? (50 - mB.blackScore) * 0.5 : 0;
    colorShift = Math.round(clamp(30 + (aBias + bBias) * 0.5, -20, 75));
    colorSummary = `${a.displayName} has the White pieces (first-move edge + actual color splits).`;
  } else if (colorMode === "b_white") {
    const bBias = mB.whiteScore != null ? (mB.whiteScore - 50) * 0.5 : 0;
    const aBias = mA.blackScore != null ? (50 - mA.blackScore) * 0.5 : 0;
    colorShift = -Math.round(clamp(30 + (bBias + aBias) * 0.5, -20, 75));
    colorSummary = `${b.displayName} has the White pieces (first-move edge + actual color splits).`;
  } else if (mA.whiteScore != null && mA.blackScore != null && mB.whiteScore != null && mB.blackScore != null) {
    const aMean = (mA.whiteScore + mA.blackScore) / 2;
    const bMean = (mB.whiteScore + mB.blackScore) / 2;
    colorShift = Math.round(clamp((aMean - bMean) * 0.35, -22, 22));
  }
  factors.push({
    key: "color",
    label: "Color matchup",
    category: "Objective",
    aDisplay: `W ${mA.whiteScore ?? "—"}% · B ${mA.blackScore ?? "—"}%`,
    bDisplay: `W ${mB.whiteScore ?? "—"}% · B ${mB.blackScore ?? "—"}%`,
    eloShift: colorShift,
    summary: colorSummary,
  });

  // 4. Direct H2H (Bayesian-shrunk toward 0 for small sample sizes)
  if (h2h.total > 0) {
    const aPts = h2h.aWins + 0.5 * h2h.draws;
    const shrunk = (aPts + 2) / (h2h.total + 4);
    const h2hShift = Math.round(clamp((shrunk - 0.5) * 180, -65, 65));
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
  const expDiff = Math.log10((a.totalFormatGames + 20) / (b.totalFormatGames + 20));
  const crossDiff = mA.crossFormatEdge - mB.crossFormatEdge;
  const speedWeight = a.speed === "bullet" ? 1.25 : a.speed === "blitz" ? 1.0 : 0.7;
  const formatShift = Math.round(clamp((expDiff * 18 + crossDiff * 0.08) * speedWeight, -45, 45));
  factors.push({
    key: "format",
    label: "Format & speed fit",
    category: "Format & Speed",
    aDisplay: `${a.totalFormatGames.toLocaleString()} ${a.speed} games`,
    bDisplay: `${b.totalFormatGames.toLocaleString()} ${b.speed} games`,
    eloShift: formatShift,
    summary:
      Math.abs(formatShift) < 6
        ? "Similar experience and comfort level at this time control."
        : `${formatShift > 0 ? a.displayName : b.displayName} is more specialized in ${a.speed}.`,
  });

  // 6. Time-Trouble & Flagging Edge (weighted heavier in bullet/blitz!)
  const timeMult = a.speed === "bullet" ? 1.3 : a.speed === "blitz" ? 0.9 : 0.45;
  const flagEdgeA = mA.timeoutWinRate - mA.timeoutLossRate;
  const flagEdgeB = mB.timeoutWinRate - mB.timeoutLossRate;
  const timeShift = Math.round(clamp((flagEdgeA - flagEdgeB) * 0.35 * timeMult, -42, 42));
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
    mA.tiltScore != null && mB.tiltScore != null ? (mA.tiltScore - mB.tiltScore) * 0.45 : 0;
  const streakA = mA.currentStreak.type === "W" ? Math.min(5, mA.currentStreak.count) * 4 : mA.currentStreak.type === "L" ? -Math.min(5, mA.currentStreak.count) * 5 : 0;
  const streakB = mB.currentStreak.type === "W" ? Math.min(5, mB.currentStreak.count) * 4 : mB.currentStreak.type === "L" ? -Math.min(5, mB.currentStreak.count) * 5 : 0;
  const psychShift = Math.round(clamp(tiltDiff + (streakA - streakB) * 0.8, -45, 45));
  factors.push({
    key: "psych",
    label: "Tilt & momentum",
    category: "Psychological",
    aDisplay: `${mA.currentStreak.type}${mA.currentStreak.count} · ${mA.tiltScore ?? "—"}% post-loss`,
    bDisplay: `${mB.currentStreak.type}${mB.currentStreak.count} · ${mB.tiltScore ?? "—"}% post-loss`,
    eloShift: psychShift,
    summary:
      Math.abs(psychShift) < 6
        ? "Comparable composure and recent momentum."
        : `${psychShift > 0 ? a.displayName : b.displayName} holds the mental edge (hotter streak / lower tilt).`,
  });

  // 8. Rust / Fatigue Activity Factor
  const rustA = mA.daysSinceLastGame != null && mA.daysSinceLastGame > 14 ? Math.min(35, (mA.daysSinceLastGame - 14) * 0.8) : 0;
  const rustB = mB.daysSinceLastGame != null && mB.daysSinceLastGame > 14 ? Math.min(35, (mB.daysSinceLastGame - 14) * 0.8) : 0;
  const fatA = mA.gamesLast24h >= 12 ? Math.min(20, (mA.gamesLast24h - 10) * 1.5) : 0;
  const fatB = mB.gamesLast24h >= 12 ? Math.min(20, (mB.gamesLast24h - 10) * 1.5) : 0;
  const activityShift = Math.round(clamp((rustB + fatB) - (rustA + fatA), -40, 40));
  factors.push({
    key: "activity",
    label: "Activity, rust & fatigue",
    category: "Psychological",
    aDisplay: `${mA.daysSinceLastGame ?? "—"}d ago · ${mA.gamesLast24h}/24h`,
    bDisplay: `${mB.daysSinceLastGame ?? "—"}d ago · ${mB.gamesLast24h}/24h`,
    eloShift: activityShift,
    summary:
      Math.abs(activityShift) < 5
        ? "Both players appear warmed up without heavy session fatigue."
        : `${activityShift > 0 ? a.displayName : b.displayName} is fresher / less rusty right now.`,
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
    label: "Giant-killer / clutch",
    category: "Psychological",
    aDisplay: `${mA.vsStrongerScore ?? "—"}% vs +75 Elo`,
    bDisplay: `${mB.vsStrongerScore ?? "—"}% vs +75 Elo`,
    eloShift: clutchShift,
    summary:
      Math.abs(clutchShift) < 5
        ? "Similar grit against higher-rated opposition."
        : `${clutchShift > 0 ? a.displayName : b.displayName} handles stronger opponents better.`,
  });

  // 10. Endgame & Swindle Grit (long games + lower early resign rate)
  const longEdge =
    mA.longGameScore != null && mB.longGameScore != null
      ? (mA.longGameScore - mB.longGameScore) * 0.3
      : 0;
  const gritEdge = (mB.resignLossRate - mA.resignLossRate) * 0.12;
  const styleShift = Math.round(clamp(longEdge + gritEdge, -28, 28));
  factors.push({
    key: "endgame",
    label: "Endgame & fighting grit",
    category: "Style",
    aDisplay: `${mA.longGameScore ?? "—"}% long · ${mA.resignLossRate}% resign`,
    bDisplay: `${mB.longGameScore ?? "—"}% long · ${mB.resignLossRate}% resign`,
    eloShift: styleShift,
    summary:
      Math.abs(styleShift) < 5
        ? "Even endgame conversion and practical resistance."
        : `${styleShift > 0 ? a.displayName : b.displayName} fights harder in deep endgames.`,
  });

  const effectiveEloDiff = factors.reduce((sum, f) => sum + f.eloShift, 0);

  // Calibrated draw affinity from rating level, time control, and actual draw rates.
  const avgRating = (a.currentRating + b.currentRating) / 2;
  const speedDrawBase = a.speed === "rapid" ? 0.09 : a.speed === "blitz" ? 0.055 : 0.032;
  const ratingDrawBoost = clamp((avgRating - 1200) / 1400, 0, 1) * 0.14;
  const empiricalDraw = (mA.drawRate + mB.drawRate) / 2;
  const drawAffinity = clamp(speedDrawBase + ratingDrawBoost * 0.7 + empiricalDraw * 0.45, 0.03, 0.38);

  const { pA, pD, pB } = davidsonWDL(effectiveEloDiff, drawAffinity);
  const aWin = Math.round(pA * 1000) / 10;
  const draw = Math.round(pD * 1000) / 10;
  const bWin = Math.round((100 - aWin - draw) * 10) / 10;

  const expectedScoreA = pA + 0.5 * pD;
  const predA = Math.round(expectedScoreA * 100) / 10;
  const predB = Math.round((10 - predA) * 10) / 10;

  const totalGames = Math.min(a.games.length, b.games.length);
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
    .filter((f) => f.key !== "rating" && (favIsA ? f.eloShift < -4 : f.eloShift > 4))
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
    `${favName} projects at ${favProb.toFixed(1)}% to win (${draw.toFixed(1)}% draw) after weighing rating, form, speed fit, color splits, tilt, and fatigue.` +
    (nonRatingTop && Math.abs(nonRatingTop.eloShift) >= 6
      ? ` Biggest non-rating swing: ${nonRatingTop.label} (${nonRatingTop.eloShift > 0 ? "+" : ""}${nonRatingTop.eloShift} Elo for ${nonRatingTop.eloShift > 0 ? a.displayName : b.displayName}).`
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
  };
}
