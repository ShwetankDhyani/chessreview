import { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { hapticTap } from "../utils/chessSounds";
import { safeGetItem, safeSetItem } from "../utils/safeStorage";
import "./floatingToolbox.css";

const STORAGE_KEY = "cr_toolbox_minimized";

function readInitialMinimized(): boolean {
  const saved = safeGetItem(STORAGE_KEY);
  if (saved === "1") return true;
  if (saved === "0") return false;
  // Default minimized on phones/narrow tablets so it never crowds the board.
  return typeof window !== "undefined" ? window.innerWidth < 1024 : false;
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

function GridIcon() {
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
      <rect x="3" y="3" width="7" height="7" rx="1.5" />
      <rect x="14" y="3" width="7" height="7" rx="1.5" />
      <rect x="3" y="14" width="7" height="7" rx="1.5" />
      <rect x="14" y="14" width="7" height="7" rx="1.5" />
    </svg>
  );
}

function ChevronIcon({ up }: { up: boolean }) {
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
      {up ? <path d="m18 15-6-6-6 6" /> : <path d="m6 9 6 6 6-6" />}
    </svg>
  );
}

const ITEMS = [
  { to: "/", label: "Review", Icon: ReviewIcon },
  { to: "/chess-cheat-detection", label: "Cheat Detect", Icon: ShieldIcon },
  { to: "/predictor", label: "Predictor", Icon: PredictorIcon },
] as const;

/**
 * Consistent vertical floating toolbox anchored bottom-left (opposite
 * CoffeeClippy on bottom-right). Always shows the same 3 options in the same
 * order, with an equally obvious Tools / Collapse toggle in the exact same spot.
 */
export function FloatingToolbox() {
  const { pathname } = useLocation();
  const normalized = pathname.replace(/\/$/, "") || "/";
  const [minimized, setMinimized] = useState<boolean>(readInitialMinimized);

  const toggle = () => {
    hapticTap();
    setMinimized((prev) => {
      const next = !prev;
      safeSetItem(STORAGE_KEY, next ? "1" : "0");
      return next;
    });
  };

  return (
    <nav
      className={`cr-toolbox${minimized ? " is-minimized" : ""}`}
      aria-label="Quick tools"
    >
      {!minimized && (
        <>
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
          <span className="cr-toolbox-divider" aria-hidden="true" />
        </>
      )}

      <button
        type="button"
        className="cr-toolbox-toggle"
        onClick={toggle}
        aria-expanded={!minimized}
        aria-label={minimized ? "Expand quick tools" : "Collapse quick tools"}
        title={minimized ? "Open quick tools" : "Collapse quick tools"}
      >
        <span className="cr-toolbox-toggle-left">
          <GridIcon />
          <span>{minimized ? "Tools" : "Collapse"}</span>
        </span>
        <ChevronIcon up={minimized} />
      </button>
    </nav>
  );
}
