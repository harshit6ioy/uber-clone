import { haversineKm } from "@ridex/shared";
import { prisma } from "./db";

export const FRESH_MS = 30_000;
const RADIUS_KM = 5;
export const ACTIVE = ["ACCEPTED", "ARRIVED", "STARTED"] as const;

export async function findNearbyDrivers(lat: number, lng: number, vehicleType: "BIKE" | "AUTO" | "CAR", limit = 3) {
  const busy = await prisma.ride.findMany({ where: { status: { in: [...ACTIVE] }, driverId: { not: null } }, select: { driverId: true } });
  const busyIds = busy.map((b: { driverId: string | null }) => b.driverId!);
  const drivers = await prisma.driverPresence.findMany({
    where: {
      isOnline: true, vehicleType,
      lastSeenAt: { gte: new Date(Date.now() - FRESH_MS) },
      lat: { not: null }, lng: { not: null },
      userId: { notIn: busyIds },
    },
  });
  return drivers
    .map((d: { userId: string; lat: number | null; lng: number | null }) => ({ userId: d.userId, km: haversineKm(lat, lng, d.lat!, d.lng!) }))
    .filter((x: { km: number }) => x.km <= RADIUS_KM)
    .sort((a: { km: number }, b: { km: number }) => a.km - b.km)
    .slice(0, limit);
}

/** Requests in the last 10 minutes divided by online drivers, per vehicle type. */
export async function demandRatios() {
  const since = new Date(Date.now() - 10 * 60_000);
  const out: Record<string, number> = {};
  for (const vt of ["BIKE", "AUTO", "CAR"] as const) {
    const [requests, drivers] = await Promise.all([
      prisma.ride.count({ where: { vehicleType: vt, requestedAt: { gte: since } } }),
      prisma.driverPresence.count({ where: { vehicleType: vt, isOnline: true, lastSeenAt: { gte: new Date(Date.now() - FRESH_MS) } } }),
    ]);
    out[vt] = requests / Math.max(drivers, 1);
  }
  return out;
}
