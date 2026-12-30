import { type Row } from "./scan";
import { accuracy, agreement, expected, playedLikeRating } from "./benchmarks";

// A descriptive, rating-calibrated comparison of measured play quality
// against the fair bar for the player's own rating. These rules are not a
// trained classifier or a prevalence estimate, and only the platforms can
// confirm cheating.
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
function median(values: number[]) {
  if (!values.length) return null;
  const s = [...values].sort((a, b) => a - b);
  return (s[Math.floor((s.length - 1) / 2)] + s[Math.floor(s.length / 2)]) / 2;
}

function resolveSpeed(rows: Row[], speed?: string): string {
  if (speed && ["bullet", "blitz", "rapid"].includes(speed)) return speed;
  const inferred = rows.find((r) => r.speed)?.speed;
  return inferred || "blitz";
}

export function summarize(rows: Row[], speed?: string) {
  const resolvedSpeed = resolveSpeed(rows, speed);
  const ids = [...new Set(rows.filter((r) => !r.peer).map((r) => r.game))];
  const games = ids.map((game) => {
    const group = rows.filter((r) => r.game === game);
    const ownRows = group.filter((r) => !r.peer);
    const own = count(ownRows),
      other = count(group.filter((r) => r.peer));
    const first = ownRows[0] || group[0];
    const rating = first?.rating || null;
    const opponentRating = first?.opponentRating || null;
    const gameSpeed = first?.speed || resolvedSpeed;
    const bar = rating ? expected(rating, gameSpeed, opponentRating) : null;
    const measured = accuracy(ownRows) ?? 0;
    const top3 = agreement(ownRows, 3) ?? 0;
    const mistakes = own.moves
      ? Math.round((100 * own.mistakes) / own.moves)
      : 100;
    const comparable = own.moves >= 10 && other.moves >= 10;
    // A standout game clears the player's own rating bar on quality and on
    // engine agreement or avoiding big mistakes, by a wide margin.
    const standout =
      !!bar &&
      own.moves >= 10 &&
      measured >= bar.accuracy + 4 &&
      (top3 >= bar.top3 + 6 || mistakes <= bar.mistakes - 4);
    return {
      game,
      opponent: first?.opponent || "Unknown",
      rating,
      bar,
      accuracy: measured,
      top3,
      mistakes,
      own,
      other,
      comparable,
      standout,
    };
  });
  const qualified = games.filter((g) => g.own.moves >= 10 && g.rating);
  const n = qualified.length;
  const distinct = new Set(qualified.map((g) => g.opponent.toLowerCase())).size;
  const decisions = qualified.reduce((sum, g) => sum + g.own.moves, 0);
  const otherDecisions = qualified.reduce((sum, g) => sum + g.other.moves, 0);
  const enough = n >= 5 && distinct >= 3 && decisions >= 120;
  // The evidence ladder: a full verdict, a labeled first read, a labeled
  // glimpse of any single qualifying game, and only then nothing. A small
  // sample still gets measured and reported — with its weight stated.
  const tier = enough
    ? "full"
    : n >= 3 && distinct >= 2 && decisions >= 60
      ? "thin"
      : n >= 1
        ? "glimpse"
        : "limited";
  const flagged = qualified.filter((g) => g.standout).length;
  const percent = n ? Math.round((100 * flagged) / n) : null;
  const level =
    tier === "limited"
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
  // The limited message is a diagnosis of an unmeasurable sample; what to
  // do about it lives in the UI. Any tier that can be measured gets no
  // reason — it gets a verdict instead.
  const reason = !games.length
    ? "No games had usable moves."
    : !games.some((g) => g.rating)
      ? "We need the player’s rating in the game record to compare these moves."
      : !n
        ? "We need at least ten checked moves in one game with a player rating. Try a longer game or add more games."
        : "";
  // The rating whose fair bar best matches the quality of the checked play.
  const ownRows = rows.filter((r) => !r.peer);
  const measured = accuracy(ownRows);
  const rating = median(qualified.map((g) => g.rating!));
  const oppDiffs = qualified.flatMap((g) => {
    const o = rows.find((r) => !r.peer && r.game === g.game)?.opponentRating;
    return o && o > 0 ? [o] : [];
  });
  const medianOpp = median(oppDiffs);
  const bar = rating ? expected(rating, resolvedSpeed, medianOpp) : null;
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
    measured,
    bar,
    rating: rating ? Math.round(rating) : null,
    playedLike:
      measured != null ? playedLikeRating(measured, resolvedSpeed) : null,
    own: count(ownRows),
    speed: resolvedSpeed,
  };
}
