import { stats, type Row } from "./scan";
import { summarize } from "./summary";

export { accuracy, agreement } from "./benchmarks";

function timing(rows: Row[]) {
  const t = rows
    .flatMap((r) => (r.seconds === null ? [] : [r.seconds]))
    .sort((a, b) => a - b);
  if (t.length < 10) return null;
  return {
    count: t.length,
    low: t[Math.floor(t.length * 0.25)],
    high: t[Math.floor(t.length * 0.75)],
    median: stats(rows)!.time,
  };
}
function medianSeconds(rows: Row[]) {
  const t = rows
    .flatMap((r) => (r.seconds === null ? [] : [r.seconds]))
    .sort((a, b) => a - b);
  if (t.length < 5) return null;
  return (t[Math.floor((t.length - 1) / 2)] + t[Math.floor(t.length / 2)]) / 2;
}
// Ignore an apparent streak across a skipped move, an opening or a new game.
export function longestRun(own: Row[]) {
  let length = 0,
    best = 0,
    start = 0,
    last = NaN;
  own.forEach((r, i) => {
    const move = Number(r.fen.split(" ")[5]);
    const follows = own[i - 1]?.game === r.game && move === last + 1;
    length = r.match ? (follows ? length + 1 : 1) : 0;
    last = move;
    if (length > best) {
      best = length;
      start = i + 1 - length;
    }
  });
  return best >= 3 ? { start, length: best, first: own[start] } : null;
}

export function evidence(rows: Row[], speed = "blitz") {
  const report = summarize(rows, speed);
  const own = rows.filter((r) => !r.peer);
  const games = report.games.map((g) => {
    const group = own.filter((r) => r.game === g.game);
    return {
      ...g,
      first: group[0],
      loss: stats(group)?.loss ?? 0,
    };
  });
  const qualified = new Set(
    games
      .filter((g) => g.comparable && g.rating && g.first.opponentRating)
      .map((g) => g.game),
  );
  const paired = own.filter((r) => qualified.has(r.game));
  const peers = rows.filter((r) => r.peer && qualified.has(r.game));
  const eligible = games.filter((g) => g.own.moves >= 10);
  const scores = eligible.map((g) => g.accuracy);
  const mean = scores.reduce((a, b) => a + b, 0) / scores.length;
  const spread =
    scores.length < 3
      ? null
      : Math.sqrt(
          scores.reduce((a, b) => a + (b - mean) ** 2, 0) / scores.length,
        );
  const rated = games
    .filter((g) => g.rating && /^\d{4}-\d{2}-\d{2}$/.test(g.first?.date || ""))
    .reverse()
    .sort((a, b) => (a.first?.date || "").localeCompare(b.first?.date || ""));
  const middle = own.filter((r) => r.phase === "Middlegame");
  const ending = own.filter((r) => r.phase === "Endgame");
  const normal = own.filter((r) => r.remaining !== null && r.remaining > 30);
  const pressure = own.filter((r) => r.remaining !== null && r.remaining <= 30);
  const close = normal.filter(
    (r) => r.choices[0].score - r.choices[1].score <= 20,
  );
  const separated = normal.filter(
    (r) => r.choices[0].score - r.choices[1].score >= 70,
  );
  // A classic tell: quick on the engine's move when the position really
  // demands thought, and slower when they miss it.
  const quick = medianSeconds(separated.filter((r) => r.rank === 1));
  const slow = medianSeconds(separated.filter((r) => r.rank !== 1));
  const fastBest =
    quick != null && slow != null && slow > 0
      ? { quick, slow, ratio: quick / slow }
      : null;
  return {
    games,
    run: longestRun(own),
    report,
    paired,
    peers,
    own,
    accuracy: report.measured,
    spread,
    rated,
    eligible,
    middle,
    ending,
    normal,
    pressure,
    close: timing(close),
    separated: timing(separated),
    clock: timing(own),
    score: stats(own)!,
    playedLike: report.playedLike,
    fastBest,
    speed,
  };
}
