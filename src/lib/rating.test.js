import { describe, expect, it } from "vitest";
import { formatRating, groupAverage, nextAverage } from "./rating";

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

describe("groupAverage", () => {
  it("averages only drivers who have ratings", () => {
    expect(
      groupAverage([
        { ratingAvg: 4.8, ratingCount: 10 },
        { ratingAvg: 4.2, ratingCount: 3 },
        { ratingAvg: 0, ratingCount: 0 },
      ]),
    ).toBe(4.5);
  });
  it("is null when nobody is rated yet", () => {
    expect(groupAverage([])).toBeNull();
    expect(groupAverage([{ ratingAvg: 0, ratingCount: 0 }])).toBeNull();
  });
});
