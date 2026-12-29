import { describe, expect, it } from "vitest";
import { CreateRideSchema } from "./ride";

const trip = {
  pickup: { lat: 28.61, lng: 77.2, address: "Connaught Place" },
  drop: { lat: 28.55, lng: 77.25, address: "Nehru Place" },
  vehicleType: "AUTO",
};

describe("CreateRideSchema", () => {
  it("defaults to no boost and riding now", () => {
    const out = CreateRideSchema.parse(trip);
    expect(out.boostRupees).toBe(0);
    expect(out.scheduledFor).toBeUndefined();
  });

  it("accepts only the ₹10, ₹20 and ₹30 boosts", () => {
    expect(CreateRideSchema.parse({ ...trip, boostRupees: 20 }).boostRupees).toBe(20);
    expect(CreateRideSchema.safeParse({ ...trip, boostRupees: 15 }).success).toBe(false);
    expect(CreateRideSchema.safeParse({ ...trip, boostRupees: 1000 }).success).toBe(false);
    expect(CreateRideSchema.safeParse({ ...trip, boostRupees: -10 }).success).toBe(false);
  });

  it("accepts a pickup time 30+ minutes ahead and refuses one too soon", () => {
    const inTwoHours = new Date(Date.now() + 2 * 60 * 60_000).toISOString();
    const inTenMinutes = new Date(Date.now() + 10 * 60_000).toISOString();
    expect(CreateRideSchema.parse({ ...trip, scheduledFor: inTwoHours }).scheduledFor).toEqual(
      new Date(inTwoHours),
    );
    expect(CreateRideSchema.safeParse({ ...trip, scheduledFor: inTenMinutes }).success).toBe(false);
    expect(CreateRideSchema.safeParse({ ...trip, scheduledFor: "tomorrow" }).success).toBe(false);
  });
});
