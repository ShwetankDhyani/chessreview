import type { Row } from "./scan";

// A descriptive comparison of the two sides of the same games.
// These rules are not a trained classifier or a prevalence estimate.
function count(side: Row[]) {
  const matches = side.filter((r) => r.match).length;
  const mistakes = side.filter((r) => r.loss >= 100).length;
  return {
    moves: side.length,
    matches,
    mistakes,
    rate: side.length ? Math.round((100 * matches) / side.length) : 0,
  };
}

export function summarize(rows: Row[]) {
  const ids = [...new Set(rows.filter((r) => !r.peer).map((r) => r.game))];
  const games = ids.map((game) => {
    const group = rows.filter((r) => r.game === game);
    const own = count(group.filter((r) => !r.peer)),
      other = count(group.filter((r) => r.peer));
    const comparable = own.moves >= 10 && other.moves >= 10;
    // Compare rates using integer arithmetic before rounding for display.
    const gap =
      comparable &&
      100 * (own.matches * other.moves - other.matches * own.moves) >=
        15 * own.moves * other.moves &&
      own.mistakes * other.moves < other.mistakes * own.moves;
    return { game, opponent: group[0].opponent, own, other, comparable, gap };
  });
  const included = games.filter((g) => g.comparable);
  const n = included.length;
  const distinct = new Set(included.map((g) => g.opponent.toLowerCase())).size;
  const decisions = included.reduce((sum, g) => sum + g.own.moves, 0);
  const otherDecisions = included.reduce((sum, g) => sum + g.other.moves, 0);
  const enough =
    n >= 5 && distinct >= 3 && Math.min(decisions, otherDecisions) >= 120;
  const flagged = included.filter((g) => g.gap).length;
  const percent = n ? Math.round((100 * flagged) / n) : null;
  const level = !enough
    ? "limited"
    : flagged * 5 >= 4 * n
      ? "review"
      : flagged * 2 >= n
        ? "mixed"
        : "none";
  const heading = {
    limited: "Too little evidence to tell",
    review: "A repeated pattern worth reviewing",
    mixed: "The results are mixed",
    none: "No consistent pattern stood out",
  }[level];
  const reason =
    n < 5
      ? "We need at least five games with enough moves on both sides against similarly rated opponents."
      : distinct < 3
        ? "We need games against at least three different opponents at a similar rating."
        : "We need at least 120 moves per side across comparable games.";
  return {
    games,
    n,
    distinct,
    decisions,
    otherDecisions,
    flagged,
    percent,
    level,
    heading,
    reason,
    own: count(rows.filter((r) => !r.peer)),
  };
}
