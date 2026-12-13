import { prisma } from "./prisma";
import { haversineKm } from "./geo";
import type { VehicleType } from "@prisma/client";

const FRESH_MS = 30_000;
const RADIUS_KM = 5;

export async function findNearbyDrivers(lat: number, lng: number, vehicleType: VehicleType, limit = 3) {
  const drivers = await prisma.driverProfile.findMany({
    where: {
      status: "APPROVED",
      isOnline: true,
      vehicleType,
      lastSeenAt: { gte: new Date(Date.now() - FRESH_MS) },
      lat: { not: null },
      lng: { not: null },
      rides: { none: { status: { in: ["ACCEPTED", "ARRIVED", "STARTED"] } } },
    },
  });
  return drivers
    .map((d) => ({ driver: d, km: haversineKm(lat, lng, d.lat!, d.lng!) }))
    .filter((x) => x.km <= RADIUS_KM)
    .sort((a, b) => a.km - b.km)
    .slice(0, limit);
}

/** Demand ratio over the last 10 minutes: ride requests / online drivers. */
export async function demandRatio(vehicleType: VehicleType) {
  const since = new Date(Date.now() - 10 * 60_000);
  const [requests, drivers] = await Promise.all([
    prisma.ride.count({ where: { vehicleType, requestedAt: { gte: since } } }),
    prisma.driverProfile.count({
      where: { vehicleType, isOnline: true, status: "APPROVED", lastSeenAt: { gte: new Date(Date.now() - FRESH_MS) } },
    }),
  ]);
  return requests / Math.max(drivers, 1);
}
