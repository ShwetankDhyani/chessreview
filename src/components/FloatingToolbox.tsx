import { StudioIcon } from "./StudioArt";
import { useEffect, useRef, useState } from "react";
import { warmTool } from "../toolRoutes";
import { Link, useLocation } from "react-router-dom";
import { hapticTap } from "../utils/chessSounds";
import { safeGetItem, safeSetItem } from "../utils/safeStorage";
import "./floatingToolbox.css";

const MINIMIZED_KEY = "cr_toolbox_minimized";
const POS_KEY = "cr_toolbox_xy_v3";
const EDGE_PAD = 8;
const DRAG_THRESHOLD_PX = 5;
const SCROLL_IDLE_MS = 550;

interface XY {
  x: number;
  y: number;
}

function readInitialMinimized(): boolean {
  const saved = safeGetItem(MINIMIZED_KEY);
  if (saved === "1") return true;
  if (saved === "0") return false;
  return typeof window !== "undefined" ? window.innerWidth < 1024 : false;
}

function readInitialXY(): XY | null {
  try {
    const raw = safeGetItem(POS_KEY);
    if (!raw) return null;
    const p = JSON.parse(raw) as Partial<XY>;
    if (
      typeof p?.x === "number" &&
      typeof p?.y === "number" &&
      Number.isFinite(p.x) &&
      Number.isFinite(p.y)
    ) {
      return { x: p.x, y: p.y };
    }
  } catch {
    /* ignore */
  }
  return null;
}

function clampXY(x: number, y: number, w: number, h: number): XY {
  const maxX = Math.max(EDGE_PAD, window.innerWidth - w - EDGE_PAD);
  const maxY = Math.max(EDGE_PAD, window.innerHeight - h - EDGE_PAD);
  return {
    x: Math.round(Math.min(maxX, Math.max(EDGE_PAD, x))),
    y: Math.round(Math.min(maxY, Math.max(EDGE_PAD, y))),
  };
}

function GripIcon() {
  return (
    <svg className="cr-toolbox-grip" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
      <circle cx="5" cy="3.5" r="1.3" />
      <circle cx="11" cy="3.5" r="1.3" />
      <circle cx="5" cy="8" r="1.3" />
      <circle cx="11" cy="8" r="1.3" />
      <circle cx="5" cy="12.5" r="1.3" />
      <circle cx="11" cy="12.5" r="1.3" />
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
  { to: "/", label: "Review" },
  { to: "/chess-cheat-detection", label: "Cheat Detect" },
  { to: "/predictor", label: "Predictor" },
] as const;

/**
 * Lightweight, minimal floating toolbox with zero-rerender GPU transform
 * dragging (no backdrop-blur thrashing or React state updates during move).
 */
export function FloatingToolbox() {
  const { pathname } = useLocation();
  const normalized = pathname.replace(/\/$/, "") || "/";
  const [minimized, setMinimized] = useState<boolean>(readInitialMinimized);
  const [xy, setXY] = useState<XY | null>(readInitialXY);
  const [scrolling, setScrolling] = useState(false);

  const navRef = useRef<HTMLElement>(null);
  const scrollTimer = useRef<number>();
  const rafRef = useRef<number>(0);
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
    w: number;
    h: number;
    lastX: number;
    lastY: number;
    moved: boolean;
  } | null>(null);
  const suppressClick = useRef(false);

  // Sync saved position onto GPU transform once on mount/change.
  useEffect(() => {
    const el = navRef.current;
    if (!el) return;
    if (xy) {
      const c = clampXY(xy.x, xy.y, el.offsetWidth, el.offsetHeight);
      el.style.transform = `translate3d(${c.x}px, ${c.y}px, 0)`;
    } else {
      el.style.transform = "";
    }
  }, [xy, minimized]);

  // Keep inside viewport on resize.
  useEffect(() => {
    const onResize = () => {
      const el = navRef.current;
      if (!el) return;
      setXY((curr) => {
        if (!curr) return null;
        const c = clampXY(curr.x, curr.y, el.offsetWidth, el.offsetHeight);
        return c.x === curr.x && c.y === curr.y ? curr : c;
      });
    };
    const narrow = window.matchMedia("(max-width: 1023px)");
    const onBreakpoint = () =>
      setMinimized(narrow.matches || safeGetItem(MINIMIZED_KEY) === "1");
    narrow.addEventListener("change", onBreakpoint);
    window.addEventListener("resize", onResize);
    return () => {
      narrow.removeEventListener("change", onBreakpoint);
      window.removeEventListener("resize", onResize);
    };
  }, []);

  // Fade gently while scrolling; auto-collapse on narrow screens.
  useEffect(() => {
    const onScroll = () => {
      if (dragRef.current?.moved) return;
      setScrolling(true);
      if (window.innerWidth < 1024) {
        setMinimized((prev) => (prev ? prev : true));
      }
      window.clearTimeout(scrollTimer.current);
      scrollTimer.current = window.setTimeout(() => setScrolling(false), SCROLL_IDLE_MS);
    };
    window.addEventListener("scroll", onScroll, { passive: true, capture: true });
    return () => {
      window.removeEventListener("scroll", onScroll, { capture: true });
      window.clearTimeout(scrollTimer.current);
    };
  }, []);

  // Clean up any queued rAF on unmount.
  useEffect(() => () => cancelAnimationFrame(rafRef.current), []);

  const onPointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    const el = navRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    dragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      originX: rect.left,
      originY: rect.top,
      w: rect.width,
      h: rect.height,
      lastX: rect.left,
      lastY: rect.top,
      moved: false,
    };
    suppressClick.current = false;
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const onPointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const d = dragRef.current;
    const el = navRef.current;
    if (!d || !el || d.pointerId !== e.pointerId) return;
    const dx = e.clientX - d.startX;
    const dy = e.clientY - d.startY;
    if (!d.moved) {
      if (dx * dx + dy * dy < DRAG_THRESHOLD_PX * DRAG_THRESHOLD_PX) return;
      d.moved = true;
      suppressClick.current = true;
      el.classList.add("is-positioned", "is-dragging");
      // The header strip becomes a vertical palette when undocked.
      d.w = el.offsetWidth;
      d.h = el.offsetHeight;
      el.style.transform = `translate3d(${d.originX}px, ${d.originY}px, 0)`;
    }
    const c = clampXY(d.originX + dx, d.originY + dy, d.w, d.h);
    d.lastX = c.x;
    d.lastY = c.y;
    cancelAnimationFrame(rafRef.current);
    rafRef.current = requestAnimationFrame(() => {
      if (navRef.current) {
        navRef.current.style.transform = `translate3d(${d.lastX}px, ${d.lastY}px, 0)`;
      }
    });
  };

  const onPointerUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    const d = dragRef.current;
    const el = navRef.current;
    if (!d || d.pointerId !== e.pointerId) return;
    dragRef.current = null;
    cancelAnimationFrame(rafRef.current);
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
    if (d.moved) {
      el?.classList.remove("is-dragging");
      const finalXY = { x: d.lastX, y: d.lastY };
      setXY(finalXY);
      safeSetItem(POS_KEY, JSON.stringify(finalXY));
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
    const next = !minimized;
    safeSetItem(MINIMIZED_KEY, next ? "1" : "0");
    setMinimized(next);
  };

  const resetPosition = () => {
    hapticTap();
    setXY(null);
    try {
      window.localStorage.removeItem(POS_KEY);
    } catch {
      /* ignore */
    }
  };

  return (
    <nav
      ref={navRef}
      className={`cr-toolbox${minimized ? " is-minimized" : ""}${
        xy ? " is-positioned" : ""
      }${scrolling ? " is-scrolling" : ""}`}
      data-review={normalized === "/"}
      aria-label="Quick tools"
    >
      <button
        type="button"
        className="cr-toolbox-toggle"
        onClick={toggle}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onDoubleClick={resetPosition}
        aria-expanded={!minimized}
        aria-label={minimized ? "Open quick tools" : "Collapse quick tools"}
        title={
          minimized
            ? "Click to open · Drag to move · Double-click to reset"
            : "Click to collapse · Drag to move · Double-click to reset"
        }
      >
        <span className="cr-toolbox-toggle-left">
          <GripIcon />
          <span>{minimized ? "Tools" : "Hide"}</span>
        </span>
        <ChevronIcon down={minimized} />
      </button>

      {!minimized && (
        <>
          <span className="cr-toolbox-divider" aria-hidden="true" />
          <div className="cr-toolbox-list">
            {ITEMS.map(({ to, label }) => {
              const active = normalized === to;
              return (
                <Link
                  key={to}
                  to={to}
                  onPointerEnter={() => !active && warmTool(to)}
                  onFocus={() => !active && warmTool(to)}
                  onClick={() => hapticTap()}
                  className={`cr-toolbox-link${active ? " is-active" : ""}`}
                  aria-current={active ? "page" : undefined}
                >
                  <StudioIcon name={to === "/" ? "games" : to === "/predictor" ? "predict" : "scan"} />
                  <span>{label}</span>
                  {active && <span className="cr-toolbox-dot" aria-hidden="true" />}
                </Link>
              );
            })}
          </div>
        </>
      )}
    </nav>
  );
}
