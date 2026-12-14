import { describe, expect, it } from "vitest";
import { DEFAULT_PRICING } from "../../prisma/pricing";
import { calculateFare } from "./fare";

const rule = (t: "BIKE" | "AUTO" | "CAR") => DEFAULT_PRICING.find((r) => r.vehicleType === t)!;

describe("calculateFare", () => {
  it("matches the worked example: CAR 10 km, 20 min = ₹220", () => {
    expect(calculateFare(rule("CAR"), 10, 20)).toBe(22000);
  });

  it("applies the minimum fare for short trips", () => {
    expect(calculateFare(rule("BIKE"), 0.5, 2)).toBe(3000); // raw ₹24 → min ₹30
    expect(calculateFare(rule("AUTO"), 1, 2)).toBe(5000); // raw ₹42 → min ₹50
  });

  it("rounds up to the whole rupee", () => {
    // BIKE 3.3 km, 9 min: 2000 + 1980 + 450 = 4430 → ₹45
    expect(calculateFare(rule("BIKE"), 3.3, 9)).toBe(4500);
  });

  it("applies surge after the minimum", () => {
    expect(calculateFare(rule("CAR"), 10, 20, 1.5)).toBe(33000);
    expect(calculateFare(rule("CAR"), 0, 0, 1.5)).toBe(13500);
  });

  it("orders vehicle types by price for the same trip", () => {
    const [b, a, c] = (["BIKE", "AUTO", "CAR"] as const).map((t) => calculateFare(rule(t), 8, 25));
    expect(b).toBeLessThan(a);
    expect(a).toBeLessThan(c);
  });

  it("rejects invalid input", () => {
    expect(() => calculateFare(rule("CAR"), -1, 5)).toThrow();
    expect(() => calculateFare(rule("CAR"), 1, 5, 0.5)).toThrow();
  });
});
