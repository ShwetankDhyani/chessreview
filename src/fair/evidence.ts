import { caps2GameAccuracy } from "../analysis/caps2Accuracy";
import { winPercentFromCp } from "../analysis/expectedPoints";
import { stats, type Row } from "./scan";
import { summarize } from "./summary";

export function accuracy(rows: Row[]) {
  if (!rows.length) return null;
  return (
    Math.round(
      10 *
        caps2GameAccuracy(
          rows.map((r) => {
            const before = r.choices[0].score;
            return (
              (winPercentFromCp(before) - winPercentFromCp(before - r.loss)) /
              100
            );
          }),
        ),
    ) / 10
  );
}

export function agreement(rows: Row[], rank: number) {
  if (!rows.length) return null;
  return (
    Math.round(
      (1000 * rows.filter((r) => r.rank > 0 && r.rank <= rank).length) /
        rows.length,
    ) / 10
  );
}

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

export function evidence(rows: Row[]) {
  const report = summarize(rows);
  const own = rows.filter((r) => !r.peer);
  const games = report.games.map((g) => {
    const group = own.filter((r) => r.game === g.game);
    const first = group[0];
    return {
      ...g,
      first,
      accuracy: accuracy(group)!,
      loss: stats(group)!.loss,
      top3: agreement(group, 3)!,
    };
  });
  const qualified = new Set(
    games.filter((g) => g.comparable).map((g) => g.game),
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
    .filter((g) => g.first.rating && /^\d{4}-\d{2}-\d{2}$/.test(g.first.date))
    .reverse()
    .sort((a, b) => a.first.date.localeCompare(b.first.date));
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
  return {
    games,
    run: longestRun(own),
    report,
    paired,
    peers,
    own,
    accuracy: accuracy(own),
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
  };
}
