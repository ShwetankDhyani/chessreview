import { afterEach, expect, it, vi } from "vitest";
import type { AnalyzeRequest } from "./stockfishReview.worker";

afterEach(() => {
  vi.clearAllTimers();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.resetModules();
});

async function setup() {
  vi.useFakeTimers();
  const port = {
    postMessage: vi.fn(),
    onmessage: (_event: { data: AnalyzeRequest }) => {},
  };
  const engine = {
    postMessage: vi.fn(),
    terminate: vi.fn(),
    onmessage: (_event: { data: string }) => {},
  };
  vi.stubGlobal("self", port);
  vi.stubGlobal(
    "Worker",
    vi.fn(() => engine),
  );
  await import("./stockfishReview.worker");
  const request = (id: string) =>
    port.onmessage({ data: { id, fen: "test w", depth: 14, multiPv: 1 } });
  return { port, engine, request };
}

it("routes UCI messages to the engine and only completed results to the application", async () => {
  const { port, engine, request } = await setup();
  request("first");
  request("second");
  expect(engine.postMessage).toHaveBeenCalledWith("isready");
  expect(port.postMessage).not.toHaveBeenCalled();
  engine.onmessage({ data: "readyok" });
  expect(engine.postMessage).toHaveBeenCalledWith("go depth 14");
  engine.onmessage({ data: "info depth 14 multipv 1 score cp 24 pv e2e4" });
  engine.onmessage({ data: "bestmove e2e4" });
  await Promise.resolve();
  expect(port.postMessage).toHaveBeenCalledWith({
    id: "first",
    depth: 14,
    lines: [expect.objectContaining({ bestMove: "e2e4", cp: 24 })],
  });
  expect(port.postMessage).toHaveBeenCalledTimes(1);
});

it("settles queued reviews if the browser engine never starts", async () => {
  const { port, engine, request } = await setup();
  request("first");
  request("second");
  await vi.advanceTimersByTimeAsync(15_000);
  expect(engine.terminate).toHaveBeenCalled();
  expect(port.postMessage).toHaveBeenCalledTimes(2);
  expect(port.postMessage).toHaveBeenCalledWith({
    id: "second",
    depth: 0,
    lines: [],
  });
});
