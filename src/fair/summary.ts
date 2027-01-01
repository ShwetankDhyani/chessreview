import { ratingWindow, type Row } from "./scan";
import {
  averageMetrics,
  measures,
  quantile,
  reference,
  standsOut,
} from "./benchmarks";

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

// A cohort describes the opponents in this scan. Never translate one site's
// rating onto another ladder or assume an unknown time control was blitz.
export function summarize(rows: Row[], speed?: string, anchor?: number) {
  const ownRows = rows.filter((r) => !r.peer);
  const platform = ownRows[0]?.platform;
  const resolvedSpeed = ownRows[0]?.speed;
  const consistent =
    (platform === "Lichess" || platform === "Chess.com") &&
    !!resolvedSpeed &&
    ["bullet", "blitz", "rapid"].includes(resolvedSpeed) &&
    (!speed || resolvedSpeed === speed) &&
    rows.every((r) => r.platform === platform && r.speed === resolvedSpeed);
  const grouped = new Map<number, Row[]>();
  for (const row of rows) {
    if (!grouped.has(row.game)) grouped.set(row.game, []);
    grouped.get(row.game)!.push(row);
  }
  const samples = Array.from(grouped, ([game, group]) => {
    const player = group.filter((r) => !r.peer);
    const peers = group.filter((r) => r.peer);
    const first = player[0];
    if (!first) return null;
    const { rating, opponentRating, opponent } = first;
    const own = count(player),
      other = count(peers);
    const comparable =
      rating != null &&
      rating > 0 &&
      opponentRating != null &&
      opponentRating > 0 &&
      !first.provisional &&
      !!opponent &&
      opponent !== "Unknown" &&
      own.moves >= 10 &&
      other.moves >= 10 &&
      Math.abs(rating - opponentRating) <= ratingWindow;
    const values = measures(player);
    return {
      game,
      rating,
      opponentRating,
      opponent,
      own,
      other,
      comparable,
      values,
      accuracy: values.accuracy,
      top3: values.top3,
      mistakes: values.mistakes,
      peerValues: comparable ? measures(peers) : null,
    };
  }).filter((g) => g !== null);
  const candidates = samples.filter((g) => consistent && g.comparable);
  // Freeze this window across the score and leave-one-game-out checks.
  const center =
    anchor ??
    (candidates.length
      ? quantile(
          candidates.map((g) => g.rating!),
          0.5,
        )
      : null);
  const qualified = candidates.filter(
    (g) =>
      center != null &&
      Math.abs(g.rating! - center) <= ratingWindow &&
      Math.abs(g.opponentRating! - center) <= ratingWindow,
  );
  const ids = new Set(qualified.map((g) => g.game));
  const n = qualified.length;
  const opponents = new Map<string, typeof qualified>();
  for (const g of qualified) {
    const name = g.opponent.toLowerCase();
    if (!opponents.has(name)) opponents.set(name, []);
    opponents.get(name)!.push(g);
  }
  // Average rematches first, giving each distinct opponent one observation
  // on each side. Long games and repeated opponents cannot set the range.
  const byOpponent = Array.from(opponents.values());
  const distinct = opponents.size;
  const decisions = qualified.reduce((s, g) => s + g.own.moves, 0);
  const otherDecisions = qualified.reduce((s, g) => s + g.other.moves, 0);
  const sufficient = distinct >= 4 && Math.min(decisions, otherDecisions) >= 60;
  const tier = !n
    ? "limited"
    : !sufficient
      ? "glimpse"
      : distinct >= 5 && Math.min(decisions, otherDecisions) >= 120
        ? "full"
        : "thin";
  const actual = n
    ? averageMetrics(
        byOpponent.map((group) => averageMetrics(group.map((g) => g.values))),
      )
    : null;
  const bar = sufficient
    ? reference(
        byOpponent.map((group) =>
          averageMetrics(group.map((g) => g.peerValues!)),
        ),
      )
    : null;
  const games = samples.map((g) => {
    const included = ids.has(g.game);
    return {
      ...g,
      included,
      bar: included ? bar : null,
      standout: included && !!bar && standsOut(g.values, bar),
      peerStandout:
        included && !!bar && !!g.peerValues && standsOut(g.peerValues, bar),
    };
  });
  const flagged = games.filter((g) => g.standout).length;
  const percent = bar ? Math.round((100 * flagged) / n) : null;
  const level = !bar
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
  const reason = !samples.length
    ? "No games had usable moves."
    : !consistent
      ? "Use games from one platform and one format. Pasted games need matching Site and TimeControl headers. You can still replay the moves."
      : !n
        ? "No matched games. Both players need ratings within 150 points and at least ten checked moves each."
        : !bar
          ? "A score needs four different matched opponents and at least 60 checked moves on each side."
          : "";
  return {
    games,
    n,
    distinct,
    decisions,
    otherDecisions,
    flagged,
    percent,
    level,
    tier,
    heading,
    reason,
    actual,
    measured: actual?.accuracy ?? null,
    bar,
    platform: consistent ? platform : undefined,
    speed: consistent ? resolvedSpeed : "unknown",
    center,
    rating: n
      ? Math.round(
          quantile(
            qualified.map((g) => g.rating!),
            0.5,
          ),
        )
      : null,
    peerLow: n ? Math.min(...qualified.map((g) => g.opponentRating!)) : null,
    peerHigh: n ? Math.max(...qualified.map((g) => g.opponentRating!)) : null,
    own: count(ownRows),
  };
}
