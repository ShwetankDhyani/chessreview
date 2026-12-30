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

function BoltScaleIcon() {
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

/**
 * Compact, minimizable floating toolbox anchored bottom-left (opposite
 * CoffeeClippy on bottom-right) for one-tap access to Cheat Detect & Predictor.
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

  const onCheat = normalized === "/chess-cheat-detection";
  const onPredictor = normalized === "/predictor";
  const onReview = normalized === "/";

  if (minimized) {
    return (
      <nav className="cr-toolbox" aria-label="Quick tools">
        <button
          type="button"
          className="cr-toolbox-toggle"
          onClick={toggle}
          aria-expanded={false}
          aria-label="Open quick tools"
          title="Open Cheat Detect & Predictor"
        >
          <GridIcon />
          <span>Tools</span>
        </button>
      </nav>
    );
  }

  return (
    <nav className="cr-toolbox" aria-label="Quick tools">
      {!onReview && (
        <Link
          to="/"
          onClick={() => hapticTap()}
          className="cr-toolbox-link"
          title="Back to Game Review"
        >
          <span>Review</span>
        </Link>
      )}
      <Link
        to="/chess-cheat-detection"
        onClick={() => hapticTap()}
        className={`cr-toolbox-link${onCheat ? " is-active" : ""}`}
        aria-current={onCheat ? "page" : undefined}
      >
        <ShieldIcon />
        <span>Cheat Detect</span>
      </Link>
      <Link
        to="/predictor"
        onClick={() => hapticTap()}
        className={`cr-toolbox-link${onPredictor ? " is-active" : ""}`}
        aria-current={onPredictor ? "page" : undefined}
      >
        <BoltScaleIcon />
        <span>Predictor</span>
      </Link>
      <span className="cr-toolbox-divider" aria-hidden="true" />
      <button
        type="button"
        className="cr-toolbox-toggle is-compact"
        onClick={toggle}
        aria-expanded={true}
        aria-label="Minimize quick tools"
        title="Minimize toolbox"
      >
        <span aria-hidden="true">−</span>
      </button>
    </nav>
  );
}
