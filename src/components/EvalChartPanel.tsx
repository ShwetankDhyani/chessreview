import { lazy, Suspense, useState } from "react";
import type { AnalyzedMove } from "../types";
import { hapticSelection } from "../utils/chessSounds";

const loadChart = () => import("./EvalChart").then(({ EvalChart }) => ({ default: EvalChart }));
const EvalChart = lazy(loadChart);

interface EvalChartPanelProps {
  moves: AnalyzedMove[];
  currentMoveIndex: number;
  onMoveSelect: (index: number) => void;
  className?: string;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** Docked below board on mobile — fixed toggle row, chart expands in place */
  docked?: boolean;
  /** No header label — flows as part of the review stack */
  integrated?: boolean;
}

/** Collapsible eval graph — docked mode keeps a fixed slot below the board */
export function EvalChartPanel({
  moves,
  currentMoveIndex,
  onMoveSelect,
  className = "",
  open: openProp,
  onOpenChange,
  docked = false,
  integrated = false,
}: EvalChartPanelProps) {
  const [openInternal, setOpenInternal] = useState(false);
  const open = openProp ?? openInternal;
  const toggle = () => {
    hapticSelection();
    const next = !open;
    if (openProp === undefined) setOpenInternal(next);
    onOpenChange?.(next);
  };

  const chart = open && (
    <Suspense fallback={<span role="status" className="text-xs text-chess-muted">Loading graph…</span>}>
      <EvalChart moves={moves} currentMoveIndex={currentMoveIndex} onMoveSelect={onMoveSelect} />
    </Suspense>
  );

  if (docked || integrated) {
    return (
      <div
        className={`flex-shrink-0 border-t border-chess-hairline bg-chess-panel/90 ${className}`}
      >
        <button
          type="button"
          onClick={toggle}
          className="w-full flex items-center justify-between gap-2 px-3 h-9 text-left transition-colors duration-200 ease-soft hover:bg-chess-hover/45"
          aria-expanded={open}
        >
          <span className="text-[10px] font-semibold uppercase tracking-[0.13em] text-chess-muted">
            Eval graph
          </span>
          <span className="text-[10px] font-medium text-chess-muted/85 tabular-nums">
            {open ? "Hide ▾" : "Show ▸"}
          </span>
        </button>
        <div
          className="overflow-hidden transition-[height] duration-300 ease-soft"
          style={{ height: open ? "4.5rem" : "0px" }}
        >
          {chart}
        </div>
      </div>
    );
  }

  return (
    <div
      className={`flex-shrink-0 mt-1.5 border-t border-chess-hairline bg-chess-panel ${className}`}
    >
      <button
        type="button"
        onClick={toggle}
        className="w-full flex items-center justify-between gap-2 px-3 py-2 text-left transition-colors duration-200 ease-soft hover:bg-chess-hover/45"
        aria-expanded={open}
      >
        <span className="text-[10px] font-semibold uppercase tracking-[0.13em] text-chess-muted">
          Eval graph
        </span>
        <span className="text-[10px] font-medium text-chess-muted/85 tabular-nums">
          {open ? "Hide ▾" : "Show ▸"}
        </span>
      </button>
      <div
        className={`overflow-hidden transition-[height] duration-300 ease-soft ${
          open ? "h-14" : "h-0"
        }`}
      >
        {chart}
      </div>
    </div>
  );
}
