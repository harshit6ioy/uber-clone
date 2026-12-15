import type { VehicleType } from "@/generated/prisma/enums";
import { ACTIVE_RIDE_STATUSES, DRIVER_STALE_MS, MATCH_RADIUS_KM } from "@/lib/constants";
import { haversineKm, type LatLng } from "@/lib/haversine";
import { prisma } from "@/lib/prisma";

// How we find nearby drivers, in two steps:
//   1. Database: a cheap "box" filter on lat/lng (uses an index) plus the rules
//      online + approved + active + seen in the last 30 s + not on a trip.
//   2. Code: the exact Haversine distance for those few drivers, keep the ones
//      within 5 km, nearest first.
// Step 1 throws away almost everyone fast; step 2 is exact. No PostGIS needed.

export type CandidateDriver = {
  id: string;
  userId: string;
  vehicleType: VehicleType;
  lat: number | null;
  lng: number | null;
};

export type RankedDriver<T extends CandidateDriver = CandidateDriver> = T & {
  lat: number;
  lng: number;
  distanceKm: number;
};

/** ~0.05° latitude ≈ 5.5 km: a cheap box filter before the exact Haversine check. */
export function boundingBox(center: LatLng, radiusKm: number) {
  const dLat = radiusKm / 111;
  const dLng = radiusKm / (111 * Math.cos((center.lat * Math.PI) / 180));
  return {
    minLat: center.lat - dLat,
    maxLat: center.lat + dLat,
    minLng: center.lng - dLng,
    maxLng: center.lng + dLng,
  };
}

/** Pure step: keep drivers within the radius, nearest first. */
export function rankByDistance<T extends CandidateDriver>(
  pickup: LatLng,
  drivers: T[],
  radiusKm = MATCH_RADIUS_KM,
): RankedDriver<T>[] {
  return drivers
    .filter((d): d is T & { lat: number; lng: number } => d.lat !== null && d.lng !== null)
    .map((d) => ({ ...d, distanceKm: haversineKm(pickup, d) }))
    .filter((d) => d.distanceKm <= radiusKm)
    .sort((a, b) => a.distanceKm - b.distanceKm);
}

/**
 * DB step: online, approved, active, recently seen drivers who are not on a trip,
 * inside the bounding box. (Phase 5 uses this to send ride offers.)
 */
export async function findCandidateDrivers(
  pickup: LatLng,
  vehicleType?: VehicleType,
  now = new Date(),
) {
  const box = boundingBox(pickup, MATCH_RADIUS_KM);
  return prisma.driverProfile.findMany({
    where: {
      isOnline: true,
      status: "APPROVED",
      ...(vehicleType ? { vehicleType } : {}),
      lastSeenAt: { gte: new Date(now.getTime() - DRIVER_STALE_MS) },
      lat: { gte: box.minLat, lte: box.maxLat },
      lng: { gte: box.minLng, lte: box.maxLng },
      user: { isActive: true },
      rides: { none: { status: { in: [...ACTIVE_RIDE_STATUSES] } } },
    },
    // Ratings ride along so the booking screen can show "nearby drivers ★4.6".
    select: {
      id: true,
      userId: true,
      vehicleType: true,
      lat: true,
      lng: true,
      ratingAvg: true,
      ratingCount: true,
    },
  });
}

export async function findNearbyDrivers(pickup: LatLng, vehicleType?: VehicleType) {
  return rankByDistance(pickup, await findCandidateDrivers(pickup, vehicleType));
}
