import type { EvalResult } from "../types";
import { detectTerminalPosition } from "../analysis/mateDetection";

// Native server: dev → localhost:8765 | production → VITE_EVAL_SERVER_URL (tunnel/VPS)
export const EVAL_SERVER_URL = (
  import.meta.env.VITE_EVAL_SERVER_URL as string | undefined
)?.replace(/\/$/, "") ?? (import.meta.env.DEV ? "http://127.0.0.1:8765" : "");

const LOCAL_SERVER = EVAL_SERVER_URL;
const HEALTH_TIMEOUT_MS = 8000;
const EVAL_TIMEOUT_MS = 45000;
const BATCH_TIMEOUT_MS = 45_000;
/** Keep enough work for parallel workers while returning regular checkpoints. */
const BATCH_CHUNK_SIZE = 16;
const PROBE_UP_TTL_MS = 45_000;
const PROBE_DOWN_RETRY_MS = 6_000;

type ProbeState = "unknown" | "up" | "down";
let probeState: ProbeState = "unknown";
let lastProbeMs = 0;
/** When native server is up, skip Lichess/WASM for speed and full-game depth */
let nativeEngineExclusive = false;

export function isNativeEngineActive(): boolean {
  return nativeEngineExclusive;
}

export function getEvalBackend(): "native" | "cloud" | "browser" | "unavailable" {
  if (probeState === "up") return "native";
  if (EVAL_SERVER_URL && probeState === "down") return "unavailable";
  return "cloud";
}

async function probeLocalServer(signal?: AbortSignal): Promise<boolean> {
  if (!LOCAL_SERVER) return false;
  try {
    const res = await fetch(`${LOCAL_SERVER}/health`, {
      signal: requestDeadline(HEALTH_TIMEOUT_MS, signal),
      cache: "no-store",
    });
    if (!res.ok) return false;
    const data = await res.json();
    return data?.ok === true;
  } catch {
    return false;
  }
}

async function ensureLocalServer(force = false, signal?: AbortSignal): Promise<boolean> {
  if (!LOCAL_SERVER) return false;
  const now = Date.now();
  if (!force) {
    if (probeState === "up" && now - lastProbeMs < PROBE_UP_TTL_MS) return true;
    if (probeState === "down" && now - lastProbeMs < PROBE_DOWN_RETRY_MS) {
      return false;
    }
  }
  lastProbeMs = now;
  const ok = await probeLocalServer(signal);
  if (signal?.aborted) return false;
  probeState = ok ? "up" : "down";
  nativeEngineExclusive = ok;
  if (ok) {
    console.log(`[eval] Native Stockfish (${LOCAL_SERVER}): ✅ connected`);
  }
  return ok;
}

function rawToEvalResult(data: {
  cp?: number;
  mate?: number;
  depth?: number;
  bestMove?: string;
  pv?: string[];
  wdl?: { w: number; d: number; l: number };
}): EvalResult | null {
  if (!data?.depth || data.depth <= 0) return null;
  return {
    cp: data.cp,
    mate: data.mate,
    wdl: data.wdl,
    depth: data.depth,
    source: "local",
    bestMove: data.bestMove,
    pv: data.pv,
  };
}

function requestDeadline(ms: number, signal?: AbortSignal) {
  const timeout = AbortSignal.timeout(ms);
  return signal ? AbortSignal.any([signal, timeout]) : timeout;
}

export async function evaluateFensBatch(
  fens: string[],
  depth = 16,
  onProgress?: (done: number, total: number) => void,
  signal?: AbortSignal
): Promise<Map<string, EvalResult>> {
  const out = new Map<string, EvalResult>();
  if (!LOCAL_SERVER || fens.length === 0) return out;

  const up = await ensureLocalServer(false, signal);
  if (!up) return out;

  const unique = [...new Set(fens)];
  let done = 0;

  for (let i = 0; i < unique.length; i += BATCH_CHUNK_SIZE) {
    if (signal?.aborted) break;
    const chunk = unique.slice(i, i + BATCH_CHUNK_SIZE);
    try {
      const res = await fetch(`${LOCAL_SERVER}/eval/batch`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fens: chunk, depth }),
        signal: requestDeadline(BATCH_TIMEOUT_MS, signal),
        cache: "no-store",
      });
      if (!res.ok) {
        probeState = "unknown";
        break;
      }
      const data = await res.json();
      const results: Array<{
        fen?: string;
        cp?: number;
        mate?: number;
        depth?: number;
        bestMove?: string;
        pv?: string[];
        wdl?: { w: number; d: number; l: number };
        error?: string;
      }> = data?.results ?? [];
      for (let j = 0; j < chunk.length; j++) {
        const fen = chunk[j];
        const row = results[j];
        if (!row || row.error) continue;
        const ev = rawToEvalResult(row);
        if (ev) out.set(fen, ev);
      }
      done = out.size;
      onProgress?.(done, unique.length);
    } catch {
      probeState = "unknown";
      break;
    }
  }

  if (!signal?.aborted) nativeEngineExclusive = out.size > 0 && probeState === "up";
  return out;
}

export async function evalWithLocalServer(
  fen: string,
  depth = 16
): Promise<EvalResult | null> {
  if (!LOCAL_SERVER) return null;

  const up = await ensureLocalServer();
  if (!up) return null;

  try {
    const url = `${LOCAL_SERVER}/eval?fen=${encodeURIComponent(fen)}&depth=${depth}`;
    const res = await fetch(url, {
      signal: AbortSignal.timeout(EVAL_TIMEOUT_MS),
      cache: "no-store",
    });
    if (!res.ok) {
      probeState = "unknown";
      return null;
    }
    const data = await res.json();
    return rawToEvalResult(data);
  } catch {
    probeState = "unknown";
    return null;
  }
}

let workerInstance: Worker | null = null;
const pendingCallbacks = new Map<string, (result: EvalResult) => void>();
const pendingFens = new Map<string, string>();

/**
 * Settle every outstanding request when the worker dies.
 *
 * A crashed worker never replies, so each caller would otherwise wait out its
 * own timeout in turn. Resolving with a neutral eval keeps the review moving
 * and drops the instance so the next call rebuilds it.
 */
function failAllPendingEvals(reason: string): void {
  const callbacks = [...pendingCallbacks.values()];
  pendingCallbacks.clear();
  pendingFens.clear();
  try {
    workerInstance?.terminate();
  } catch {
    /* already gone */
  }
  workerInstance = null;

  if (callbacks.length > 0) {
    console.warn(`[stockfish] eval worker unavailable (${reason})`);
  }
  for (const cb of callbacks) {
    cb({ cp: 0, depth: 0, source: "local" });
  }
}

function getWorker(): Worker | null {
  if (workerInstance) return workerInstance;
  try {
    const created = new Worker(
      new URL("./stockfish.worker.ts", import.meta.url),
      { type: "module" }
    );
    created.onmessage = (e) => {
      const { id, cp, mate, depth, bestMove, pv } = e.data;
      const cb = pendingCallbacks.get(id);
      const fen = pendingFens.get(id);
      if (cb && fen) {
        const norm = normalizeEvalToWhite(fen, cp, mate);
        cb({
          cp: norm.cp,
          mate: norm.mate,
          depth,
          source: "local",
          bestMove,
          pv,
        });
        pendingCallbacks.delete(id);
        pendingFens.delete(id);
      }
    };
    created.onerror = () => failAllPendingEvals("runtime error");
    created.onmessageerror = () => failAllPendingEvals("message decode error");
    workerInstance = created;
    return workerInstance;
  } catch {
    // Workers unsupported or blocked by policy.
    return null;
  }
}

let idCounter = 0;

function normalizeEvalToWhite(
  fen: string,
  cp?: number,
  mate?: number
): { cp?: number; mate?: number } {
  if (fen.split(" ")[1] !== "b") return { cp, mate };
  return {
    cp: cp !== undefined ? -cp : undefined,
    mate: mate !== undefined ? -mate : undefined,
  };
}

export async function evalWithStockfish(
  fen: string,
  depth = 14,
  timeoutMs = 20000
): Promise<EvalResult> {
  const worker = getWorker();
  const id = `sf_${++idCounter}`;
  const neutral: EvalResult = { cp: 0, depth: 0, source: "local" };

  if (!worker) return neutral;

  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      pendingCallbacks.delete(id);
      pendingFens.delete(id);
      resolve(neutral);
    }, timeoutMs);

    pendingFens.set(id, fen);
    pendingCallbacks.set(id, (result) => {
      clearTimeout(timer);
      resolve(result);
    });
    try {
      worker.postMessage({ id, fen, depth });
    } catch {
      clearTimeout(timer);
      failAllPendingEvals("postMessage failed");
      resolve(neutral);
    }
  });
}

const cloudCache = new Map<string, EvalResult>();
let lastCloudCall = 0;
const CLOUD_RATE_LIMIT_MS = import.meta.env.PROD ? 80 : 50;

async function fetchLichessCloudOnce(fen: string): Promise<EvalResult | null> {
  try {
    const url = `https://lichess.org/api/cloud-eval?fen=${encodeURIComponent(fen)}&multiPv=1`;
    const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
    if (!res.ok) return null;

    const data = await res.json();
    if (!data?.pvs?.length) return null;

    const pv = data.pvs[0];
    const result: EvalResult = {
      depth: data.depth ?? 20,
      source: "cloud",
      knodes: data.knodes,
    };

    if (pv.mate !== undefined) result.mate = pv.mate;
    else if (pv.cp !== undefined) result.cp = pv.cp;
    else return null;

    const moveList: string[] =
      typeof pv.moves === "string"
        ? pv.moves.trim().split(/\s+/).filter(Boolean)
        : Array.isArray(pv.moves)
          ? pv.moves
          : [];
    if (moveList.length > 0) {
      result.bestMove = moveList[0];
      result.pv = moveList.slice(0, 8);
    }

    cloudCache.set(fen, result);
    return result;
  } catch {
    return null;
  }
}

export async function evalWithLichessCloud(fen: string): Promise<EvalResult | null> {
  const cached = cloudCache.get(fen);
  if (cached) return cached;

  const now = Date.now();
  const wait = CLOUD_RATE_LIMIT_MS - (now - lastCloudCall);
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  lastCloudCall = Date.now();

  try {
    return await fetchLichessCloudOnce(fen);
  } catch {
    return null;
  }
}

export interface ConsensusEvalPolicy {
  requestedDepth: number;
  fastDepth: number;
  deepDepth: number;
  minVerifiedDepth: number;
  maxDeepPositions: number;
  disagreementCpForLowConfidence: number;
}

export interface ConsensusEvalMeta {
  evaluated: number;
  deepened: number;
  verified: number;
}

export interface ConsensusEvalOutput {
  evals: Map<string, EvalResult>;
  meta: ConsensusEvalMeta;
}

function cpFromEvalForDisagreement(e: EvalResult | undefined): number | null {
  if (!e) return null;
  if (e.mate !== undefined) return e.mate > 0 ? 10000 : -10000;
  if (e.cp === undefined) return null;
  return e.cp;
}

function mergeConsensusEval(
  fastEval: EvalResult | undefined,
  deepEval: EvalResult | undefined,
  policy: ConsensusEvalPolicy
): EvalResult {
  const base = deepEval ?? fastEval ?? { cp: 0, depth: 0, source: "local" as const };
  const fastCp = cpFromEvalForDisagreement(fastEval);
  const deepCp = cpFromEvalForDisagreement(deepEval);
  const disagreementCp =
    fastCp !== null && deepCp !== null ? Math.abs(fastCp - deepCp) : undefined;
  const depth = base.depth ?? 0;
  let verified = depth >= policy.minVerifiedDepth;
  let confidence = verified ? 0.9 : 0.45;
  let unverifiedReason: EvalResult["unverifiedReason"] | undefined;

  if (!verified) {
    unverifiedReason = "shallow_depth";
  }
  if (
    disagreementCp !== undefined &&
    disagreementCp > policy.disagreementCpForLowConfidence
  ) {
    verified = false;
    confidence = 0.35;
    unverifiedReason = "high_disagreement";
  }
  if (!fastEval && !deepEval) {
    verified = false;
    confidence = 0.2;
    unverifiedReason = "missing_eval";
  }

  return {
    ...base,
    targetDepth: policy.requestedDepth,
    verified,
    confidence,
    unverifiedReason,
    disagreementCp,
  };
}

/**
 * Full-depth evaluation for every FEN (no shallow pass / deepen subset).
 * Kept under the old name for callers; policy.fastDepth / maxDeepPositions are ignored.
 */
export async function evaluateFensConsensus(
  fens: string[],
  policy: ConsensusEvalPolicy,
  onProgress?: (done: number, total: number) => void
): Promise<ConsensusEvalOutput> {
  const unique = [...new Set(fens)];
  const total = unique.length;
  const depth = policy.requestedDepth;
  const map = await evaluateFensBatch(unique, depth, onProgress);
  if (map.size < unique.length) {
    for (const fen of unique) {
      if (map.has(fen)) continue;
      const fallback = await evaluateFen(fen, depth).catch(() => null);
      if (fallback) map.set(fen, fallback);
    }
  }

  const merged = new Map<string, EvalResult>();
  let verified = 0;
  for (const fen of unique) {
    const ev = map.get(fen);
    const finalEval = mergeConsensusEval(ev, ev, {
      ...policy,
      fastDepth: depth,
      deepDepth: depth,
      maxDeepPositions: 0,
      disagreementCpForLowConfidence: Number.POSITIVE_INFINITY,
    });
    if (finalEval.verified) verified++;
    merged.set(fen, finalEval);
  }

  return {
    evals: merged,
    meta: {
      evaluated: total,
      deepened: total,
      verified,
    },
  };
}

export let cloudOnlyMode = false;

export function setCloudOnlyMode(val: boolean) {
  cloudOnlyMode = val;
}

/** Re-check native server (e.g. after tunnel reconnect) */
export async function refreshNativeEngineProbe(): Promise<boolean> {
  probeState = "unknown";
  lastProbeMs = 0;
  nativeEngineExclusive = false;
  return ensureLocalServer(true);
}

export async function evaluateFen(
  fen: string,
  localDepth = 16
): Promise<EvalResult> {
  const terminal = detectTerminalPosition(fen);
  if (terminal.isTerminal) {
    return {
      cp: terminal.cp,
      mate: terminal.mate,
      depth: 99,
      source: "local",
      verified: true,
      confidence: 1.0,
    };
  }

  const local = await evalWithLocalServer(fen, localDepth);
  if (local) return local;

  if (nativeEngineExclusive) {
    console.warn("[eval] Native server missed a position; falling back to cloud/browser");
    nativeEngineExclusive = false;
  }

  if (cloudOnlyMode && !import.meta.env.PROD) {
    return { cp: 0, depth: 0, source: "local" };
  }

  const cloud = await evalWithLichessCloud(fen);
  if (cloud) return cloud;

  const wasmDepth = import.meta.env.PROD ? Math.min(10, localDepth) : localDepth;
  const wasmTimeout = import.meta.env.PROD ? 8000 : 20000;
  return evalWithStockfish(fen, wasmDepth, wasmTimeout);
}

export function evalToCp(evalResult: EvalResult): number {
  if (evalResult.mate !== undefined) {
    return evalResult.mate > 0 ? 10000 : -10000;
  }
  return evalResult.cp ?? 0;
}

export function normalizeEval(cp: number): number {
  return (2 / (1 + Math.exp(-0.004 * cp)) - 1) * 100;
}
