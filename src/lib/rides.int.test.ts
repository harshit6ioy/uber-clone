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
    riderId = (await prisma.user.create({ data: { name: "Rider", email: `${TAG}-r@test.dev` } }))
      .id;
    drivers.push(await makeDriver(1), await makeDriver(2));
  });

  beforeEach(async () => {
    // Start each test with no active rides for our test users.
    await prisma.ride.updateMany({
      where: { riderId, status: { in: ["REQUESTED", "ACCEPTED", "ARRIVED", "STARTED"] } },
      data: { status: "CANCELLED" },
    });
    await prisma.driverProfile.updateMany({
      where: { id: { in: drivers.map((d) => d.profileId) } },
      data: { lastSeenAt: new Date(), isOnline: true },
    });
  });

  afterAll(async () => {
    const ids = [riderId, ...drivers.map((d) => d.userId)];
    await prisma.ride.deleteMany({ where: { riderId } });
    await prisma.driverProfile.deleteMany({ where: { userId: { in: ids } } });
    await prisma.user.deleteMany({ where: { id: { in: ids } } });
    await prisma.$disconnect();
  });

  it("offers the ride to nearby drivers with a server-side fare", async () => {
    const { ride, offeredCount } = await rides.createRide(riderId, {
      pickup,
      drop,
      vehicleType: "CAR",
    });
    expect(offeredCount).toBe(2);
    expect(ride.status).toBe("REQUESTED");
    expect(ride.fare).toBe(12500); // 5000 + 1400×4.7 + 150×6 = 12480 paise → rounded up to ₹125
    expect(ride.otp).toMatch(/^\d{4}$/);
  });

  it("lets exactly one of two racing drivers accept", async () => {
    const { ride } = await rides.createRide(riderId, { pickup, drop, vehicleType: "CAR" });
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
    await rides.createRide(riderId, { pickup, drop, vehicleType: "CAR" });
    await expect(
      rides.createRide(riderId, { pickup, drop, vehicleType: "CAR" }),
    ).rejects.toMatchObject({
      code: "ACTIVE_RIDE_EXISTS",
    });
  });

  it("becomes NO_DRIVER once every offered driver rejects", async () => {
    const { ride } = await rides.createRide(riderId, { pickup, drop, vehicleType: "CAR" });
    await rides.rejectRide(ride.id, drivers[0].userId);
    expect((await prisma.ride.findUnique({ where: { id: ride.id } }))?.status).toBe("REQUESTED");
    await rides.rejectRide(ride.id, drivers[1].userId);
    const after = await prisma.ride.findUnique({ where: { id: ride.id } });
    expect(after?.status).toBe("NO_DRIVER");
    expect(after?.cancelledBy).toBe("SYSTEM");
  });

  it("expires stale requests lazily and blocks late accepts", async () => {
    const { ride } = await rides.createRide(riderId, { pickup, drop, vehicleType: "CAR" });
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
    const { ride } = await rides.createRide(riderId, { pickup, drop, vehicleType: "CAR" });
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
    const { ride, offeredCount } = await rides.createRide(riderId, {
      pickup,
      drop,
      vehicleType: "CAR",
    });
    expect(offeredCount).toBe(0);
    expect(ride.status).toBe("NO_DRIVER");
  });

  it("does not offer rides to a driver who is already on a trip", async () => {
    const first = await rides.createRide(riderId, { pickup, drop, vehicleType: "CAR" });
    await rides.acceptRide(first.ride.id, drivers[0].userId);
    const otherRider = await prisma.user.create({
      data: { name: "R2", email: `${TAG}-r2@test.dev` },
    });
    try {
      const second = await rides.createRide(otherRider.id, { pickup, drop, vehicleType: "CAR" });
      expect(second.ride.offeredDriverIds).toEqual([drivers[1].profileId]);
    } finally {
      await prisma.ride.deleteMany({ where: { riderId: otherRider.id } });
      await prisma.user.delete({ where: { id: otherRider.id } });
    }
  });
});
