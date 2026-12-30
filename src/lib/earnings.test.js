import { describe, expect, it } from "vitest";
import { localDate, rangeStart, summarize } from "./earnings";

// 2026-12-14 20:00 UTC = 2026-12-15 01:30 IST
const now = new Date("2026-12-14T20:00:00Z");

describe("localDate", () => {
  it("uses India time, not UTC", () => {
    expect(localDate(now)).toBe("2026-12-15");
    expect(localDate(new Date("2026-12-14T18:29:59Z"))).toBe("2026-12-14");
  });
});

describe("rangeStart", () => {
  it("today starts at IST midnight", () => {
    expect(rangeStart("today", now)?.toISOString()).toBe("2026-12-14T18:30:00.000Z");
  });
  it("week covers 7 local days including today", () => {
    expect(rangeStart("week", now)?.toISOString()).toBe("2026-12-08T18:30:00.000Z");
  });
  it("month covers 30 local days", () => {
    expect(rangeStart("month", now)?.toISOString()).toBe("2026-11-15T18:30:00.000Z");
  });
  it("all has no start", () => expect(rangeStart("all", now)).toBeNull());
});

describe("summarize", () => {
  it("totals and groups by local day, newest first", () => {
    const s = summarize([
      { fare: 12500, completedAt: new Date("2026-12-14T19:00:00Z") }, // 15 Dec IST
      { fare: 8300, completedAt: new Date("2026-12-14T10:00:00Z") }, // 14 Dec IST
      { fare: 5200, completedAt: new Date("2026-12-14T11:00:00Z") }, // 14 Dec IST
      { fare: 999, completedAt: null }, // ignored
    ]);
    expect(s.total).toBe(26000);
    expect(s.rideCount).toBe(3);
    expect(s.avgFare).toBe(8667);
    expect(s.daily).toEqual([
      { date: "2026-12-15", amount: 12500, rides: 1 },
      { date: "2026-12-14", amount: 13500, rides: 2 },
    ]);
  });
  it("handles no trips", () => {
    expect(summarize([])).toEqual({ total: 0, rideCount: 0, avgFare: 0, daily: [] });
  });
});
