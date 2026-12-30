import { useCallback, useEffect, useRef, useState } from "react";
import { hapticSoft } from "../utils/chessSounds";
import {
  COFFEE_PITCH_EVENT,
  pickCoffeeLine,
  snoozeCoffeePitch,
  type CoffeePitchContext,
  type CoffeePitchLine,
} from "../utils/coffeePitch";
import { supportUrl } from "../utils/supportLinks";
import "./coffeeClippy.css";

const SHOW_DELAY_MS = 1400;
const AUTO_HIDE_MS = 10_000;
const EXIT_ANIM_MS = 200;
const SCROLL_IDLE_MS = 650;

/** Tiny Clippy-inspired developer head badge rendered inside the micro-pill. */
function MiniDevSvg() {
  return (
    <svg viewBox="0 0 40 40" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      {/* Shoulders */}
      <path d="M8 38c0-6 5-10 12-10s12 4 12 10" fill="#234034" stroke="#4f7862" strokeWidth="1.6" />
      {/* Head */}
      <rect x="10" y="9" width="20" height="21" rx="8.5" fill="#eec09e" stroke="#5c4030" strokeWidth="1.4" />
      {/* Hair + rogue curl */}
      <path
        d="M10.5 17.5c0-6.2 4.2-10.2 9.8-10.2 5.4 0 9.4 3.4 9.7 8.8-2.2-1.6-4.6-2.1-7.2-1.9-3.6.3-6.6 1.5-9.2.6-1.2-.3-2.3.5-3.1 2.7Z"
        fill="#1e2421"
      />
      <path d="M21 7.6c1.2-2.6 4.8-3 5.8-.9" stroke="#1e2421" strokeWidth="1.8" strokeLinecap="round" />
      {/* Glasses */}
      <rect x="12.2" y="16.4" width="6.6" height="5.2" rx="1.8" fill="rgba(183,229,135,0.16)" stroke="#1a2420" strokeWidth="1.4" />
      <rect x="21.2" y="16.4" width="6.6" height="5.2" rx="1.8" fill="rgba(183,229,135,0.16)" stroke="#1a2420" strokeWidth="1.4" />
      <path d="M18.8 18.9h2.4" stroke="#1a2420" strokeWidth="1.3" />
      {/* Eyes */}
      <circle className="cr-clippy-eye" cx="15.5" cy="19" r="1.15" fill="#131c18" />
      <circle className="cr-clippy-eye" cx="24.5" cy="19" r="1.15" fill="#131c18" />
      {/* Smile */}
      <path d="M17.2 25.1c1.3 1.3 4.3 1.3 5.6 0" stroke="#5c4030" strokeWidth="1.3" strokeLinecap="round" />
    </svg>
  );
}

/**
 * Quiet, compact single-line pill reminder that occasionally appears after a
 * completed review, cheat detect scan, or match prediction.
 */
export function CoffeeClippy() {
  const [line, setLine] = useState<CoffeePitchLine | null>(null);
  const [leaving, setLeaving] = useState(false);
  const [paused, setPaused] = useState(false);
  const [scrolling, setScrolling] = useState(false);
  const delayRef = useRef<number>();
  const hideRef = useRef<number>();
  const exitRef = useRef<number>();
  const scrollTimer = useRef<number>();

  const dismiss = useCallback((kind: "dismiss" | "supported" | "auto") => {
    window.clearTimeout(hideRef.current);
    if (kind !== "auto") {
      hapticSoft();
      snoozeCoffeePitch(kind);
    }
    setLeaving(true);
    window.clearTimeout(exitRef.current);
    exitRef.current = window.setTimeout(() => {
      setLine(null);
      setLeaving(false);
    }, EXIT_ANIM_MS);
  }, []);

  useEffect(() => {
    const onPitch = (e: Event) => {
      const ctx =
        (e as CustomEvent<{ context?: CoffeePitchContext }>).detail?.context ??
        "review";
      window.clearTimeout(delayRef.current);
      delayRef.current = window.setTimeout(() => {
        setLeaving(false);
        setPaused(false);
        setLine(pickCoffeeLine(ctx));
      }, SHOW_DELAY_MS);
    };
    window.addEventListener(COFFEE_PITCH_EVENT, onPitch);
    return () => {
      window.removeEventListener(COFFEE_PITCH_EVENT, onPitch);
      window.clearTimeout(delayRef.current);
      window.clearTimeout(hideRef.current);
      window.clearTimeout(exitRef.current);
    };
  }, []);

  useEffect(() => {
    if (!line) return;
    const onScroll = () => {
      setScrolling(true);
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
  }, [line]);

  useEffect(() => {
    if (!line || leaving || paused) return;
    hideRef.current = window.setTimeout(() => dismiss("auto"), AUTO_HIDE_MS);
    return () => window.clearTimeout(hideRef.current);
  }, [line, leaving, paused, dismiss]);

  useEffect(() => {
    if (!line) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") dismiss("dismiss");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [line, dismiss]);

  if (!line) return null;

  return (
    <aside
      className={`cr-clippy${leaving ? " is-leaving" : ""}${
        scrolling ? " is-scrolling" : ""
      }`}
      role="status"
      aria-live="polite"
      aria-label="Developer note"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
    >
      <span className="cr-clippy-avatar">
        <MiniDevSvg />
      </span>
      <p className="cr-clippy-text">{line.text}</p>
      <a
        href={supportUrl()}
        target="_blank"
        rel="noopener noreferrer"
        className="cr-clippy-cta"
        onClick={() => dismiss("supported")}
      >
        <span aria-hidden="true">☕</span>
        {line.cta}
      </a>
      <button
        type="button"
        className="cr-clippy-close"
        aria-label="Dismiss coffee note"
        onClick={() => dismiss("dismiss")}
      >
        ×
      </button>
    </aside>
  );
}
