// Integration tests against a real Postgres database (they run in CI).
// Locally: RUN_DB_TESTS=1 DATABASE_URL=... npx vitest run src/lib/admin.int.test.ts
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/realtime", () => ({ emitToRooms: vi.fn(async () => undefined) }));

const runDb = process.env.RUN_DB_TESTS === "1";
const { prisma } = await import("@/lib/prisma");
const admin = await import("@/lib/admin");

const TAG = `atest-${Date.now()}`;
const ids: Record<"admin" | "rider" | "driver", string> = { admin: "", rider: "", driver: "" };
let profileId = "";

describe.skipIf(!runDb)("admin (database)", () => {
  beforeAll(async () => {
    ids.admin = (
      await prisma.user.create({
        data: { name: "Ada Admin", email: `${TAG}-a@test.dev`, role: "ADMIN" },
      })
    ).id;
    ids.rider = (
      await prisma.user.create({ data: { name: `Zed ${TAG}`, email: `${TAG}-r@test.dev` } })
    ).id;
    const d = await prisma.user.create({
      data: {
        name: "Dan Driver",
        email: `${TAG}-d@test.dev`,
        role: "DRIVER",
        driver: {
          create: {
            status: "APPROVED",
            isOnline: true,
            vehicleType: "CAR",
            vehicleNo: `AT${Date.now() % 1e6}`,
            vehicleName: "Test Car",
          },
        },
      },
      include: { driver: true },
    });
    ids.driver = d.id;
    profileId = d.driver!.id;
  });

  afterAll(async () => {
    await prisma.ride.deleteMany({ where: { riderId: ids.rider } });
    await prisma.driverProfile.deleteMany({ where: { id: profileId } });
    await prisma.user.deleteMany({ where: { id: { in: Object.values(ids) } } });
    await prisma.$disconnect();
  });

  const rideData = (status: "STARTED" | "COMPLETED") => ({
    riderId: ids.rider,
    driverId: profileId,
    status,
    vehicleType: "CAR" as const,
    pickupLat: 28.63,
    pickupLng: 77.21,
    pickupAddress: "A",
    dropLat: 28.61,
    dropLng: 77.22,
    dropAddress: "B",
    distanceKm: 4.7,
    durationMin: 6,
    fare: 12500,
    otp: "1234",
    completedAt: status === "COMPLETED" ? new Date() : null,
  });

  it("searches users by name or email, case-insensitive", async () => {
    const { items, total } = await admin.listUsers({ q: TAG.toUpperCase(), page: 1, limit: 20 });
    expect(total).toBe(3); // all three test emails contain the tag
    const byRole = await admin.listUsers({ q: TAG, role: "DRIVER", page: 1, limit: 20 });
    expect(byRole.items.map((u) => u.id)).toEqual([ids.driver]);
    expect(byRole.items[0]).toMatchObject({ driverStatus: "APPROVED", isOnline: true });
    expect(items.every((u) => !("password" in u))).toBe(true);
  });

  it("refuses to deactivate yourself or someone mid-ride", async () => {
    await expect(admin.setUserActive(ids.admin, ids.admin, false)).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    const ride = await prisma.ride.create({ data: rideData("STARTED") });
    await expect(admin.setUserActive(ids.admin, ids.driver, false)).rejects.toMatchObject({
      code: "CONFLICT",
    });
    await expect(admin.setUserActive(ids.admin, ids.rider, false)).rejects.toMatchObject({
      code: "CONFLICT",
    });
    const active = await admin.listAllRides({ status: "ACTIVE", page: 1, limit: 50 });
    expect(active.items.some((r) => r.id === ride.id)).toBe(true);
    await prisma.ride.update({
      where: { id: ride.id },
      data: { status: "COMPLETED", completedAt: new Date() },
    });
  });

  it("deactivating a driver forces them offline, and it can be undone", async () => {
    await admin.setUserActive(ids.admin, ids.driver, false);
    const off = await prisma.user.findUniqueOrThrow({
      where: { id: ids.driver },
      include: { driver: true },
    });
    expect(off.isActive).toBe(false);
    expect(off.driver?.isOnline).toBe(false);
    await admin.setUserActive(ids.admin, ids.driver, true);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: ids.driver } })).isActive).toBe(
      true,
    );
  });

  it("counts today's completed rides and revenue", async () => {
    const before = await admin.getStats();
    await prisma.ride.create({ data: rideData("COMPLETED") });
    const after = await admin.getStats();
    // >= because the rides tests may complete rides in parallel on the same database.
    expect(after.rides.completedToday).toBeGreaterThanOrEqual(before.rides.completedToday + 1);
    expect(after.revenueToday).toBeGreaterThanOrEqual(before.revenueToday + 12500);
    expect(after.ridesByStatus.COMPLETED).toBeGreaterThanOrEqual(
      before.ridesByStatus.COMPLETED + 1,
    );
    expect(after.last7Days).toHaveLength(7);
    expect(after.last7Days.at(-1)!.revenue).toBe(after.revenueToday);
  });
});
