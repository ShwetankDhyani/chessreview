import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { hapticTap } from "../utils/chessSounds";
import { safeGetItem, safeSetItem } from "../utils/safeStorage";
import "./floatingToolbox.css";

const MINIMIZED_KEY = "cr_toolbox_minimized";
const POS_KEY = "cr_toolbox_pos_v2";
const EDGE_PAD = 8;
const DRAG_THRESHOLD_PX = 6;
const SCROLL_IDLE_MS = 650;

interface ToolboxPos {
  left: number;
  top: number;
  bottom: number;
}

function readInitialMinimized(): boolean {
  const saved = safeGetItem(MINIMIZED_KEY);
  if (saved === "1") return true;
  if (saved === "0") return false;
  return typeof window !== "undefined" ? window.innerWidth < 1024 : false;
}

function readInitialPos(): ToolboxPos | null {
  try {
    const raw = safeGetItem(POS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ToolboxPos>;
    if (
      typeof parsed?.left === "number" &&
      typeof parsed?.top === "number" &&
      Number.isFinite(parsed.left) &&
      Number.isFinite(parsed.top)
    ) {
      const bottom =
        typeof parsed.bottom === "number" && Number.isFinite(parsed.bottom)
          ? parsed.bottom
          : Math.max(EDGE_PAD, window.innerHeight - parsed.top - 34);
      return { left: parsed.left, top: parsed.top, bottom };
    }
  } catch {
    /* ignore */
  }
  return null;
}

function clampPos(pos: ToolboxPos, el: HTMLElement | null): ToolboxPos {
  if (typeof window === "undefined") return pos;
  const w = el?.offsetWidth ?? 136;
  const h = el?.offsetHeight ?? 34;
  const maxLeft = Math.max(EDGE_PAD, window.innerWidth - w - EDGE_PAD);
  const maxTop = Math.max(EDGE_PAD, window.innerHeight - h - EDGE_PAD);
  return {
    left: Math.min(maxLeft, Math.max(EDGE_PAD, Math.round(pos.left))),
    top: Math.min(maxTop, Math.max(EDGE_PAD, Math.round(pos.top))),
    bottom: Math.min(maxTop, Math.max(EDGE_PAD, Math.round(pos.bottom))),
  };
}

function ReviewIcon() {
  return (
    <svg
      className="cr-toolbox-icon"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.5-3.5" />
    </svg>
  );
}

function ShieldIcon() {
  return (
    <svg
      className="cr-toolbox-icon"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
      <path d="M9.5 12.2 11.2 14l3.5-3.8" />
    </svg>
  );
}

function PredictorIcon() {
  return (
    <svg
      className="cr-toolbox-icon"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M4 19V5" />
      <path d="M4 19h16" />
      <path d="M7.5 15l4-5 3.5 3 4.5-6" />
    </svg>
  );
}

function GripIcon() {
  return (
    <svg
      className="cr-toolbox-grip"
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
    >
      <circle cx="9" cy="6" r="1.9" />
      <circle cx="15" cy="6" r="1.9" />
      <circle cx="9" cy="12" r="1.9" />
      <circle cx="15" cy="12" r="1.9" />
      <circle cx="9" cy="18" r="1.9" />
      <circle cx="15" cy="18" r="1.9" />
    </svg>
  );
}

function ChevronIcon({ down }: { down: boolean }) {
  return (
    <svg
      className="cr-toolbox-chevron"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.4"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {down ? <path d="m6 9 6 6 6-6" /> : <path d="m18 15-6-6-6 6" />}
    </svg>
  );
}

const ITEMS = [
  { to: "/", label: "Review", Icon: ReviewIcon },
  { to: "/chess-cheat-detection", label: "Cheat Detect", Icon: ShieldIcon },
  { to: "/predictor", label: "Predictor", Icon: PredictorIcon },
] as const;

/**
 * Slim, draggable vertical floating toolbox anchored in the upper-right empty
 * space on desktop (bottom-left pill on mobile). Keeps the toggle button pinned
 * right under the cursor when expanding/collapsing, and fades out of the way
 * while scrolling.
 */
export function FloatingToolbox() {
  const { pathname } = useLocation();
  const normalized = pathname.replace(/\/$/, "") || "/";
  const [minimized, setMinimized] = useState<boolean>(readInitialMinimized);
  const [pos, setPos] = useState<ToolboxPos | null>(readInitialPos);
  const [dragging, setDragging] = useState(false);
  const [scrolling, setScrolling] = useState(false);
  const [isNarrow, setIsNarrow] = useState(() =>
    typeof window !== "undefined" ? window.innerWidth < 1024 : false,
  );

  const navRef = useRef<HTMLElement>(null);
  const scrollTimer = useRef<number>();
  const dragState = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    originLeft: number;
    originTop: number;
    moved: boolean;
  } | null>(null);
  const suppressClick = useRef(false);

  const savePos = useCallback((next: ToolboxPos | null) => {
    try {
      if (next) safeSetItem(POS_KEY, JSON.stringify(next));
      else window.localStorage.removeItem(POS_KEY);
    } catch {
      /* ignore */
    }
  }, []);

  // Re-clamp position on expand/collapse and track narrow viewport breakpoint.
  useLayoutEffect(() => {
    if (!pos) return;
    const clamped = clampPos(pos, navRef.current);
    if (clamped.left !== pos.left || clamped.top !== pos.top) {
      setPos(clamped);
    }
  }, [minimized, pos]);

  useEffect(() => {
    const onResize = () => {
      setIsNarrow(window.innerWidth < 1024);
      setPos((curr) => (curr ? clampPos(curr, navRef.current) : null));
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  // Fade out of the way while any container scrolls; auto-collapse on mobile.
  useEffect(() => {
    const onScroll = () => {
      if (dragState.current?.moved) return;
      setScrolling(true);
      if (window.innerWidth < 1024) {
        setMinimized((prev) => (prev ? prev : true));
      }
      window.clearTimeout(scrollTimer.current);
      scrollTimer.current = window.setTimeout(() => {
        setScrolling(false);
      }, SCROLL_IDLE_MS);
    };
    window.addEventListener("scroll", onScroll, { passive: true, capture: true });
    return () => {
      window.removeEventListener("scroll", onScroll, { capture: true });
      window.clearTimeout(scrollTimer.current);
    };
  }, []);

  // Grow downward (toggle pinned at TOP) in upper area; anchor bottom edge in lower area.
  const openUpward = pos
    ? pos.top > (typeof window !== "undefined" ? window.innerHeight * 0.58 : 400)
    : isNarrow;

  const positionedStyle = (() => {
    if (!pos) return undefined;
    if (openUpward) {
      return { left: `${pos.left}px`, bottom: `${pos.bottom}px`, top: "auto" };
    }
    return { left: `${pos.left}px`, top: `${pos.top}px`, bottom: "auto" };
  })();

  const onDragPointerDown = (e: React.PointerEvent<HTMLElement>) => {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    const el = navRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    dragState.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      originLeft: rect.left,
      originTop: rect.top,
      moved: false,
    };
    suppressClick.current = false;
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const onDragPointerMove = (e: React.PointerEvent<HTMLElement>) => {
    const st = dragState.current;
    if (!st || st.pointerId !== e.pointerId) return;
    const dx = e.clientX - st.startX;
    const dy = e.clientY - st.startY;
    if (!st.moved && Math.hypot(dx, dy) < DRAG_THRESHOLD_PX) return;
    if (!st.moved) {
      st.moved = true;
      suppressClick.current = true;
      setDragging(true);
    }
    const el = navRef.current;
    const h = el?.offsetHeight ?? 34;
    const rawTop = st.originTop + dy;
    const next = clampPos(
      {
        left: st.originLeft + dx,
        top: rawTop,
        bottom:
          typeof window !== "undefined" ? window.innerHeight - (rawTop + h) : EDGE_PAD,
      },
      el,
    );
    setPos(next);
  };

  const onDragPointerUp = (e: React.PointerEvent<HTMLElement>) => {
    const st = dragState.current;
    if (!st || st.pointerId !== e.pointerId) return;
    dragState.current = null;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
    if (st.moved) {
      setDragging(false);
      setPos((curr) => {
        if (curr) savePos(curr);
        return curr;
      });
      window.setTimeout(() => {
        suppressClick.current = false;
      }, 0);
    }
  };

  const toggle = () => {
    if (suppressClick.current) {
      suppressClick.current = false;
      return;
    }
    hapticTap();
    setMinimized((prev) => {
      const next = !prev;
      safeSetItem(MINIMIZED_KEY, next ? "1" : "0");
      return next;
    });
  };

  const resetPosition = () => {
    hapticTap();
    setPos(null);
    savePos(null);
  };

  const toggleButton = (
    <button
      type="button"
      className="cr-toolbox-toggle"
      onClick={toggle}
      onPointerDown={onDragPointerDown}
      onPointerMove={onDragPointerMove}
      onPointerUp={onDragPointerUp}
      onPointerCancel={onDragPointerUp}
      onDoubleClick={resetPosition}
      aria-expanded={!minimized}
      aria-label={minimized ? "Expand quick tools" : "Collapse quick tools"}
      title={
        minimized
          ? "Click to open · Drag to move · Double-click to reset"
          : "Click to collapse · Drag to move · Double-click to reset"
      }
    >
      <span className="cr-toolbox-toggle-left">
        <GripIcon />
        <span>{minimized ? "Tools" : "Collapse"}</span>
      </span>
      <ChevronIcon down={openUpward ? !minimized : minimized} />
    </button>
  );

  const listBlock = !minimized && (
    <div className="cr-toolbox-list">
      {ITEMS.map(({ to, label, Icon }) => {
        const active = normalized === to;
        return (
          <Link
            key={to}
            to={to}
            onClick={() => hapticTap()}
            className={`cr-toolbox-link${active ? " is-active" : ""}`}
            aria-current={active ? "page" : undefined}
          >
            <Icon />
            <span>{label}</span>
          </Link>
        );
      })}
    </div>
  );

  return (
    <nav
      ref={navRef}
      style={positionedStyle}
      className={`cr-toolbox${minimized ? " is-minimized" : ""}${
        pos ? " is-positioned" : ""
      }${dragging ? " is-dragging" : ""}${scrolling && !dragging ? " is-scrolling" : ""}`}
      aria-label="Quick tools"
    >
      {openUpward ? (
        <>
          {listBlock}
          {!minimized && <span className="cr-toolbox-divider" aria-hidden="true" />}
          {toggleButton}
        </>
      ) : (
        <>
          {toggleButton}
          {!minimized && <span className="cr-toolbox-divider" aria-hidden="true" />}
          {listBlock}
        </>
      )}
    </nav>
  );
}
