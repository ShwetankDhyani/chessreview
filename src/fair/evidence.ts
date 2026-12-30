import { stats, type Row } from "./scan";
import { summarize } from "./summary";
import {
  acpl,
  agreement,
  isTrivialMove,
  moveGap,
  moveZScore,
  rowWinLoss,
} from "./benchmarks";

export { accuracy, agreement, acpl } from "./benchmarks";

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
// Ignore an apparent streak across a skipped move, an opening, trivial
// recaptures / obvious one-move shots, or a new game.
export function longestRun(own: Row[]) {
  let length = 0,
    best = 0,
    start = 0,
    last = NaN;
  own.forEach((r, i) => {
    const move = Number(r.fen.split(" ")[5]);
    const follows = own[i - 1]?.game === r.game && move === last + 1;
    const counts = r.match && !isTrivialMove(r);
    length = counts ? (follows ? length + 1 : 1) : 0;
    last = move;
    if (length > best) {
      best = length;
      start = i + 1 - length;
    }
  });
  return best >= 3 ? { start, length: best, first: own[start] } : null;
}

export function evidence(rows: Row[], speed?: string) {
  const report = summarize(rows, speed);
  const resolvedSpeed = report.speed;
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

  // Regan-style complexity-weighted expected-loss z-score on qualifying games.
  const qualIds = new Set(
    games.filter((g) => g.rating && g.own.moves >= 10).map((g) => g.game),
  );
  const qualOwn = own.filter((r) => qualIds.has(r.game));
  const zScore = moveZScore(qualOwn, report.rating, resolvedSpeed);

  // Hard vs easy move accuracy gap (catches selective engine use).
  const hardMoves = qualOwn.filter(
    (r) => moveGap(r) < 40 && Math.abs(r.choices[0]?.score ?? 0) < 300,
  );
  const easyMoves = qualOwn.filter((r) => moveGap(r) >= 100);
  const hardVsEasy =
    hardMoves.length >= 15 && easyMoves.length >= 10
      ? {
          hardLoss:
            Math.round(
              (10 * hardMoves.reduce((s, r) => s + rowWinLoss(r), 0)) /
                hardMoves.length,
            ) / 10,
          easyLoss:
            Math.round(
              (10 * easyMoves.reduce((s, r) => s + rowWinLoss(r), 0)) /
                easyMoves.length,
            ) / 10,
          hardCount: hardMoves.length,
          easyCount: easyMoves.length,
        }
      : null;

  // Time-pressure resilience: engine users stay flat or improve under <=30s.
  const pressureGap =
    pressure.length >= 10 && normal.length >= 20
      ? {
          pressureLoss:
            Math.round(
              (10 * pressure.reduce((s, r) => s + rowWinLoss(r), 0)) /
                pressure.length,
            ) / 10,
          normalLoss:
            Math.round(
              (10 * normal.reduce((s, r) => s + rowWinLoss(r), 0)) /
                normal.length,
            ) / 10,
          pressureCount: pressure.length,
          normalCount: normal.length,
        }
      : null;

  // Kaladin-inspired self-baseline shift: compare older half vs newer half
  // of dated qualifying games.
  const datedQual = rated.filter((g) => g.own.moves >= 10);
  let shift: {
    olderAcc: number;
    newerAcc: number;
    delta: number;
    games: number;
  } | null = null;
  if (datedQual.length >= 8) {
    const mid = Math.floor(datedQual.length / 2);
    const older = datedQual.slice(0, mid);
    const newer = datedQual.slice(mid);
    const olderAcc = older.reduce((s, g) => s + g.accuracy, 0) / older.length;
    const newerAcc = newer.reduce((s, g) => s + g.accuracy, 0) / newer.length;
    shift = {
      olderAcc: Math.round(olderAcc * 10) / 10,
      newerAcc: Math.round(newerAcc * 10) / 10,
      delta: Math.round((newerAcc - olderAcc) * 10) / 10,
      games: datedQual.length,
    };
  }

  // Selective-cheater metrics: Top-1 / Top-2 / Top-3 agreement across all
  // games with >= 6 checked moves (recovers short crushed games like 86% top-1
  // in 7 moves!), trimmed ACPL (drops worst 10% blunders), per-game mean
  // accuracy (immune to one throwing game nuking pooled harmonic mean), and
  // opening-move timing tell (slow 3-8s copying on moves 2-6).
  const moveSampleIds = new Set(
    games.filter((g) => g.rating && g.own.moves >= 6).map((g) => g.game),
  );
  const moveSample = own.filter((r) => moveSampleIds.has(r.game));
  const agreementRows = moveSample.length >= 10 ? moveSample : qualOwn;
  const top1 = agreement(agreementRows, 1);
  const top2 = agreement(agreementRows, 2);
  const top3All = agreement(agreementRows, 3);
  const avgAcpl = acpl(agreementRows);
  const trimmedAvgAcpl = acpl(agreementRows, 0.1);
  const perGameMeanAcc = eligible.length
    ? Math.round(
        (10 * eligible.reduce((s, g) => s + g.accuracy, 0)) / eligible.length,
      ) / 10
    : report.measured;
  // Opening-move timing (moves 2..6): honest players slam out 1-2s moves;
  // players copying to an engine often take 3-9s right from move 2.
  const openingTimes = games.flatMap((g) => {
    const t = g.first?.clockTrace?.times.slice(1, 6) ?? [];
    return t.filter((v): v is number => v != null && v >= 0);
  });
  const openingSorted = [...openingTimes].sort((a, b) => a - b);
  const openingSlow =
    openingSorted.length >= 15
      ? {
          count: openingSorted.length,
          median:
            Math.round(10 * openingSorted[Math.floor(openingSorted.length / 2)]) /
            10,
          fastShare: Math.round(
            (100 * openingSorted.filter((v) => v <= 1.5).length) /
              openingSorted.length,
          ),
          suspicious:
            openingSorted[Math.floor(openingSorted.length / 2)] >= 3.2 &&
            openingSorted.filter((v) => v <= 1.5).length / openingSorted.length <=
              0.15,
        }
      : null;

  return {
    games,
    run: longestRun(own),
    report,
    paired,
    peers,
    own,
    accuracy: report.measured,
    perGameMeanAcc,
    top1,
    top2,
    top3All,
    avgAcpl,
    trimmedAvgAcpl,
    openingSlow,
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
    speed: resolvedSpeed,
    zScore,
    hardVsEasy,
    pressureGap,
    shift,
  };
}
