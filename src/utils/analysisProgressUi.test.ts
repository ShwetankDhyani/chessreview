import { describe, expect, it } from "vitest";
import { computePredictedProgress, formatEtaGuess } from "./analysisProgressUi";

describe("analysisProgressUi", () => {
  it("does not manufacture progress while waiting for engine results", () => {
    const first = computePredictedProgress({
      elapsedMs: 0,
      predictedMs: 30_000,
      rawPercent: 2,
      prevDisplay: 2,
    });
    const mid = computePredictedProgress({
      elapsedMs: 15_000,
      predictedMs: first.predictedMs,
      rawPercent: 5,
      prevDisplay: first.display,
    });
    expect(mid.display).toBe(5);
  });

  it("extends the estimate when review runs past prediction", () => {
    const late = computePredictedProgress({
      elapsedMs: 28_000,
      predictedMs: 25_000,
      rawPercent: 85,
      prevDisplay: 80,
    });
    expect(late.predictedMs).toBeGreaterThan(25_000);
    expect(late.display).toBeGreaterThan(80);
  });

  it("formats ETA as a rough estimate, not exact", () => {
    expect(formatEtaGuess(47)).toMatch(/estimate/i);
    expect(formatEtaGuess(47)).not.toMatch(/47s/);
    expect(formatEtaGuess(95)).toMatch(/min/i);
  });
});

it("does not plateau at 94% when a review outlasts its estimate", () => {
  let step = { display: 2, predictedMs: 12000 };
  for (let elapsedMs = 120; elapsedMs <= 120000; elapsedMs += 120) {
    step = computePredictedProgress({
      ...step, elapsedMs, rawPercent: 42, prevDisplay: step.display,
    });
  }
  expect(step.display).toBe(42);
});
