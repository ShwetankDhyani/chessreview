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

const SHOW_DELAY_MS = 1200;
const AUTO_HIDE_MS = 18_000;
const EXIT_ANIM_MS = 260;

/**
 * Playful, Clippy-inspired mini developer mascot that peeks in occasionally
 * after a finished review, cheat detect scan, or match prediction.
 */
function DevMascotSvg() {
  return (
    <svg
      viewBox="0 0 80 92"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      {/* Subtle lime glow backdrop behind head */}
      <circle cx="42" cy="36" r="24" fill="#b7e587" opacity="0.1" />

      {/* Hoodie body */}
      <path
        d="M20 79c0-13 9-22 22-22s22 9 22 22v5c0 3-2 5-5 5H25c-3 0-5-2-5-5v-5Z"
        fill="#1e352b"
        stroke="#4f7862"
        strokeWidth="2.2"
      />
      {/* Hoodie collar V */}
      <path d="M34 58l8 11 8-11" stroke="#b7e587" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" opacity="0.7" />
      {/* Tiny drawstring */}
      <path d="M38 64v7M46 64v6" stroke="#b7e587" strokeWidth="1.4" strokeLinecap="round" opacity="0.55" />

      {/* Waving left hand */}
      <g className="cr-clippy-wave">
        <path
          d="M22 65c-5-2-9-6-10-12"
          stroke="#4f7862"
          strokeWidth="6"
          strokeLinecap="round"
        />
        <circle cx="11" cy="51" r="4.8" fill="#e8b896" stroke="#5d4232" strokeWidth="1.5" />
      </g>

      {/* Head */}
      <rect
        x="23"
        y="16"
        width="38"
        height="39"
        rx="16"
        fill="#eec09e"
        stroke="#5c4030"
        strokeWidth="2"
      />

      {/* Hair tuft */}
      <path
        d="M24 31c-1-12 7-20 19-20 10 0 18 6 19 16-4-3-8-4-13-4-7 0-12 3-17 1-3-1-6 1-8 7Z"
        fill="#1e2421"
        stroke="#0e1210"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      {/* Friendly rogue hair curl (Clippy nod) */}
      <path
        d="M42 12c2-5 9-6 11-2"
        stroke="#1e2421"
        strokeWidth="3"
        strokeLinecap="round"
      />

      {/* Glasses */}
      <g>
        <rect x="27" y="30" width="13" height="10" rx="3.5" fill="rgba(183,229,135,0.14)" stroke="#1a2420" strokeWidth="2.1" />
        <rect x="44" y="30" width="13" height="10" rx="3.5" fill="rgba(183,229,135,0.14)" stroke="#1a2420" strokeWidth="2.1" />
        <path d="M40 34.5h4" stroke="#1a2420" strokeWidth="2" />
        {/* Lens glint */}
        <path d="M29.5 32.5l3-0.5M46.5 32.5l3-0.5" stroke="#d9f4ba" strokeWidth="1.4" strokeLinecap="round" opacity="0.85" />
      </g>

      {/* Eyes */}
      <circle className="cr-clippy-eye" cx="33.5" cy="35" r="2.1" fill="#131c18" />
      <circle className="cr-clippy-eye" cx="50.5" cy="35" r="2.1" fill="#131c18" />

      {/* Warm smile */}
      <path
        d="M36 46.5c2.2 2.4 7.8 2.4 10 0"
        stroke="#5c4030"
        strokeWidth="2.1"
        strokeLinecap="round"
      />
      {/* Rosy cheeks */}
      <ellipse cx="29" cy="43.5" rx="2.6" ry="1.5" fill="#d98972" opacity="0.35" />
      <ellipse cx="55" cy="43.5" rx="2.6" ry="1.5" fill="#d98972" opacity="0.35" />

      {/* Right arm + steaming coffee mug */}
      <g>
        <path
          d="M61 65c4 1 6 4 6 8"
          stroke="#4f7862"
          strokeWidth="6"
          strokeLinecap="round"
        />
        {/* Mug body */}
        <rect
          x="56"
          y="63"
          width="17"
          height="16"
          rx="3"
          fill="#f2f5f0"
          stroke="#22362d"
          strokeWidth="2"
        />
        {/* Mug handle */}
        <path
          d="M73 67h2.5a3 3 0 0 1 0 6H73"
          stroke="#22362d"
          strokeWidth="2"
          fill="none"
        />
        {/* Tiny pawn / heart stamp */}
        <circle cx="64.5" cy="71" r="3" fill="#b7e587" stroke="#22362d" strokeWidth="1.2" />
        {/* Steam */}
        <path
          className="cr-clippy-steam"
          d="M62 60c-1-2 1-4 0-6"
          stroke="#b7e587"
          strokeWidth="1.7"
          strokeLinecap="round"
        />
        <path
          className="cr-clippy-steam cr-clippy-steam-2"
          d="M67.5 60c-1-2 1-4 0-6"
          stroke="#e5f2d8"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
      </g>
    </svg>
  );
}

export function CoffeeClippy() {
  const [line, setLine] = useState<CoffeePitchLine | null>(null);
  const [leaving, setLeaving] = useState(false);
  const [paused, setPaused] = useState(false);
  const delayRef = useRef<number>();
  const hideRef = useRef<number>();
  const exitRef = useRef<number>();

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
      className={`cr-clippy${leaving ? " is-leaving" : ""}`}
      role="status"
      aria-live="polite"
      aria-label="Developer note"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
    >
      <div className="cr-clippy-bubble">
        <div className="cr-clippy-head">
          <span className="cr-clippy-tag">
            <span className="cr-clippy-dot" aria-hidden="true" />
            Dev note
          </span>
          <button
            type="button"
            className="cr-clippy-close"
            aria-label="Dismiss coffee note"
            onClick={() => dismiss("dismiss")}
          >
            ×
          </button>
        </div>
        <p className="cr-clippy-text">{line.text}</p>
        <div className="cr-clippy-actions">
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
            className="cr-clippy-later"
            onClick={() => dismiss("dismiss")}
          >
            Maybe later
          </button>
        </div>
      </div>

      <button
        type="button"
        className="cr-clippy-mascot"
        aria-label="Dismiss developer mascot"
        onClick={() => dismiss("dismiss")}
      >
        <DevMascotSvg />
      </button>
    </aside>
  );
}
