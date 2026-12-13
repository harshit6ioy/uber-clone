import { describe, expect, it } from "vitest";
import { DEFAULT_PRICING } from "./pricing";

describe("default pricing", () => {
  it("is stored as whole paise (no fractional money)", () => {
    for (const rule of DEFAULT_PRICING) {
      for (const v of [rule.baseFare, rule.perKm, rule.perMin, rule.minFare]) {
        expect(Number.isInteger(v)).toBe(true);
      }
    }
  });

  it("matches the README rates (₹ per unit × 100)", () => {
    const bike = DEFAULT_PRICING.find((r) => r.vehicleType === "BIKE")!;
    expect(bike).toMatchObject({ baseFare: 2000, perKm: 600, perMin: 50, minFare: 3000 });
  });
});
