/**
 * Browser Stockfish adapter with MultiPV and WDL when available.
 */

import { parseInfoLine } from "./uciParser";
import { wdlToWhitePerspective } from "./wdl";

export interface AnalyzeRequest {
  id: string;
  fen: string;
  depth: number;
  multiPv: number;
}

export interface PvLineOut {
  multipv: number;
  cp?: number;
  mate?: number;
  wdl?: { w: number; d: number; l: number };
  depth: number;
  pv: string[];
  bestMove?: string;
}

export interface AnalyzeResponse {
  id: string;
  depth: number;
  lines: PvLineOut[];
}

const queue = new Map<
  string,
  {
    resolve: (r: AnalyzeResponse) => void;
    depth: number;
    multiPv: number;
    fen: string;
  }
>();

let currentId: string | null = null;
let currentFen = "";
let currentMultiPv = 3;
let engineReady = false;
let engine: Worker | undefined;
let unavailable = false;
let sendToEngine: (cmd: string) => void = () => {};
let watchdogTimer: ReturnType<typeof setTimeout> | null = null;

function clearWatchdog() {
  if (watchdogTimer) {
    clearTimeout(watchdogTimer);
    watchdogTimer = null;
  }
}

function finishCurrent(lines: PvLineOut[], depth: number) {
  clearWatchdog();
  if (!currentId) return;
  const req = queue.get(currentId);
  const id = currentId;
  currentId = null;
  queue.delete(id);
  resetLineState(currentMultiPv);
  if (req) {
    req.resolve({ id, depth, lines });
  }
  flush();
}

const lineState = new Map<
  number,
  {
    cp?: number;
    mate?: number;
    wdl?: { w: number; d: number; l: number };
    depth: number;
    pv: string[];
  }
>();

function blackToMove(fen: string): boolean {
  return fen.split(" ")[1] === "b";
}

function resetLineState(multiPv: number) {
  lineState.clear();
  for (let i = 1; i <= multiPv; i++) {
    lineState.set(i, { depth: 0, pv: [] });
  }
}

function handleOutput(line: string) {
  if (line === "readyok") {
    if (!engineReady) clearWatchdog();
    engineReady = true;
    flush();
    return;
  }
  if (!currentId) return;

  if (line.startsWith("info")) {
    const parsed = parseInfoLine(line);
    if (!parsed || !line.includes(" multipv ")) return;

    const prev = lineState.get(parsed.multipv) ?? { depth: 0, pv: [] };
    if (parsed.depth >= prev.depth) {
      const next = { ...prev, depth: parsed.depth, pv: parsed.pv };
      if (parsed.scoreType === "cp" && parsed.scoreValue !== null) {
        next.cp = parsed.scoreValue;
        next.mate = undefined;
      } else if (parsed.scoreType === "mate" && parsed.scoreValue !== null) {
        next.mate = parsed.scoreValue;
        next.cp = undefined;
      }
      if (parsed.wdl) {
        next.wdl = wdlToWhitePerspective(
          parsed.wdl.w,
          parsed.wdl.d,
          parsed.wdl.l,
          blackToMove(currentFen)
        );
      }
      lineState.set(parsed.multipv, next);
    }

    if (line.includes("depth 0") && (line.includes("score mate 0") || line.includes("score cp 0"))) {
      const id = currentId;
      setTimeout(() => {
        if (currentId === id) {
          finishCurrent([], 0);
        }
      }, 100);
    }
    return;
  }

  if (line.startsWith("bestmove")) {
    const req = queue.get(currentId);
    if (!req) {
      finishCurrent([], 0);
      return;
    }

    const lines: PvLineOut[] = [];
    for (let mpv = 1; mpv <= req.multiPv; mpv++) {
      const st = lineState.get(mpv);
      if (!st) continue;
      lines.push({
        multipv: mpv,
        cp: st.cp,
        mate: st.mate,
        wdl: st.wdl,
        depth: st.depth,
        pv: st.pv,
        bestMove: st.pv[0],
      });
    }

    const bm = line.match(/^bestmove (\S+)/);
    if (lines[0] && bm?.[1] && bm[1] !== "(none)") lines[0].bestMove = bm[1];

    finishCurrent(lines, Math.max(...lines.map((l) => l.depth), 0));
  }
}

function flush() {
  if (currentId || !engineReady || queue.size === 0) return;
  const [id, req] = queue.entries().next().value as [
    string,
    { resolve: (r: AnalyzeResponse) => void; depth: number; multiPv: number; fen: string },
  ];
  currentId = id;
  currentFen = req.fen;
  currentMultiPv = req.multiPv;
  resetLineState(req.multiPv);

  clearWatchdog();
  watchdogTimer = setTimeout(() => {
    console.warn(`[stockfishReview.worker] Watchdog timeout for ${currentId}; finalizing.`);
    const lines: PvLineOut[] = [];
    for (let mpv = 1; mpv <= currentMultiPv; mpv++) {
      const st = lineState.get(mpv);
      if (st && st.depth > 0) {
        lines.push({
          multipv: mpv,
          cp: st.cp,
          mate: st.mate,
          wdl: st.wdl,
          depth: st.depth,
          pv: st.pv,
          bestMove: st.pv[0],
        });
      }
    }
    // Never attribute a late bestmove to the next queued position.
    disconnect();
    finishCurrent(lines, Math.max(...lines.map((l) => l.depth), 0));
    if (queue.size) loadStockfish();
  }, 15_000);

  sendToEngine(`setoption name MultiPV value ${req.multiPv}`);
  sendToEngine(`setoption name UCI_ShowWDL value true`);
  sendToEngine(`position fen ${req.fen}`);
  sendToEngine(`go depth ${req.depth}`);
}

function disconnect() {
  clearWatchdog();
  engineReady = false;
  engine?.terminate();
  engine = undefined;
}

function engineFailed() {
  disconnect();
  unavailable = true;
  currentId = null;
  for (const [id, req] of queue) req.resolve({ id, depth: 0, lines: [] });
  queue.clear();
}

// This adapter is an ES module. Stockfish needs a classic worker with its
// own message port so UCI strings never enter the review request queue.
function loadStockfish() {
  if (engine) return;
  if (unavailable) return engineFailed();
  try {
    const child = new Worker(
      typeof WebAssembly === "object" ? "/fair-engine/stockfish.wasm.js" : "/stockfish.js",
    );
    engine = child;
    child.onmessage = ({ data }) => {
      if (engine === child && typeof data === "string") handleOutput(data.trim());
    };
    child.onerror = (event) => {
      event.preventDefault();
      if (engine === child) engineFailed();
    };
    watchdogTimer = setTimeout(engineFailed, 15_000);
    sendToEngine = (cmd) => child.postMessage(cmd);
    sendToEngine("uci");
    sendToEngine("isready");
  } catch {
    engineFailed();
  }
}

const mainPostMessage = self.postMessage.bind(self);

function enqueue(req: AnalyzeRequest) {
  const promise = new Promise<AnalyzeResponse>((resolve) => {
    queue.set(req.id, {
      resolve,
      depth: req.depth,
      multiPv: req.multiPv,
      fen: req.fen,
    });
  });
  promise.then((result) => mainPostMessage(result));
  if (engineReady) flush();
}

self.onmessage = (e: MessageEvent<AnalyzeRequest>) => {
  enqueue(e.data);
  loadStockfish();
};

export {};
