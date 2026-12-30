import { safeGetItem, safeSetItem } from "./safeStorage";

export type CoffeePitchContext = "review" | "cheat" | "predictor";

export const COFFEE_PITCH_EVENT = "cr_coffee_pitch";

const ACTIONS_KEY = "cr_coffee_actions";
const LAST_SHOWN_KEY = "cr_coffee_last_shown_at";
const SNOOZE_UNTIL_KEY = "cr_coffee_snooze_until";
const SESSION_SHOWN_KEY = "cr_coffee_session_shown";

export const MIN_ACTIONS_BEFORE_COFFEE = 2;
export const COFFEE_COOLDOWN_MS = 24 * 60 * 60 * 1000; // 24 hours
export const COFFEE_DISMISS_SNOOZE_MS = 3 * 24 * 60 * 60 * 1000; // 3 days
export const COFFEE_SUPPORTED_SNOOZE_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
export const COFFEE_CHANCE = 0.38;

export interface CoffeePitchLine {
  text: string;
  cta: string;
}

const LINES: Record<CoffeePitchContext, CoffeePitchLine[]> = {
  review: [
    {
      text: "It looks like you just reviewed a game without seeing a single ad. Want to keep it that way?",
      cta: "Buy me a coffee",
    },
    {
      text: "Stockfish worked hard on that game. I worked hard keeping the 24 GB server awake.",
      cta: "Fuel the dev",
    },
    {
      text: "Your blunders are safe with me. My server bill, slightly less so.",
      cta: "Tip a coffee",
    },
    {
      text: "Zero paywalls, zero popups, one solo dev running on caffeine and hope.",
      cta: "Buy me a coffee",
    },
  ],
  cheat: [
    {
      text: "It looks like you’re playing chess detective! My 6–8 core server is running on pure espresso.",
      cta: "Buy me a coffee",
    },
    {
      text: "Running honest stats for free isn’t cheap. A coffee helps keep the scanner sharp.",
      cta: "Fuel the scanner",
    },
    {
      text: "No ban hammer here — just math, transparency, and one tired developer.",
      cta: "Tip a coffee",
    },
  ],
  predictor: [
    {
      text: "The odds say you’ll enjoy this site ad-free. The odds my server runs itself are 0%.",
      cta: "Buy me a coffee",
    },
    {
      text: "Crunching Elo, tilt, and clock math for free. One coffee buys another late-night feature!",
      cta: "Fuel the dev",
    },
    {
      text: "Don’t bet the house — just toss a coffee if you liked the matchup breakdown.",
      cta: "Tip a coffee",
    },
  ],
};

export interface EligibilityInput {
  actions: number;
  lastShownAt: number;
  snoozeUntil: number;
  sessionShown: boolean;
  now: number;
  roll: number;
  chance?: number;
}

/** Pure decision function: should the mascot peek in right now? */
export function shouldShowCoffeePitch(input: EligibilityInput): boolean {
  const {
    actions,
    lastShownAt,
    snoozeUntil,
    sessionShown,
    now,
    roll,
    chance = COFFEE_CHANCE,
  } = input;
  if (sessionShown) return false;
  if (actions < MIN_ACTIONS_BEFORE_COFFEE) return false;
  if (snoozeUntil > now) return false;
  if (lastShownAt > 0 && now - lastShownAt < COFFEE_COOLDOWN_MS) return false;
  return roll < chance;
}

export function pickCoffeeLine(
  context: CoffeePitchContext,
  rand: number = Math.random(),
): CoffeePitchLine {
  const pool = LINES[context] ?? LINES.review;
  const idx = Math.min(pool.length - 1, Math.max(0, Math.floor(rand * pool.length)));
  return pool[idx];
}

function readNum(key: string): number {
  const raw = safeGetItem(key);
  if (!raw) return 0;
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function readSessionShown(): boolean {
  try {
    return window.sessionStorage.getItem(SESSION_SHOWN_KEY) === "1";
  } catch {
    return false;
  }
}

export function markCoffeePitchShown(now: number = Date.now()): void {
  safeSetItem(LAST_SHOWN_KEY, String(now));
  try {
    window.sessionStorage.setItem(SESSION_SHOWN_KEY, "1");
  } catch {
    /* ignore */
  }
}

export function snoozeCoffeePitch(
  kind: "dismiss" | "supported",
  now: number = Date.now(),
): void {
  const ms =
    kind === "supported" ? COFFEE_SUPPORTED_SNOOZE_MS : COFFEE_DISMISS_SNOOZE_MS;
  safeSetItem(SNOOZE_UNTIL_KEY, String(now + ms));
}

/**
 * Call after a user completes a meaningful action (game review, cheat detect
 * scan, or match prediction). Increments the action counter and occasionally
 * dispatches a subtle event for `<CoffeeClippy />`.
 */
export function emitCoffeePitch(context: CoffeePitchContext): void {
  if (typeof window === "undefined") return;
  const nextActions = readNum(ACTIONS_KEY) + 1;
  safeSetItem(ACTIONS_KEY, String(nextActions));

  const now = Date.now();
  const eligible = shouldShowCoffeePitch({
    actions: nextActions,
    lastShownAt: readNum(LAST_SHOWN_KEY),
    snoozeUntil: readNum(SNOOZE_UNTIL_KEY),
    sessionShown: readSessionShown(),
    now,
    roll: Math.random(),
  });
  if (!eligible) return;

  markCoffeePitchShown(now);
  window.dispatchEvent(
    new CustomEvent<{ context: CoffeePitchContext }>(COFFEE_PITCH_EVENT, {
      detail: { context },
    }),
  );
}
