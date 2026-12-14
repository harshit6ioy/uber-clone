import { describe, expect, it } from "vitest";
import { formatRating, nextAverage } from "./rating";

describe("nextAverage", () => {
  it("first rating becomes the average", () => {
    expect(nextAverage(0, 0, 4)).toBe(4);
  });
  it("matches the plain mean of all scores", () => {
    const scores = [5, 4, 3, 5, 5, 1];
    let avg = 0;
    scores.forEach((s, i) => (avg = nextAverage(avg, i, s)));
    expect(avg).toBeCloseTo(scores.reduce((a, b) => a + b) / scores.length, 10);
  });
});

describe("formatRating", () => {
  it("shows New with no ratings", () => expect(formatRating(0, 0)).toBe("New"));
  it("rounds to one decimal", () => expect(formatRating(14 / 3, 3)).toBe("4.7"));
});
