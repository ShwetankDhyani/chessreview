import { pressureCutoff } from "./clockReview";
import type { Row } from "./scan";
import type { evidence } from "./evidence";

function closeChoice(row: Row) {
  const [best, next] = row.choices;
  if (!next || Math.abs(best.score) >= 300) return false;
  const gap = best.score - next.score;
  // Require genuinely close decisions (<= 50cp, stricter for recaptures) so
  // obvious hanging pieces don't masquerade as engine-like precision.
  if (row.isCapture && gap >= 25) return false;
  return gap < 50;
}

// Eight or nine checked moves can be interesting to replay but cannot
// qualify for any score. Use the entire game sample, never a best window.
export function shortExamples(data: ReturnType<typeof evidence>) {
  return data.games.flatMap((g) => {
    const { moves, matches } = g.own;
    if (moves < 8 || moves >= 10 || matches * 3 < moves * 2) return [];
    const rows = data.own.filter((r) => r.game === g.game);
    const loss = rows.reduce((sum, r) => sum + r.loss, 0) / moves;
    if (loss > 15 || rows.filter(closeChoice).length * 2 < moves) return [];
    return [
      {
        first: g.first,
        text: `vs ${g.opponent} · ${matches}/${moves} top moves · ${(loss / 100).toFixed(2)} pawns lost per move`,
      },
    ];
  });
}

// Screen for replay candidates, not a population percentile. Keep one window
// per game so overlapping runs don't become multiple independent findings.
export function precision(rows: Row[]) {
  const close = rows.filter(closeChoice);
  let best: {
    first: Row;
    last: Row;
    matches: number;
    loss: number;
    moves: Row[];
  } | null = null;
  let eligible = false;
  for (let i = 0; i + 8 <= close.length; i++) {
    const moves = close.slice(i, i + 8);
    const first = moves[0],
      last = moves[7];
    const span =
      Number(last.fen.split(" ")[5]) - Number(first.fen.split(" ")[5]);
    if (
      !Number.isFinite(span) ||
      span < 7 ||
      span > 9 ||
      first.game !== last.game
    )
      continue;
    eligible = true;
    const matches = moves.filter((m) => m.match).length;
    const loss = moves.reduce((sum, m) => sum + m.loss, 0) / 8;
    if (
      matches >= 5 &&
      loss <= 15 &&
      (!best ||
        loss < best.loss ||
        (loss === best.loss && matches > best.matches))
    )
      best = { first, last, matches, loss, moves };
  }
  return { eligible, best };
}

function median(values: number[]) {
  const sorted = values.slice().sort((a, b) => a - b);
  return (
    (sorted[Math.floor((sorted.length - 1) / 2)] +
      sorted[Math.floor(sorted.length / 2)]) /
    2
  );
}

// Compare the middle half relative to each side's typical thinking time.
// A fast player is not necessarily a steady one. Avoid time scrambles and
// very short intervals where clock rounding dominates.
function rhythm(rows: Row[]) {
  const times = rows
    .flatMap((r) =>
      r.remaining != null &&
      r.remaining > pressureCutoff(r) &&
      r.seconds != null
        ? [Math.round(r.seconds * 10)]
        : [],
    )
    .sort((a, b) => a - b);
  if (times.length < 10) return null;
  const middle = median(times);
  if (middle < 20) return null;
  return (
    (times[Math.floor(times.length * 0.75)] -
      times[Math.floor(times.length * 0.25)]) /
    middle
  );
}

export function patterns(
  own: Row[],
  peers: Row[],
  games: ReturnType<typeof evidence>["games"],
) {
  const samples = games
    .filter((g) => g.rating && g.own.moves >= 10)
    .map((g) => {
      const player = own.filter((r) => r.game === g.game),
        opponent = peers.filter((r) => r.game === g.game);
      return {
        ...g,
        player: precision(player),
        other: precision(opponent),
        pace: rhythm(player),
        otherPace: rhythm(opponent),
      };
    });
  const clocks = samples.flatMap((g) =>
    g.pace != null && g.otherPace != null
      ? [
          {
            player: g.pace,
            peer: g.otherPace,
            opponent: g.opponent.toLowerCase(),
          },
        ]
      : [],
  );
  const steadier = clocks.filter((g) => g.player < g.peer).length;
  const pace = clocks.length ? median(clocks.map((g) => g.player)) : 0,
    otherPace = clocks.length ? median(clocks.map((g) => g.peer)) : 0;
  const clock =
    clocks.length >= 3
      ? {
          total: clocks.length,
          steadier,
          repeated:
            clocks.length >= 8 &&
            new Set(clocks.map((g) => g.opponent)).size >= 5 &&
            steadier * 4 >= clocks.length * 3 &&
            otherPace > 0 &&
            pace <= (otherPace * 2) / 3,
          text: `The player’s pace varied less than their opponent’s in ${steadier} of ${clocks.length} games with enough clock data`,
        }
      : null;
  const runs = samples
    .flatMap((g) =>
      g.player.best ? [{ ...g.player.best, standout: g.standout }] : [],
    )
    .sort((a, b) => a.loss - b.loss);
  const shared = samples.filter((g) => g.player.eligible && g.other.eligible);
  const count = samples.filter((g) => g.player.eligible).length;
  const repeated = new Set(
    runs.filter((g) => g.standout).map((g) => g.first.opponent.toLowerCase()),
  ).size;
  const context = shared.length
    ? `Across ${shared.length} games where both sides could be checked, the player had precise stretches in ${shared.filter((g) => g.player.best).length} and opponents in ${shared.filter((g) => g.other.best).length}.`
    : "";
  return { clock, runs, count, repeated, context };
}
