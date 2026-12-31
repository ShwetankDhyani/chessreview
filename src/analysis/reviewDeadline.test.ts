import { afterEach, expect, it, vi } from "vitest";
import { analyzeGameReview } from "./gameReview";

const game = "1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7# 1-0";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function simulateEngine() {
  let requests = 0;
  const stalled = vi.fn();
  const deadline = new AbortController();
  const timeout = AbortSignal.timeout.bind(AbortSignal);
  vi.spyOn(AbortSignal, "timeout").mockImplementation((ms) =>
    ms === 12_000 ? deadline.signal : timeout(ms)
  );
  vi.stubGlobal("fetch", vi.fn(async (url: string, options: RequestInit) => {
    if (url.endsWith("/health")) return Response.json({ ok: true });
    if (!url.endsWith("/eval/batch")) throw Error("Unexpected single-position retry");
    requests++;
    if (requests === 1) {
      const { fens } = JSON.parse(String(options.body)) as { fens: string[] };
      return Response.json({
        results: fens.map((fen, i) => ({
          fen, cp: 20, depth: 18, bestMove: i === 0 ? "d2d4" : undefined,
        })),
      });
    }
    return new Promise<Response>((_, reject) => {
      const signal = options.signal!;
      signal.addEventListener("abort", () => reject(signal.reason), { once: true });
      stalled();
    });
  }));
  return { deadline, stalled };
}

it("finishes every played move if optional best lines time out", async () => {
  const { deadline, stalled } = simulateEngine();
  const progress: number[] = [];
  const run = analyzeGameReview(game, { onProgress: (n) => progress.push(n) });
  await vi.waitFor(() => expect(stalled).toHaveBeenCalledOnce());
  expect(progress.at(-1)).toBe(90);
  deadline.abort();
  const review = await run;
  expect(review.moves).toHaveLength(7);
  expect(progress.at(-1)).toBe(100);
  expect(progress).toEqual([...progress].sort((a, b) => a - b));
});

it("does not publish a completed review after manual cancellation", async () => {
  const { stalled } = simulateEngine();
  const controller = new AbortController();
  const progress: number[] = [];
  const run = analyzeGameReview(game, {
    signal: controller.signal, onProgress: (n) => progress.push(n),
  });
  await vi.waitFor(() => expect(stalled).toHaveBeenCalledOnce());
  controller.abort();
  await expect(run).rejects.toMatchObject({ name: "AbortError" });
  expect(progress).not.toContain(100);
});
