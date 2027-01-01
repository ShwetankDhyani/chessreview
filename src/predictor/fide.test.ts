import { afterEach, describe, expect, it, vi } from "vitest";
import { safeRemoveItem } from "../utils/safeStorage";
import {
  fideId,
  getFide,
  project,
  recentProfiles,
  searchFide,
  isStale,
} from "./fide";

const signal = new AbortController().signal;
const a = {
  id: 10001,
  name: "Alex",
  title: "",
  federation: "USA",
  standard: 2000,
  rapid: 2100,
  blitz: null,
  inactive: false,
  checked: Date.now(),
};
const b = { ...a, id: 10002, federation: "IND", rapid: 1700, blitz: 2200 };
const day = 86400000;
afterEach(() => {
  safeRemoveItem("cr_fide_profiles_v1");
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("FIDE match projections", () => {
  it("accepts official profile links and IDs, never an online username or arbitrary URL", () => {
    expect(fideId(" 0010001 ")).toBe(a.id);
    expect(fideId("https://ratings.fide.com/profile/10001/")).toBe(a.id);
    expect(fideId("https://example.com/profile/10001")).toBe(0);
    expect(fideId("Alex")).toBe(0);
  });
  it("uses only the selected format and preserves ten total points", () => {
    expect(project(a, b, "standard")).toEqual({ a: 5, b: 5, gap: 0 });
    expect(project(a, b, "rapid")).toEqual({ a: 9.1, b: 0.9, gap: 400 });
    expect(project(b, a, "rapid")).toEqual({ b: 9.1, a: 0.9, gap: 400 });
    expect(project(a, b, "blitz")).toBeNull();
    expect(() => project(a, a, "standard")).toThrow(/different/);
  });
  it("distinguishes namesakes, drops private fields and invalid ratings", async () => {
    const fetch = vi
      .fn()
      .mockResolvedValue(
        Response.json([{ ...a, year: 1987, blitz: 0 }, b, {}]),
      );
    vi.stubGlobal("fetch", fetch);
    const players = await searchFide("Alex & A", signal);
    expect(fetch.mock.calls[0][0]).toBe(
      "https://lichess.org/api/fide/player?q=Alex%20%26%20A",
    );
    expect(players.map((p) => p.id)).toEqual([a.id, b.id]);
    expect(players[0]).not.toHaveProperty("year");
    expect(players[0].blitz).toBeNull();
  });
  it("reuses a cached profile, rechecks after a day and updates the rating", async () => {
    vi.useFakeTimers();
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(Response.json(a))
      .mockResolvedValueOnce(Response.json({ ...a, rapid: 2200 }));
    vi.stubGlobal("fetch", fetch);
    await getFide(a.id, signal);
    vi.advanceTimersByTime(day - 1);
    expect((await getFide(a.id, signal)).rapid).toBe(2100);
    expect(fetch).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1);
    expect((await getFide(a.id, signal)).rapid).toBe(2200);
    expect(recentProfiles()).toHaveLength(1);
  });
  it("allows clearly stale results only for temporary failures within 30 days", async () => {
    vi.useFakeTimers();
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce(Response.json(a))
        .mockRejectedValue(Error("offline")),
    );
    await getFide(a.id, signal);
    vi.advanceTimersByTime(day);
    expect(isStale(await getFide(a.id, signal))).toBe(true);
    vi.advanceTimersByTime(day * 29);
    await expect(getFide(a.id, signal)).rejects.toThrow(/unavailable/);
  });
  it("rejects an unexpected ID or missing player", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce(Response.json(b))
        .mockResolvedValueOnce(new Response(null, { status: 404 })),
    );
    await expect(getFide(a.id, signal)).rejects.toThrow(/verify/);
    await expect(getFide(a.id, signal)).rejects.toThrow(/verify/);
    expect(recentProfiles()).toHaveLength(0);
  });
});
