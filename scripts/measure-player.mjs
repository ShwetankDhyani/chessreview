// Calibration harness: run a chess.com player's games through the exact
// Cheat Detect pipeline (depth 10, MultiPV 3, same filters) with a native
// Stockfish (STOCKFISH_PATH env or default) and print per-game numbers.
// Used to anchor src/fair/benchmarks.ts to measured baselines, e.g.:
//   STOCKFISH_PATH=./stockfish node scripts/measure-player.mjs <user> rapid
// Verify any recalibration against several honest control players.
import { Chess } from "chess.js";
import { spawn } from "child_process";
import book from "../src/assets/opening-eco.json" with { type: "json" };

const SF = process.env.STOCKFISH_PATH || "/tmp/sf16/stockfish/stockfish-ubuntu-x86-64-avx2";
const UA = "ChessReview/1.0 (https://www.chessreview.org; profile+game import)";
const name = process.argv[2].toLowerCase();
const speed = process.argv[3] || "rapid";

const base = "https://api.chess.com/pub/player/" + name + "/games/";
const archives = (await (await fetch(base + "archives", { headers: { "User-Agent": UA } })).json()).archives;
const out = [];
for (const archive of archives.slice(-3).reverse()) {
  const month = archive.split("/").slice(-2).join("/");
  const data = await (await fetch(base + month, { headers: { "User-Agent": UA } })).json();
  for (const g of data.games.reverse()) {
    if (g.rated && g.rules === "chess" && g.time_class === speed && g.pgn) out.push(g);
    if (out.length === 20) break;
  }
  if (out.length === 20) break;
}

function matchOpeningEco(sans) {
  let best = 0;
  for (const e of book) {
    const line = e.moves;
    let ply = 0;
    while (ply < line.length && ply < sans.length && line[ply] === sans[ply]) ply++;
    if (ply === line.length && ply > best) best = ply;
  }
  return best;
}

const tasks = [];
for (const g of out) {
  const chess = new Chess();
  chess.loadPgn(g.pgn);
  const h = chess.getHeaders();
  const white = h.White?.toLowerCase() === name;
  if (!white && h.Black?.toLowerCase() !== name) continue;
  const opponent = (white ? h.Black : h.White) || "Unknown";
  const similar = Number(h.WhiteElo) > 0 && Number(h.BlackElo) > 0 && Math.abs(Number(h.WhiteElo) - Number(h.BlackElo)) <= 150;
  const history = chess.history({ verbose: true }).slice(0, 100);
  const opening = Math.max(16, matchOpeningEco(history.map(m => m.san)));
  const visited = new Set();
  const own = [];
  for (const [i, m] of history.entries()) {
    const isPeer = (m.color === "w") !== white;
    if (i < opening || (isPeer && !similar) || new Chess(m.before).moves().length < 4) continue;
    const pos = m.before.split(" ").slice(0, 4).join(" ");
    if (visited.has(pos)) continue;
    visited.add(pos);
    if (!isPeer) own.push({ fen: m.before, after: m.after, uci: m.from + m.to + (m.promotion || "") });
  }
  tasks.push({ opponent, own, rating: Number(white ? h.WhiteElo : h.BlackElo) || null });
}

const sf = spawn(SF);
let buf = "", currentFen = "", ready = false;
const pending = new Map(), linesByKey = new Map();
sf.stdin.write("uci\nsetoption name MultiPV value 3\nisready\n");
sf.stdout.on("data", d => {
  buf += d.toString();
  let idx;
  while ((idx = buf.indexOf("\n")) >= 0) {
    const line = buf.slice(0, idx); buf = buf.slice(idx + 1);
    if (line === "readyok") ready = true;
    const m = line.match(/^info depth 10 .*?multipv (\d+) score (cp|mate) (-?\d+).*? pv (\S+)/);
    if (m) {
      if (!linesByKey.get(currentFen)) linesByKey.set(currentFen, []);
      linesByKey.get(currentFen)[Number(m[1]) - 1] = { kind: m[2], val: Number(m[3]), uci: m[4] };
    }
    if (line.startsWith("bestmove")) {
      const lines = (linesByKey.get(currentFen) || []).filter(Boolean);
      const r = pending.get(currentFen);
      pending.delete(currentFen); linesByKey.delete(currentFen);
      if (r) r(lines);
    }
  }
});
function evaluate(fen) {
  return new Promise(resolve => {
    pending.set(fen, resolve);
    currentFen = fen;
    linesByKey.set(fen, []);
    sf.stdin.write("position fen " + fen + "\ngo depth 10\n");
  });
}
while (!ready) await new Promise(r => setTimeout(r, 50));

// EP-loss accuracy, mirroring src/fair/benchmarks.ts (lichess/CAPS2 curve)
const A = 103.1668100711649, B = -0.04354415386753951, C = -3.166924740191411;
function winPercentFromCp(cp) {
  // repo's expectedPoints curve: 50 + 50 * (2/(1+exp(-0.00368208*cp)) - 1)
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1);
}
function moveAccuracy(epLoss) {
  const winDiff = Math.max(0, epLoss * 100);
  if (winDiff <= 0) return 100;
  return Math.min(100, Math.max(0, A * Math.exp(B * winDiff) + C + 1));
}
function harmonic(values) {
  if (!values.length) return 0;
  let sum = 0;
  for (const v of values) sum += 1 / Math.max(v, 0.01);
  return values.length / sum;
}
function stdev(values) {
  if (values.length < 2) return 0;
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  return Math.sqrt(values.reduce((s, v) => s + (v - mean) ** 2, 0) / (values.length - 1));
}
function gameAccuracy(epLosses) {
  if (!epLosses.length) return 0;
  const scores = epLosses.map(moveAccuracy);
  // Mirror src/analysis/caps2Accuracy.ts exactly: average of volatility-weighted
  // mean and harmonic mean.
  const winPath = [50];
  for (const loss of epLosses) {
    winPath.push(Math.min(100, Math.max(0, winPath[winPath.length - 1] - loss * 100)));
  }
  const windowSize = Math.min(8, Math.max(2, Math.floor(epLosses.length / 10)));
  let num = 0, den = 0;
  for (let i = 0; i < epLosses.length; i++) {
    const start = Math.max(0, Math.min(i, winPath.length - windowSize));
    const sd = stdev(winPath.slice(start, start + windowSize));
    const w = Math.min(12, Math.max(0.5, sd > 0 ? sd : 0.5));
    num += scores[i] * w;
    den += w;
  }
  const volWeighted = den > 0 ? num / den : 0;
  const raw = (volWeighted + harmonic(scores)) / 2;
  return Math.round(Math.min(99.9, Math.max(0, raw)) * 10) / 10;
}

const summary = [];
for (const t of tasks) {
  const epLosses = [];
  let matches = 0, top3 = 0, mistakes = 0, kept = 0;
  for (const p of t.own) {
    const lines = await evaluate(p.fen);
    if (!lines || lines.length < 3 || !lines[0] || !lines[1] || !lines[2]) continue;
    const score = lines[0].kind === "cp" ? lines[0].val : Math.sign(lines[0].val) * 10000;
    if (Math.abs(score) >= 400) continue;
    const rank = lines.findIndex(l => l && l.uci === p.uci) + 1;
    let playedScore;
    if (rank) playedScore = lines[rank - 1].kind === "cp" ? lines[rank - 1].val : Math.sign(lines[rank - 1].val) * 10000;
    else {
      const reply = await evaluate(p.after);
      if (!reply || !reply[0]) continue;
      playedScore = -(reply[0].kind === "cp" ? reply[0].val : Math.sign(reply[0].val) * 10000);
    }
    const loss = Math.max(0, Math.min(1000, score - playedScore));
    kept++;
    if (rank === 1) matches++;
    if (rank > 0 && rank <= 3) top3++;
    if (loss >= 100) mistakes++;
    epLosses.push((winPercentFromCp(score) - winPercentFromCp(score - loss)) / 100);
  }
  if (!kept) continue;
  const acc = gameAccuracy(epLosses);
  summary.push({ opponent: t.opponent, rating: t.rating, kept, matches, top3: Math.round(100 * top3 / kept), mistakes: Math.round(100 * mistakes / kept), acc });
  console.log(
    "vs " + t.opponent.padEnd(20) +
    " rating:" + String(t.rating).padStart(4) +
    " moves:" + String(kept).padStart(2) +
    " top1:" + String(Math.round(100 * matches / kept)).padStart(3) + "%" +
    " top3:" + String(Math.round(100 * top3 / kept)).padStart(3) + "%" +
    " mistakes:" + String(Math.round(100 * mistakes / kept)).padStart(3) + "%" +
    " accuracy:" + acc
  );
}
const n = summary.filter(s => s.kept >= 10 && s.rating).length;
const decisions = summary.filter(s => s.kept >= 10 && s.rating).reduce((a, s) => a + s.kept, 0);
const ratings = summary.filter(s => s.kept >= 10 && s.rating).map(s => s.rating).sort((a, b) => a - b);
const medianRating = ratings.length ? ratings[Math.floor(ratings.length / 2)] : null;
const accs = summary.filter(s => s.kept >= 10).map(s => s.acc);
const meanAcc = accs.length ? (accs.reduce((a, b) => a + b, 0) / accs.length).toFixed(1) : "—";
console.log("---");
console.log("player:", name, "| games:", summary.length, "| qualifying:", n, "| decisions:", decisions);
console.log("median rating:", medianRating, "| mean measured accuracy:", meanAcc, "| repo bar for that rating (rapid):", medianRating ? (medianRating >= 1600 && medianRating <= 2000 ? (80 + 5 * (medianRating - 1600) / 400 + 3).toFixed(1) : "?") : "—");
sf.kill();
process.exit(0);
