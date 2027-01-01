import type { ParsedGame, GameColor } from "./fetchPlayer";
export type ColorMode = "balanced" | "a_white" | "b_white";
export function readMode(value: string | null): ColorMode {
  return value === "a_white" || value === "b_white" ? value : "balanced";
}
export const bound = (x: number, limit: number) =>
  Math.max(-limit, Math.min(limit, x));
export const points = (g: ParsedGame) =>
  g.result === "win" ? 1 : g.result === "draw" ? 0.5 : 0;
export const expectation = (diff: number) => 1 / (1 + 10 ** (-diff / 400));
const day = 86400000;
export const freshness = (g: ParsedGame, days = 60) =>
  g.endTime > 0
    ? 2 ** (-Math.max(0, Date.now() - g.endTime) / (day * days))
    : 0;

// Compare with each opponent's actual rating at the time. A win over a much
// weaker player should barely change the forecast. Missing evidence adds zero.
function residual(g: ParsedGame, firstMove: number) {
  return (
    points(g) -
    expectation(
      g.playerRating -
        g.opponentRating +
        (g.color === "white" ? firstMove : -firstMove),
    )
  );
}
const usable = (g: ParsedGame) =>
  g.playerRating > 0 && g.opponentRating > 0 && g.endTime > 0;
export function form(games: ParsedGame[], firstMove = 25, halfLife = 45) {
  const sample = games.filter(usable).slice(0, 20);
  if (sample.length < 5) return null;
  let total = 0,
    weight = 0;
  sample.forEach((g, i) => {
    const w = Math.exp(-0.05 * i) * freshness(g, halfLife);
    total += residual(g, firstMove) * w;
    weight += w;
  });
  return weight < 1
    ? null
    : Math.round(bound((695 * total) / (weight + 8), 180));
}

export function score(games: ParsedGame[]) {
  return games.length
    ? Math.round(
        (100 * games.reduce((s, g) => s + points(g), 0)) / games.length,
      )
    : null;
}
function avgResidual(games: ParsedGame[], firstMove: number, halfLife: number) {
  let sum = 0,
    weight = 0;
  for (const g of games) {
    if (!usable(g)) continue;
    const w = freshness(g, halfLife);
    sum += w * residual(g, firstMove);
    weight += w;
  }
  return { mean: weight ? sum / weight : 0, weight };
}

export function sideStats(
  games: ParsedGame[],
  color: GameColor,
  firstMove: number,
  halfLife = 60,
) {
  const side = games.filter((g) => g.color === color);
  const own = avgResidual(side, firstMove, halfLife);
  const opposite = avgResidual(
    games.filter((g) => g.color !== color),
    firstMove,
    halfLife,
  );
  const n = Math.min(own.weight, opposite.weight);
  // Contrast the player's sides to avoid counting overall form twice.
  const edge =
    n >= 3
      ? Math.round(bound(((own.mean - opposite.mean) * 140 * n) / (n + 12), 42))
      : 0;
  return { games: side, score: score(side), edge };
}

export function mainLine(pgn: string) {
  return pgn
    .replace(/\[[^\]]*\]/g, " ")
    .replace(/\{[^}]*\}|;[^\n]*/g, " ")
    .replace(/\d+\.+|\$\d+|[?!]/g, " ")
    .trim()
    .split(/\s+/)
    .filter((m) =>
      /^(?:[KQRBN]?[a-h1-8]?x?[a-h][1-8](?:=[QRBN])?|O-O(?:-O)?)[+#]?$/.test(m),
    );
}

export type OpeningLine = {
  white: "a" | "b";
  moves: string;
  name: string;
  wOther: number | null;
  bOther: number | null;
  wGames: number;
  bGames: number;
  wScore: number;
  bScore: number;
  shift: number;
};

function paths(games: ParsedGame[]) {
  const out = new Map<string, ParsedGame[]>();
  for (const g of games) {
    const moves = g.line?.split(" ") || [];
    const keys = [2, 4, 6, 8]
      .filter((n) => n <= moves.length)
      .map((n) => moves.slice(0, n).join(" "));
    if (!keys.length && g.openingEco) keys.push(g.openingEco);
    for (const key of keys) {
      if (!out.has(key)) out.set(key, []);
      out.get(key)!.push(g);
    }
  }
  return out;
}

export function openingMatch(
  white: ParsedGame[],
  black: ParsedGame[],
  side: "a" | "b",
  firstMove: number,
  halfLife = 60,
) {
  const wMap = paths(white),
    bMap = paths(black);
  const candidates: OpeningLine[] = [];
  for (const [key, w] of wMap) {
    const b = bMap.get(key);
    if (!b || Math.min(w.length, b.length) < 2) continue;
    const wr = avgResidual(w, firstMove, halfLife),
      br = avgResidual(b, firstMove, halfLife);
    const outsideW = avgResidual(
      white.filter((g) => !w.includes(g)),
      firstMove,
      halfLife,
    );
    const outsideB = avgResidual(
      black.filter((g) => !b.includes(g)),
      firstMove,
      halfLife,
    );
    const n = Math.min(wr.weight, br.weight);
    // Estimate a line-specific change relative to other openings with the same
    // pieces. Require non-overlapping samples and shrink sparse or rare lines.
    const delta = wr.mean - outsideW.mean - (br.mean - outsideB.mean);
    const overlap = Math.sqrt(
      (w.length * b.length) / (white.length * black.length),
    );
    const shift =
      n >= 2.5 && Math.min(outsideW.weight, outsideB.weight) >= 2.5
        ? Math.round(bound(((delta * 130 * n) / (n + 6)) * overlap, 25))
        : 0;
    const names = [...w, ...b].map((g) =>
      g.openingName.split(/:|\s+\d+\./)[0].trim(),
    );
    const name = names.every((v) => v === names[0]) ? names[0] : "";
    const moves = key
      .split(" ")
      .map((m, i) => (i % 2 ? m : i / 2 + 1 + ". " + m))
      .join(" ");
    candidates.push({
      white: side,
      moves: /^[A-E]\d\d$/.test(key) ? key : moves,
      name,
      wOther: score(white.filter((g) => !w.includes(g))),
      bOther: score(black.filter((g) => !b.includes(g))),
      wGames: w.length,
      bGames: b.length,
      wScore: score(w)!,
      bScore: score(b)!,
      shift,
    });
  }
  // Prefer a specific continuation when both players repeat it. Never count
  // the parent and its variation as two separate pieces of evidence.
  const chosen: OpeningLine[] = [];
  for (const line of candidates.sort(
    (a, b) =>
      Number(!!b.shift) - Number(!!a.shift) ||
      Math.sqrt(b.wGames * b.bGames) * Math.sqrt(b.moves.length) -
        Math.sqrt(a.wGames * a.bGames) * Math.sqrt(a.moves.length),
  )) {
    if (
      chosen.some(
        (x) => x.moves.startsWith(line.moves) || line.moves.startsWith(x.moves),
      )
    )
      continue;
    chosen.push(line);
    if (chosen.length === 3) break;
  }
  return chosen;
}

export function matchSides(
  a: ParsedGame[],
  b: ParsedGame[],
  mode: ColorMode,
  firstMove = 25,
  halfLife = 60,
) {
  const aw = sideStats(a, "white", firstMove, halfLife),
    ab = sideStats(a, "black", firstMove, halfLife);
  const bw = sideStats(b, "white", firstMove, halfLife),
    bb = sideStats(b, "black", firstMove, halfLife);
  const whiteA =
    mode !== "b_white"
      ? openingMatch(aw.games, bb.games, "a", firstMove, halfLife)
      : [];
  const whiteB =
    mode !== "a_white"
      ? openingMatch(bw.games, ab.games, "b", firstMove, halfLife)
      : [];
  const shift = (lines: OpeningLine[]) =>
    bound(
      lines.reduce((s, line) => s + line.shift, 0),
      30,
    );
  return {
    aw,
    ab,
    bw,
    bb,
    lines: [...whiteA, ...whiteB],
    aWhite: firstMove + aw.edge - bb.edge,
    bWhite: firstMove + bw.edge - ab.edge,
    openingA: shift(whiteA),
    openingB: shift(whiteB),
  };
}
