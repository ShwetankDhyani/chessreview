import { describe, expect, it } from "vitest";
import {
  COFFEE_COOLDOWN_MS,
  MIN_ACTIONS_BEFORE_COFFEE,
  pickCoffeeLine,
  shouldShowCoffeePitch,
} from "./coffeePitch";

const NOW = 1_800_000_000_000;

describe("shouldShowCoffeePitch", () => {
  it("waits until minimum actions are completed", () => {
    expect(
      shouldShowCoffeePitch({
        actions: MIN_ACTIONS_BEFORE_COFFEE - 1,
        lastShownAt: 0,
        snoozeUntil: 0,
        sessionShown: false,
        now: NOW,
        roll: 0.01,
      }),
    ).toBe(false);
  });

  it("respects session-once limit, cooldown, and snooze", () => {
    expect(
      shouldShowCoffeePitch({
        actions: 5,
        lastShownAt: 0,
        snoozeUntil: 0,
        sessionShown: true,
        now: NOW,
        roll: 0.01,
      }),
    ).toBe(false);

    expect(
      shouldShowCoffeePitch({
        actions: 5,
        lastShownAt: NOW - COFFEE_COOLDOWN_MS + 1000,
        snoozeUntil: 0,
        sessionShown: false,
        now: NOW,
        roll: 0.01,
      }),
    ).toBe(false);

    expect(
      shouldShowCoffeePitch({
        actions: 5,
        lastShownAt: 0,
        snoozeUntil: NOW + 60_000,
        sessionShown: false,
        now: NOW,
        roll: 0.01,
      }),
    ).toBe(false);
  });

  it("rolls randomly against configured chance", () => {
    expect(
      shouldShowCoffeePitch({
        actions: 3,
        lastShownAt: 0,
        snoozeUntil: 0,
        sessionShown: false,
        now: NOW,
        roll: 0.1,
        chance: 0.35,
      }),
    ).toBe(true);

    expect(
      shouldShowCoffeePitch({
        actions: 3,
        lastShownAt: 0,
        snoozeUntil: 0,
        sessionShown: false,
        now: NOW,
        roll: 0.9,
        chance: 0.35,
      }),
    ).toBe(false);
  });
});

describe("pickCoffeeLine", () => {
  it("returns valid lines for every context", () => {
    for (const ctx of ["review", "cheat", "predictor"] as const) {
      const line = pickCoffeeLine(ctx, 0.5);
      expect(line.text.length).toBeGreaterThan(10);
      expect(line.cta.length).toBeGreaterThan(4);
    }
  });
});
