import { studioPieces } from "./StudioPieces";
import { memo, lazy, Suspense, useLayoutEffect, useRef, useState } from "react";
import { Chessboard } from "react-chessboard";
import type { MoveClassification } from "../types";
import { useBoardView } from "../hooks/useBoardView";
import { BoardArrowOverlay } from "./BoardArrowOverlay";
import { LastMoveSquareOverlay } from "./LastMoveSquareOverlay";
import { MoveClassificationBadge } from "./MoveClassificationBadge";

const OtbChessboard3d = lazy(() => import("./OtbChessboard3d"));

export const LAST_MOVE_FROM_STYLE = {
  backgroundColor: "rgba(247, 201, 72, 0.72)",
  borderRadius: "0px",
} as const;

export const LAST_MOVE_TO_STYLE = {
  backgroundColor: "rgba(247, 201, 72, 0.52)",
  borderRadius: "0px",
} as const;

export interface ReviewChessboardProps {
  position: string;
  boardWidth: number;
  boardOrientation: "white" | "black";
  animationDuration: number;
  /**
   * Bumps when navigation jumps non-sequentially (back, multi-ply, start, end).
   * Forces a clean Chessboard remount so no stale animation plays.
   */
  remountKey?: number;
  dimmed: boolean;
  continuationActive: boolean;
  /** When true, show the pulsating engine-line edge glow (defaults to continuationActive). */
  engineLineGlow?: boolean;
  /** from/to squares for the move currently shown (always when available). */
  lastMoveHighlight: { from: string; to: string } | null;
  /** Classification for the move on the board — badge sits on the destination piece. */
  moveClassification?: MoveClassification;
  continuationArrow: { from: string; to: string } | null;
  showBestMoveArrow: boolean;
  bestMove?: string;
}

export const ReviewChessboard = memo(function ReviewChessboard({
  position,
  boardWidth,
  boardOrientation,
  animationDuration,
  remountKey = 0,
  dimmed,
  continuationActive,
  engineLineGlow,
  lastMoveHighlight,
  moveClassification,
  continuationArrow,
  showBestMoveArrow,
  bestMove,
}: ReviewChessboardProps) {
  const boardHostRef = useRef<HTMLDivElement>(null);
  const [renderedWidth, setRenderedWidth] = useState(boardWidth);
  const [boardView] = useBoardView();

  useLayoutEffect(() => {
    const node = boardHostRef.current;
    if (!node) return;

    const sync = () => {
      const w = Math.round(node.getBoundingClientRect().width);
      if (w > 0) setRenderedWidth(w);
    };

    sync();
    const ro = new ResizeObserver(sync);
    ro.observe(node);
    return () => ro.disconnect();
  }, [boardWidth, boardView]);

  if (boardView === "otb3d") {
    return (
      <div
        ref={boardHostRef}
        className={`relative${dimmed ? " board-viewport--dimmed" : ""}`}
        style={{ width: boardWidth, maxWidth: "100%" }}
      >
        <Suspense
          fallback={
            <div
              className="aspect-square w-full animate-pulse rounded-sm bg-chess-panel/60"
              style={{ maxWidth: boardWidth }}
              aria-label="Loading 3D board"
            />
          }
        >
          <OtbChessboard3d
            position={position}
            boardWidth={renderedWidth || boardWidth}
            boardOrientation={boardOrientation}
            animationDuration={animationDuration}
            dimmed={dimmed}
            lastMoveHighlight={lastMoveHighlight}
            moveClassification={moveClassification}
            continuationArrow={continuationArrow}
            showBestMoveArrow={showBestMoveArrow}
            bestMove={bestMove}
          />
        </Suspense>
      </div>
    );
  }

  const playedArrow = lastMoveHighlight
    ? ({ ...lastMoveHighlight, variant: "played" as const })
    : null;
  const hintArrow =
    showBestMoveArrow && bestMove && bestMove.length >= 4
      ? ({
          from: bestMove.slice(0, 2),
          to: bestMove.slice(2, 4),
          variant: "hint" as const,
        })
      : null;
  // Prefer engine continuation; otherwise show best-move hint when present,
  // falling back to the played-move arrow so from→to is always marked.
  const arrow = continuationArrow
    ? { ...continuationArrow, variant: "continuation" as const }
    : hintArrow ?? playedArrow;

  const showEngineLineGlow = engineLineGlow ?? continuationActive;

  const squareStyles = lastMoveHighlight
    ? {
        [lastMoveHighlight.from]: LAST_MOVE_FROM_STYLE,
        [lastMoveHighlight.to]: LAST_MOVE_TO_STYLE,
      }
    : {};

  return (
    <div
      className={`relative board-viewport${
        dimmed ? " board-viewport--dimmed" : ""
      }`}
      style={{ width: boardWidth, maxWidth: "100%" }}
    >
      <div
        ref={boardHostRef}
        className="relative w-full aspect-square overflow-visible"
        style={{ maxWidth: boardWidth }}
      >
        <Chessboard
          key={remountKey}
          position={position}
          animationDuration={animationDuration}
          boardWidth={renderedWidth}
          boardOrientation={boardOrientation}
          arePiecesDraggable={false}
          customPieces={studioPieces}
          showBoardNotation={true}
          customDarkSquareStyle={{ backgroundColor: "#57917d" }}
          customLightSquareStyle={{ backgroundColor: "#e6ecdc" }}
          customSquareStyles={squareStyles}
        />
        {lastMoveHighlight ? (
          <LastMoveSquareOverlay
            from={lastMoveHighlight.from}
            to={lastMoveHighlight.to}
            boardWidth={renderedWidth}
            boardOrientation={boardOrientation}
          />
        ) : null}
        {showEngineLineGlow ? (
          <div className="board-engine-line-glow" aria-hidden>
            <span className="board-engine-line-glow__bloom" />
            <span className="board-engine-line-glow__pulse" />
          </div>
        ) : null}
        {arrow ? (
          <BoardArrowOverlay
            from={arrow.from}
            to={arrow.to}
            boardWidth={renderedWidth}
            boardOrientation={boardOrientation}
            variant={arrow.variant}
          />
        ) : null}
        {/* Badge above arrows so mistake/blunder glyphs stay readable. */}
        {lastMoveHighlight && moveClassification ? (
          <MoveClassificationBadge
            square={lastMoveHighlight.to}
            classification={moveClassification}
            boardWidth={renderedWidth}
            boardOrientation={boardOrientation}
          />
        ) : null}
      </div>
    </div>
  );
});
