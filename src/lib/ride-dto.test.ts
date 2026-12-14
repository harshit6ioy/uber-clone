import { describe, expect, it } from "vitest";
import { toRideDTO, type RideWithRelations } from "./ride-dto";

const base = {
  id: "ride1",
  riderId: "riderU",
  driverId: "drvP",
  status: "ACCEPTED",
  vehicleType: "CAR",
  pickupLat: 1,
  pickupLng: 2,
  pickupAddress: "A",
  dropLat: 3,
  dropLng: 4,
  dropAddress: "B",
  distanceKm: 5,
  durationMin: 10,
  routeGeometry: null,
  fare: 12000,
  surgeMultiplier: 1,
  otp: "0427",
  paymentMethod: "CASH",
  offeredDriverIds: ["drvP"],
  requestedAt: new Date("2026-01-01T00:00:00Z"),
  acceptedAt: null,
  arrivedAt: null,
  startedAt: null,
  completedAt: null,
  cancelledAt: null,
  cancelledBy: null,
  cancelReason: null,
  rider: { id: "riderU", name: "Riya", phone: "9000000001" },
  driver: {
    id: "drvP",
    userId: "driverU",
    vehicleType: "CAR",
    vehicleNo: "DL01CA3003",
    vehicleName: "Swift",
    ratingAvg: 4.5,
    ratingCount: 2,
    lat: 28.6,
    lng: 77.2,
    user: { name: "Kabir", phone: "9000000002" },
  },
  rating: null,
} as unknown as RideWithRelations;

const rider = { id: "riderU", role: "RIDER" as const };
const driver = { id: "driverU", role: "DRIVER" as const, driverProfileId: "drvP" };
const other = { id: "otherU", role: "DRIVER" as const };

describe("toRideDTO", () => {
  it("shows the OTP only to the rider, only before the trip starts", () => {
    expect(toRideDTO(base, rider).otp).toBe("0427");
    expect(toRideDTO(base, driver).otp).toBeUndefined();
    expect(toRideDTO({ ...base, status: "STARTED" }, rider).otp).toBeUndefined();
    expect(JSON.stringify(toRideDTO(base, driver))).not.toContain("0427");
  });

  it("shares phone numbers between rider and assigned driver only during the trip", () => {
    expect(toRideDTO(base, rider).driver?.phone).toBe("9000000002");
    expect(toRideDTO(base, driver).rider.phone).toBe("9000000001");
    expect(toRideDTO(base, other).rider.phone).toBeNull();
    expect(toRideDTO({ ...base, status: "COMPLETED" }, rider).driver?.phone).toBeNull();
  });

  it("adds an offer expiry only while REQUESTED", () => {
    expect(toRideDTO({ ...base, status: "REQUESTED" }, rider).offerExpiresAt?.toISOString()).toBe(
      "2026-01-01T00:01:00.000Z",
    );
    expect(toRideDTO(base, rider).offerExpiresAt).toBeUndefined();
  });
});
