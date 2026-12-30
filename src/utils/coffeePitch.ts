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
    { text: "Zero ads, one tired dev.", cta: "Coffee?" },
    { text: "24 GB server runs on caffeine.", cta: "Tip" },
    { text: "Saved your blunders. Save my bill?", cta: "Coffee?" },
    { text: "No paywall. Just pure espresso.", cta: "Fuel dev" },
  ],
  cheat: [
    { text: "Playing detective? Fuel the scanner.", cta: "Coffee?" },
    { text: "Honest stats are free. Espresso isn’t.", cta: "Tip" },
    { text: "6–8 cores, zero ads.", cta: "Coffee?" },
  ],
  predictor: [
    { text: "Odds say you hate ads.", cta: "Coffee?" },
    { text: "Free Elo math, late-night code.", cta: "Tip" },
    { text: "Liked the matchup breakdown?", cta: "Coffee?" },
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
