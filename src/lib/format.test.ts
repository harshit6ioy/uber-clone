import { describe, expect, it } from "vitest";
import { formatDistance, formatDuration, formatINR } from "./format";

describe("format helpers", () => {
  it("formats paise as rupees", () => {
    expect(formatINR(22000)).toBe("₹220");
    expect(formatINR(3050)).toBe("₹30.5");
    expect(formatINR(12345600)).toBe("₹1,23,456");
  });

  it("formats distance", () => {
    expect(formatDistance(0.42)).toBe("420 m");
    expect(formatDistance(12.345)).toBe("12.3 km");
  });

  it("formats duration", () => {
    expect(formatDuration(45)).toBe("45 min");
    expect(formatDuration(60)).toBe("1 h");
    expect(formatDuration(75)).toBe("1 h 15 min");
  });
});
