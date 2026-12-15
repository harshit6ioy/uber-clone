import { describe, expect, it } from "vitest";
import { dispatchCutoff, isMissed, scheduleError } from "./schedule";

const now = new Date("2026-12-15T10:00:00Z");
const inMinutes = (m: number) => new Date(now.getTime() + m * 60_000);

describe("scheduleError", () => {
  it("accepts a time between 30 minutes and 7 days ahead", () => {
    expect(scheduleError(inMinutes(30), now)).toBeNull();
    expect(scheduleError(inMinutes(60 * 24 * 7), now)).toBeNull();
  });

  it("refuses times too soon, in the past or too far away", () => {
    expect(scheduleError(inMinutes(29), now)).toMatch(/30 minutes/);
    expect(scheduleError(inMinutes(-5), now)).toMatch(/30 minutes/);
    expect(scheduleError(inMinutes(60 * 24 * 7 + 1), now)).toMatch(/7 days/);
    expect(scheduleError(new Date("nope"), now)).toMatch(/valid/);
  });
});

describe("dispatch timing", () => {
  it("offers a ride 10 minutes before pickup", () => {
    expect(dispatchCutoff(now)).toEqual(inMinutes(10));
  });

  it("gives up 15 minutes after the pickup time", () => {
    expect(isMissed(inMinutes(-15), now)).toBe(false);
    expect(isMissed(inMinutes(-16), now)).toBe(true);
  });
});
