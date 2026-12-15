// Integration tests against a real Postgres database (they run in CI).
// Locally: RUN_DB_TESTS=1 DATABASE_URL=... npx vitest run src/lib/rides.int.test.ts
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/osrm", () => ({
  getRoute: vi.fn(async () => ({
    distanceKm: 4.7,
    durationMin: 6,
    geometry: {
      type: "LineString",
      coordinates: [
        [77.2167, 28.6315],
        [77.2295, 28.6129],
      ],
    },
  })),
}));
vi.mock("@/lib/realtime", () => ({ emitToRooms: vi.fn(async () => undefined) }));

const runDb = process.env.RUN_DB_TESTS === "1";
const { prisma } = await import("@/lib/prisma");
const rides = await import("@/lib/rides");

const TAG = `itest-${Date.now()}`;
const pickup = { lat: 28.6315, lng: 77.2167, address: "Connaught Place" };
const drop = { lat: 28.6129, lng: 77.2295, address: "India Gate" };
const trip = { pickup, drop, vehicleType: "CAR" as const, boostRupees: 0 };
const PHONE = "9876500099"; // riders need a phone number to book

let riderId = "";
const drivers: { userId: string; profileId: string }[] = [];

async function makeDriver(i: number) {
  const user = await prisma.user.create({
    data: {
      name: `Driver ${i}`,
      email: `${TAG}-d${i}@test.dev`,
      role: "DRIVER",
      driver: {
        create: {
          status: "APPROVED",
          isOnline: true,
          vehicleType: "CAR",
          vehicleNo: `IT${Date.now() % 1e6}${i}`,
          vehicleName: "Test Car",
          lat: pickup.lat + 0.001 * i,
          lng: pickup.lng,
          lastSeenAt: new Date(),
        },
      },
    },
    include: { driver: true },
  });
  return { userId: user.id, profileId: user.driver!.id };
}

describe.skipIf(!runDb)("rides (database)", () => {
  beforeAll(async () => {
    await prisma.pricingRule.upsert({
      where: { vehicleType: "CAR" },
      update: {},
      create: { vehicleType: "CAR", baseFare: 5000, perKm: 1400, perMin: 150, minFare: 9000 },
    });
    for (const t of ["BIKE", "AUTO"] as const) {
      await prisma.pricingRule.upsert({
        where: { vehicleType: t },
        update: {},
        create: { vehicleType: t, baseFare: 2000, perKm: 600, perMin: 50, minFare: 3000 },
      });
    }
    riderId = (
      await prisma.user.create({
        data: { name: "Rider", email: `${TAG}-r@test.dev`, phone: PHONE },
      })
    ).id;
    drivers.push(await makeDriver(1), await makeDriver(2));
  });

  beforeEach(async () => {
    // Start each test with no active rides for our test users.
    await prisma.ride.updateMany({
      where: {
        riderId,
        status: { in: ["SCHEDULED", "REQUESTED", "ACCEPTED", "ARRIVED", "STARTED"] },
      },
      data: { status: "CANCELLED" },
    });
    await prisma.driverProfile.updateMany({
      where: { id: { in: drivers.map((d) => d.profileId) } },
      data: { lastSeenAt: new Date(), isOnline: true },
    });
  });

  afterAll(async () => {
    const ids = [riderId, ...drivers.map((d) => d.userId)];
    await prisma.rating.deleteMany({ where: { riderId } });
    await prisma.ride.deleteMany({ where: { riderId } });
    await prisma.driverProfile.deleteMany({ where: { userId: { in: ids } } });
    await prisma.user.deleteMany({ where: { id: { in: ids } } });
    await prisma.$disconnect();
  });

  it("offers the ride to nearby drivers with a server-side fare", async () => {
    const { ride, offeredCount } = await rides.createRide(riderId, trip);
    expect(offeredCount).toBe(2);
    expect(ride.status).toBe("REQUESTED");
    expect(ride.fare).toBe(12500); // 5000 + 1400×4.7 + 150×6 = 12480 paise → rounded up to ₹125
    expect(ride.otp).toMatch(/^\d{4}$/);
  });

  it("lets exactly one of two racing drivers accept", async () => {
    const { ride } = await rides.createRide(riderId, trip);
    const results = await Promise.allSettled(
      drivers.map((d) => rides.acceptRide(ride.id, d.userId)),
    );
    const won = results.filter((r) => r.status === "fulfilled");
    const lost = results.filter((r) => r.status === "rejected") as PromiseRejectedResult[];
    expect(won).toHaveLength(1);
    expect(lost).toHaveLength(1);
    expect(lost[0].reason).toMatchObject({ code: "RIDE_TAKEN" });
  });

  it("refuses a second active ride for the same rider", async () => {
    await rides.createRide(riderId, trip);
    await expect(rides.createRide(riderId, trip)).rejects.toMatchObject({
      code: "ACTIVE_RIDE_EXISTS",
    });
  });

  it("becomes NO_DRIVER once every offered driver rejects", async () => {
    const { ride } = await rides.createRide(riderId, trip);
    await rides.rejectRide(ride.id, drivers[0].userId);
    expect((await prisma.ride.findUnique({ where: { id: ride.id } }))?.status).toBe("REQUESTED");
    await rides.rejectRide(ride.id, drivers[1].userId);
    const after = await prisma.ride.findUnique({ where: { id: ride.id } });
    expect(after?.status).toBe("NO_DRIVER");
    expect(after?.cancelledBy).toBe("SYSTEM");
  });

  it("expires stale requests lazily and blocks late accepts", async () => {
    const { ride } = await rides.createRide(riderId, trip);
    await prisma.ride.update({
      where: { id: ride.id },
      data: { requestedAt: new Date(Date.now() - 61_000) },
    });
    await expect(rides.acceptRide(ride.id, drivers[0].userId)).rejects.toMatchObject({
      code: "RIDE_TAKEN",
    });
    expect((await prisma.ride.findUnique({ where: { id: ride.id } }))?.status).toBe("NO_DRIVER");
  });

  it("applies cancel rules for rider and driver", async () => {
    const { ride } = await rides.createRide(riderId, trip);
    // An offered (not assigned) driver can't cancel.
    await expect(
      rides.cancelRide(ride.id, { id: drivers[0].userId, role: "DRIVER" }),
    ).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    await rides.acceptRide(ride.id, drivers[0].userId);
    const cancelled = await rides.cancelRide(
      ride.id,
      { id: drivers[0].userId, role: "DRIVER" },
      "Car broke down",
    );
    expect(cancelled).toMatchObject({
      status: "CANCELLED",
      cancelledBy: "DRIVER",
      cancelReason: "Car broke down",
    });
    await expect(rides.cancelRide(ride.id, { id: riderId, role: "RIDER" })).rejects.toMatchObject({
      code: "INVALID_TRANSITION",
    });
  });

  it("records NO_DRIVER immediately when nobody is nearby", async () => {
    await prisma.driverProfile.updateMany({
      where: { id: { in: drivers.map((d) => d.profileId) } },
      data: { isOnline: false },
    });
    const { ride, offeredCount } = await rides.createRide(riderId, trip);
    expect(offeredCount).toBe(0);
    expect(ride.status).toBe("NO_DRIVER");
  });

  it("does not offer rides to a driver who is already on a trip", async () => {
    const first = await rides.createRide(riderId, trip);
    await rides.acceptRide(first.ride.id, drivers[0].userId);
    const otherRider = await prisma.user.create({
      data: { name: "R2", email: `${TAG}-r2@test.dev`, phone: PHONE },
    });
    try {
      const second = await rides.createRide(otherRider.id, trip);
      expect(second.ride.offeredDriverIds).toEqual([drivers[1].profileId]);
    } finally {
      await prisma.ride.deleteMany({ where: { riderId: otherRider.id } });
      await prisma.user.delete({ where: { id: otherRider.id } });
    }
  });

  it("runs a full trip: arrived → OTP start → complete → rating → earnings", async () => {
    const { ride } = await rides.createRide(riderId, trip);
    const [me, other] = drivers;
    await rides.acceptRide(ride.id, me.userId);

    // Steps can't be skipped, and only the assigned driver can move the trip.
    await expect(rides.startRide(ride.id, me.userId, ride.otp)).rejects.toMatchObject({
      code: "INVALID_TRANSITION",
    });
    await expect(rides.completeRide(ride.id, me.userId)).rejects.toMatchObject({
      code: "INVALID_TRANSITION",
    });
    await expect(rides.markArrived(ride.id, other.userId)).rejects.toMatchObject({
      code: "NOT_FOUND",
    });

    expect((await rides.markArrived(ride.id, me.userId)).status).toBe("ARRIVED");
    const wrong = ride.otp === "0000" ? "1111" : "0000";
    await expect(rides.startRide(ride.id, me.userId, wrong)).rejects.toMatchObject({
      code: "INVALID_OTP",
    });
    const started = await rides.startRide(ride.id, me.userId, ride.otp);
    expect(started.status).toBe("STARTED");
    expect(started.startedAt).toBeInstanceOf(Date);
    // Once started, nobody can cancel.
    await expect(rides.cancelRide(ride.id, { id: riderId, role: "RIDER" })).rejects.toMatchObject({
      code: "INVALID_TRANSITION",
    });

    const done = await rides.completeRide(ride.id, me.userId);
    expect(done).toMatchObject({ status: "COMPLETED", fare: 12500 });

    const before = await prisma.driverProfile.findUniqueOrThrow({ where: { id: me.profileId } });
    await expect(
      rides.rateRide(ride.id, riderId, { score: 4, comment: "Smooth" }),
    ).resolves.toEqual({ score: 4, comment: "Smooth" });
    await expect(rides.rateRide(ride.id, riderId, { score: 5 })).rejects.toMatchObject({
      code: "CONFLICT",
    });
    const after = await prisma.driverProfile.findUniqueOrThrow({ where: { id: me.profileId } });
    expect(after.ratingCount).toBe(before.ratingCount + 1);
    expect(after.ratingAvg).toBeCloseTo(
      (before.ratingAvg * before.ratingCount + 4) / (before.ratingCount + 1),
      10,
    );

    const earnings = await rides.getEarnings(me.userId, "today");
    expect(earnings.total).toBeGreaterThanOrEqual(12500);
    expect(earnings.rideCount).toBeGreaterThanOrEqual(1);
    expect(earnings.ratingCount).toBe(after.ratingCount);
  });

  it("only lets the rider rate a completed ride", async () => {
    const { ride } = await rides.createRide(riderId, trip);
    await rides.acceptRide(ride.id, drivers[0].userId);
    await expect(rides.rateRide(ride.id, riderId, { score: 5 })).rejects.toMatchObject({
      code: "INVALID_TRANSITION",
    });
    await expect(rides.rateRide(ride.id, drivers[0].userId, { score: 5 })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });

  it("locks OTP attempts after too many wrong codes", async () => {
    const { ride } = await rides.createRide(riderId, trip);
    await rides.acceptRide(ride.id, drivers[0].userId);
    await rides.markArrived(ride.id, drivers[0].userId);
    const wrong = ride.otp === "0000" ? "1111" : "0000";
    for (let i = 0; i < 5; i++) {
      await expect(rides.startRide(ride.id, drivers[0].userId, wrong)).rejects.toMatchObject({
        code: "INVALID_OTP",
      });
    }
    // Even the right code waits now.
    await expect(rides.startRide(ride.id, drivers[0].userId, ride.otp)).rejects.toMatchObject({
      code: "RATE_LIMITED",
    });
  });

  it("database allows only one active ride per rider, even for simultaneous requests", async () => {
    const results = await Promise.allSettled([
      rides.createRide(riderId, trip),
      rides.createRide(riderId, trip),
      rides.createRide(riderId, trip),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    for (const r of results.filter((r) => r.status === "rejected") as PromiseRejectedResult[]) {
      expect(r.reason).toMatchObject({ code: "ACTIVE_RIDE_EXISTS" });
    }
    expect(
      await prisma.ride.count({
        where: { riderId, status: { in: ["REQUESTED", "ACCEPTED", "ARRIVED", "STARTED"] } },
      }),
    ).toBe(1);
  });

  it("database refuses a driver accepting two rides at the same instant", async () => {
    const other = await prisma.user.create({
      data: { name: "R3", email: `${TAG}-r3@test.dev`, phone: PHONE },
    });
    try {
      const a = await rides.createRide(riderId, trip);
      const b = await rides.createRide(other.id, trip);
      const results = await Promise.allSettled([
        rides.acceptRide(a.ride.id, drivers[0].userId),
        rides.acceptRide(b.ride.id, drivers[0].userId),
      ]);
      expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
      const lost = results.find((r) => r.status === "rejected") as PromiseRejectedResult;
      expect(lost.reason).toMatchObject({ code: "ACTIVE_RIDE_EXISTS" });
    } finally {
      await prisma.ride.deleteMany({ where: { riderId: other.id } });
      await prisma.user.delete({ where: { id: other.id } });
    }
  });

  it("refuses to book without a phone number", async () => {
    const noPhone = await prisma.user.create({
      data: { name: "No Phone", email: `${TAG}-np@test.dev` },
    });
    try {
      await expect(rides.createRide(noPhone.id, trip)).rejects.toMatchObject({
        code: "PHONE_REQUIRED",
      });
    } finally {
      await prisma.user.delete({ where: { id: noPhone.id } });
    }
  });

  it("adds the fare boost to the fare and shows it in the offer", async () => {
    const { ride } = await rides.createRide(riderId, { ...trip, boostRupees: 20 });
    expect(ride.boostAmount).toBe(2000);
    expect(ride.fare).toBe(12500 + 2000);
    const offers = await rides.listOffers(drivers[0].userId);
    expect(offers.find((o) => o.rideId === ride.id)).toMatchObject({
      fare: 14500,
      boostAmount: 2000,
    });
  });

  it("keeps a scheduled ride away from drivers until it is due", async () => {
    const later = new Date(Date.now() + 2 * 60 * 60_000);
    const { ride, offeredCount } = await rides.createRide(riderId, {
      ...trip,
      scheduledFor: later,
    });
    expect(ride.status).toBe("SCHEDULED");
    expect(offeredCount).toBe(0);
    // A scheduled ride doesn't block riding now.
    const now = await rides.createRide(riderId, trip);
    await rides.cancelRide(now.ride.id, { id: riderId, role: "RIDER" });

    let offers = await rides.listOffers(drivers[0].userId);
    expect(offers.some((o) => o.rideId === ride.id)).toBe(false);

    // Pickup is now 5 minutes away: the next offers poll dispatches it.
    await prisma.ride.update({
      where: { id: ride.id },
      data: { scheduledFor: new Date(Date.now() + 5 * 60_000) },
    });
    offers = await rides.listOffers(drivers[0].userId);
    expect(offers.some((o) => o.rideId === ride.id)).toBe(true);
    const dispatched = await prisma.ride.findUniqueOrThrow({ where: { id: ride.id } });
    expect(dispatched.status).toBe("REQUESTED");
    expect(dispatched.offeredDriverIds.length).toBe(2);
    await rides.acceptRide(ride.id, drivers[0].userId);
  });

  it("closes a scheduled ride as NO_DRIVER if nobody was online in time", async () => {
    const { ride } = await rides.createRide(riderId, {
      ...trip,
      scheduledFor: new Date(Date.now() + 2 * 60 * 60_000),
    });
    await prisma.ride.update({
      where: { id: ride.id },
      data: { scheduledFor: new Date(Date.now() - 60 * 60_000) },
    });
    await rides.dispatchDueScheduledRides();
    expect((await prisma.ride.findUniqueOrThrow({ where: { id: ride.id } })).status).toBe(
      "NO_DRIVER",
    );
  });

  it("lets the rider share their location only while waiting for pickup", async () => {
    const { ride } = await rides.createRide(riderId, trip);
    const point = { lat: 28.632, lng: 77.217 };
    await expect(rides.updateRiderLocation(ride.id, riderId, point)).rejects.toMatchObject({
      code: "INVALID_TRANSITION",
    });
    await rides.acceptRide(ride.id, drivers[0].userId);
    await rides.updateRiderLocation(ride.id, riderId, point);
    const saved = await prisma.ride.findUniqueOrThrow({ where: { id: ride.id } });
    expect(saved).toMatchObject({ riderLat: 28.632, riderLng: 77.217 });
    // Someone else can't move this rider's pin.
    await expect(
      rides.updateRiderLocation(ride.id, drivers[0].userId, point),
    ).rejects.toMatchObject({ code: "INVALID_TRANSITION" });
  });

  it("shows the rider the assigned driver's latest reviews", async () => {
    const { ride } = await rides.createRide(riderId, trip);
    expect(await rides.getDriverReviews(ride.id, riderId)).toEqual([]);
    await rides.acceptRide(ride.id, drivers[1].userId);
    await prisma.ride.update({ where: { id: ride.id }, data: { status: "COMPLETED" } });
    await rides.rateRide(ride.id, riderId, { score: 5, comment: "Smooth ride" });

    const next = await rides.createRide(riderId, trip);
    await rides.acceptRide(next.ride.id, drivers[1].userId);
    const reviews = await rides.getDriverReviews(next.ride.id, riderId);
    expect(reviews[0]).toMatchObject({ score: 5, comment: "Smooth ride", riderFirstName: "Rider" });
    await expect(rides.getDriverReviews(next.ride.id, drivers[0].userId)).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });
});
