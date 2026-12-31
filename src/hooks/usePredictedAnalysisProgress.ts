import { useEffect, useRef, useState } from "react";
import type { AnalysisState } from "../types";
import { computePredictedProgress } from "../utils/analysisProgressUi";
import {
  predictReviewDurationMs,
  type ReviewTimingModel,
} from "../utils/reviewTiming";

export interface PredictedAnalysisProgress {
  percent: number;
  remainingMs: number;
}

/**
 * Progress driven by adaptive predicted review duration, recalibrated against engine milestones.
 */
export function usePredictedAnalysisProgress(
  state: AnalysisState,
  rawPercent: number,
  startedAt: number | null,
  plies: number,
  depth: number,
  timingModel: ReviewTimingModel | null
): PredictedAnalysisProgress {
  const [result, setResult] = useState<PredictedAnalysisProgress>({
    percent: 0,
    remainingMs: 0,
  });
  const displayRef = useRef(0);
  const predictedMsRef = useRef(
    predictReviewDurationMs(plies, depth, timingModel)
  );
  const previousStart = useRef<number | null>(null);

  useEffect(() => {
    predictedMsRef.current = predictReviewDurationMs(
      plies,
      depth,
      timingModel
    );
  }, [plies, depth, timingModel]);

  useEffect(() => {
    if (state === "analyzing" && previousStart.current !== startedAt) {
      predictedMsRef.current = predictReviewDurationMs(
        plies,
        depth,
        timingModel
      );
      displayRef.current = 2;
      setResult({
        percent: 2,
        remainingMs: predictedMsRef.current,
      });
    }
    previousStart.current = startedAt;

    if (state === "idle" || state === "loading") {
      displayRef.current = 0;
      setResult({ percent: 0, remainingMs: 0 });
      return;
    }

    if (state === "done") {
      displayRef.current = 100;
      setResult({ percent: 100, remainingMs: 0 });
      return;
    }

    if (state === "error") return;

    if (startedAt === null) return;

    const tick = () => {
      const elapsedMs = Date.now() - startedAt;
      const step = computePredictedProgress({
        elapsedMs,
        predictedMs: predictedMsRef.current,
        rawPercent,
        prevDisplay: displayRef.current,
      });

      displayRef.current = step.display;
      setResult({
        percent: step.display,
        remainingMs: rawPercent >= 90 ? 0 : Math.max(0, step.predictedMs - elapsedMs),
      });
    };

    tick();
    // Engine checkpoints update immediately. Only the ETA needs a clock.
    if (rawPercent >= 90) return;
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [state, rawPercent, startedAt, plies, depth, timingModel]);

  if (state === "done" || rawPercent >= 100) {
    return { percent: 100, remainingMs: 0 };
  }

  return result;
}
