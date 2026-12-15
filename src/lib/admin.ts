import type { Prisma } from "@/generated/prisma/client";
import type { RideStatus, Role, VehicleType } from "@/generated/prisma/enums";
import { AppError } from "@/lib/api";
import { ACTIVE_RIDE_STATUSES, RIDER_ACTIVE_STATUSES } from "@/lib/constants";
import { rangeStart } from "@/lib/earnings";
import { prisma } from "@/lib/prisma";
import { rideInclude } from "@/lib/ride-dto";
import { expireStaleRequests } from "@/lib/rides";
import { dailySeries } from "@/lib/stats";
import type { PricingInput } from "@/lib/fare";

// Admin reads and writes. Plain count/groupBy queries: fine for a portfolio-sized
// database; at real scale these would come from a reporting table or cache.

const ALL_STATUSES: RideStatus[] = [
  "SCHEDULED",
  "REQUESTED",
  "ACCEPTED",
  "ARRIVED",
  "STARTED",
  "COMPLETED",
  "CANCELLED",
  "NO_DRIVER",
];

export async function getStats(now = new Date()) {
  await expireStaleRequests();
  const today = rangeStart("today", now)!;
  const weekStart = rangeStart("week", now)!;

  // Run all the counts in parallel; each one is a simple query.
  const [
    riders,
    drivers,
    pending,
    approved,
    online,
    allTimeByStatus,
    todayByStatus,
    completedTodayTotals,
    ridesThisWeek,
  ] = await Promise.all([
    prisma.user.count({ where: { role: "RIDER" } }),
    prisma.user.count({ where: { role: "DRIVER" } }),
    prisma.driverProfile.count({ where: { status: "PENDING" } }),
    prisma.driverProfile.count({ where: { status: "APPROVED" } }),
    prisma.driverProfile.count({ where: { status: "APPROVED", isOnline: true } }),
    prisma.ride.groupBy({ by: ["status"], _count: { _all: true } }),
    prisma.ride.groupBy({
      by: ["status"],
      where: { requestedAt: { gte: today } },
      _count: { _all: true },
    }),
    prisma.ride.aggregate({
      where: { status: "COMPLETED", completedAt: { gte: today } },
      _sum: { fare: true },
      _count: { _all: true },
    }),
    prisma.ride.findMany({
      where: {
        OR: [{ requestedAt: { gte: weekStart } }, { completedAt: { gte: weekStart } }],
      },
      select: { status: true, fare: true, requestedAt: true, completedAt: true },
    }),
  ]);

  // Start every status at 0 so the chart shows statuses that have no rides yet.
  const ridesByStatus = Object.fromEntries(ALL_STATUSES.map((s) => [s, 0])) as Record<
    RideStatus,
    number
  >;
  for (const g of allTimeByStatus) ridesByStatus[g.status] = g._count._all;
  const todayCount = (s: RideStatus) => todayByStatus.find((g) => g.status === s)?._count._all ?? 0;

  return {
    users: { riders, drivers },
    drivers: { pending, approved, online },
    rides: {
      today: todayByStatus.reduce((n, g) => n + g._count._all, 0),
      completedToday: completedTodayTotals._count._all,
      cancelledToday: todayCount("CANCELLED") + todayCount("NO_DRIVER"),
      active: RIDER_ACTIVE_STATUSES.reduce((n, s) => n + ridesByStatus[s], 0),
    },
    revenueToday: completedTodayTotals._sum.fare ?? 0,
    ridesByStatus,
    last7Days: dailySeries(ridesThisWeek, 7, now),
  };
}

export async function listUsers(opts: { role?: Role; q?: string; page: number; limit: number }) {
  const where: Prisma.UserWhereInput = {
    ...(opts.role ? { role: opts.role } : {}),
    ...(opts.q
      ? {
          OR: [
            { name: { contains: opts.q, mode: "insensitive" } },
            { email: { contains: opts.q, mode: "insensitive" } },
            { phone: { contains: opts.q } },
          ],
        }
      : {}),
  };
  const [rows, total] = await Promise.all([
    prisma.user.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (opts.page - 1) * opts.limit,
      take: opts.limit,
      select: {
        id: true,
        name: true,
        email: true,
        phone: true,
        role: true,
        isActive: true,
        createdAt: true,
        _count: { select: { ridesAsRider: true } },
        driver: { select: { status: true, isOnline: true, _count: { select: { rides: true } } } },
      },
    }),
    prisma.user.count({ where }),
  ]);
  const items = rows.map(({ _count, driver, ...u }) => ({
    ...u,
    driverStatus: driver?.status ?? null,
    isOnline: driver?.isOnline ?? false,
    rideCount: u.role === "DRIVER" ? (driver?._count.rides ?? 0) : _count.ridesAsRider,
  }));
  return { items, total };
}

export async function setUserActive(adminId: string, userId: string, isActive: boolean) {
  if (adminId === userId) throw new AppError("FORBIDDEN", "You can't deactivate yourself");
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, role: true, driver: { select: { id: true } } },
  });
  if (!user) throw new AppError("NOT_FOUND", "User not found");

  if (!isActive) {
    // Don't strand someone mid-trip: the ride has to finish or be cancelled first.
    const busy = await prisma.ride.count({
      where: {
        OR: [
          { riderId: userId, status: { in: [...RIDER_ACTIVE_STATUSES] } },
          ...(user.driver
            ? [{ driverId: user.driver.id, status: { in: [...ACTIVE_RIDE_STATUSES] } }]
            : []),
        ],
      },
    });
    if (busy > 0) throw new AppError("CONFLICT", "This user has a ride in progress");
  }

  await prisma.$transaction([
    prisma.user.update({ where: { id: userId }, data: { isActive } }),
    // A deactivated driver must stop getting offers right away.
    ...(user.driver && !isActive
      ? [prisma.driverProfile.update({ where: { id: user.driver.id }, data: { isOnline: false } })]
      : []),
  ]);
  return { id: userId, isActive };
}

export async function listAllRides(opts: {
  status?: RideStatus | "ACTIVE";
  page: number;
  limit: number;
}) {
  await expireStaleRequests();
  // "ACTIVE" is a shortcut filter meaning "any status where the ride is still going".
  let where: Prisma.RideWhereInput = {};
  if (opts.status === "ACTIVE") where = { status: { in: [...RIDER_ACTIVE_STATUSES] } };
  else if (opts.status) where = { status: opts.status };
  const [items, total] = await Promise.all([
    prisma.ride.findMany({
      where,
      orderBy: { requestedAt: "desc" },
      skip: (opts.page - 1) * opts.limit,
      take: opts.limit,
      include: rideInclude,
    }),
    prisma.ride.count({ where }),
  ]);
  return { items, total };
}

export async function updatePricing(vehicleType: VehicleType, rule: PricingInput) {
  return prisma.pricingRule.update({
    where: { vehicleType },
    data: rule,
    select: {
      vehicleType: true,
      baseFare: true,
      perKm: true,
      perMin: true,
      minFare: true,
      updatedAt: true,
    },
  });
}
