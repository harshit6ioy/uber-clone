import { describe, expect, it } from "vitest";
import { haversineKm } from "./haversine";

describe("haversineKm", () => {
  it("is 0 for the same point", () => {
    expect(haversineKm({ lat: 28.6, lng: 77.2 }, { lat: 28.6, lng: 77.2 })).toBe(0);
  });

  it("matches known distances", () => {
    const delhi = { lat: 28.6139, lng: 77.209 };
    const mumbai = { lat: 19.076, lng: 72.8777 };
    expect(haversineKm(delhi, mumbai)).toBeGreaterThan(1140);
    expect(haversineKm(delhi, mumbai)).toBeLessThan(1160);
    // Connaught Place → India Gate ≈ 2.4 km
    expect(haversineKm({ lat: 28.6315, lng: 77.2167 }, { lat: 28.6129, lng: 77.2295 })).toBeCloseTo(
      2.4,
      1,
    );
  });

  it("is symmetric", () => {
    const a = { lat: 12.97, lng: 77.59 };
    const b = { lat: 13.08, lng: 80.27 };
    expect(haversineKm(a, b)).toBeCloseTo(haversineKm(b, a), 10);
  });
});
