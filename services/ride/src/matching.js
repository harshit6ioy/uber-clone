import { haversineKm } from "@ridex/shared";
import { db } from "./db.js";

export const FRESH_MS = 30_000;
const RADIUS_KM = 5;

export const ACTIVE = ["ACCEPTED", "ARRIVED", "STARTED"];

/** Online, recently seen, not on another ride, same vehicle type, within 5 km. Closest first. */
export async function findNearbyDrivers(lat, lng, vehicleType, limit = 3) {
  const drivers = await db.rows(
    `SELECT p."userId", p."lat", p."lng"
       FROM "DriverPresence" p
      WHERE p."isOnline" = true
        AND p."vehicleType" = $1
        AND p."lastSeenAt" >= $2
        AND p."lat" IS NOT NULL AND p."lng" IS NOT NULL
        AND NOT EXISTS (SELECT 1 FROM "Ride" r WHERE r."driverId" = p."userId" AND r."status" = ANY($3))`,
    [vehicleType, new Date(Date.now() - FRESH_MS), ACTIVE],
  );
  return drivers
    .map((d) => ({ userId: d.userId, km: haversineKm(lat, lng, d.lat, d.lng) }))
    .filter((x) => x.km <= RADIUS_KM)
    .sort((a, b) => a.km - b.km)
    .slice(0, limit);
}

/** Requests in the last 10 minutes divided by online drivers, per vehicle type. */
export async function demandRatios() {
  const since = new Date(Date.now() - 10 * 60_000);
  const fresh = new Date(Date.now() - FRESH_MS);
  const out = {};
  for (const vt of ["BIKE", "AUTO", "CAR"]) {
    const [{ n: requests }, { n: drivers }] = await Promise.all([
      db.one(`SELECT COUNT(*) AS n FROM "Ride" WHERE "vehicleType" = $1 AND "requestedAt" >= $2`, [vt, since]),
      db.one(
        `SELECT COUNT(*) AS n FROM "DriverPresence" WHERE "vehicleType" = $1 AND "isOnline" = true AND "lastSeenAt" >= $2`,
        [vt, fresh],
      ),
    ]);
    out[vt] = requests / Math.max(drivers, 1);
  }
  return out;
}
