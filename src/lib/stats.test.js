import { describe, expect, it } from "vitest";
import { dailySeries } from "./stats";

const now = new Date("2026-12-14T09:00:00Z"); // 14 Dec, 2:30 pm IST

describe("dailySeries", () => {
  it("fills every day with zeros, oldest first", () => {
    const s = dailySeries([], 3, now);
    expect(s.map((d) => d.date)).toEqual(["2026-12-12", "2026-12-13", "2026-12-14"]);
    expect(s.every((d) => d.rides === 0 && d.revenue === 0)).toBe(true);
  });

  it("counts rides by request day and revenue by completion day", () => {
    const s = dailySeries(
      [
        // asked late on 13 Dec IST, finished just after midnight on 14 Dec IST
        {
          status: "COMPLETED",
          fare: 12500,
          requestedAt: new Date("2026-12-13T18:20:00Z"),
          completedAt: new Date("2026-12-13T18:45:00Z"),
        },
        { status: "CANCELLED", fare: 5200, requestedAt: now, completedAt: null },
        // older than the window: ignored
        {
          status: "COMPLETED",
          fare: 9900,
          requestedAt: new Date("2026-12-01T10:00:00Z"),
          completedAt: new Date("2026-12-01T10:20:00Z"),
        },
      ],
      2,
      now,
    );
    expect(s).toEqual([
      { date: "2026-12-13", rides: 1, completed: 0, revenue: 0 },
      { date: "2026-12-14", rides: 1, completed: 1, revenue: 12500 },
    ]);
  });
});
