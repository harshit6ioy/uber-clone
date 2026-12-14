import { describe, expect, it } from "vitest";
import { boundingBox, rankByDistance, type CandidateDriver } from "./matching";

const pickup = { lat: 28.6315, lng: 77.2167 };
const d = (id: string, lat: number | null, lng: number | null): CandidateDriver => ({
  id,
  userId: `u-${id}`,
  vehicleType: "CAR",
  lat,
  lng,
});

describe("rankByDistance", () => {
  it("drops far and location-less drivers, sorts nearest first", () => {
    const ranked = rankByDistance(pickup, [
      d("far", 28.8, 77.4), // ~25 km
      d("mid", 28.65, 77.22), // ~2 km
      d("near", 28.632, 77.217), // ~0.07 km
      d("none", null, null),
    ]);
    expect(ranked.map((r) => r.id)).toEqual(["near", "mid"]);
    expect(ranked[0].distanceKm).toBeLessThan(0.1);
  });
});

describe("boundingBox", () => {
  it("contains every point within the radius", () => {
    const box = boundingBox(pickup, 5);
    expect(box.maxLat - pickup.lat).toBeCloseTo(0.045, 3);
    expect(box.maxLng - pickup.lng).toBeGreaterThan(box.maxLat - pickup.lat); // longitude degrees are shorter
  });
});
