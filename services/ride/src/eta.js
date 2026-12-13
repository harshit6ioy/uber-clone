import { computeRoute, haversineKm } from "@ridex/shared";

// "Driver arrives in 5 min": time from the driver's live position to the pickup (before the trip)
// or to the drop-off (during the trip).
//   - One OSRM routing call per ride every CACHE_MS, no matter how often the screen polls.
//   - OSRM has no live traffic, so this is a free-flow estimate. If OSRM is down we fall back to a
//     straight-line guess (distance x 1.35 at 25 km/h) so the screen still shows something sensible.
const CACHE_MS = 5_000; // at most one routing call per ride every 5 seconds...
const MOVED_M = 200; // ...unless the driver has moved this far, then refresh after MIN_MS
const MIN_MS = 2_000;
const STALE_MS = 60_000; // driver GPS older than this is flagged, so the UI can say "location not updating"
const FALLBACK_KMH = 25;
const ROAD_FACTOR = 1.35;

const cache = new Map(); // rideId -> { at, key, value, from }

export function estimateFallback(from, to) {
  const km = haversineKm(from.lat, from.lng, to.lat, to.lng) * ROAD_FACTOR;
  return { distanceM: Math.round(km * 1000), durationSec: Math.round((km / FALLBACK_KMH) * 3600), source: "estimate" };
}

/** Returns null when there is nothing to show. `presence` is the driver's DriverPresence row. */
export async function driverEta(ride, presence, now = Date.now()) {
  if (!presence || presence.lat == null || presence.lng == null) return null;
  if (!["ACCEPTED", "ARRIVED", "STARTED"].includes(ride.status)) return null;

  const to = ride.status === "STARTED" ? "drop" : "pickup";
  const target =
    to === "drop" ? { lat: ride.dropLat, lng: ride.dropLng } : { lat: ride.pickupLat, lng: ride.pickupLng };
  const from = { lat: presence.lat, lng: presence.lng };
  const stale = !presence.lastSeenAt || now - new Date(presence.lastSeenAt).getTime() > STALE_MS;

  if (ride.status === "ARRIVED") return { minutes: 0, distanceM: 0, to, source: "arrived", stale };

  const key = `${ride.status}`;
  const hit = cache.get(ride.id);
  const age = hit ? now - hit.at : Infinity;
  const movedM = hit ? haversineKm(hit.from.lat, hit.from.lng, from.lat, from.lng) * 1000 : Infinity;
  let value;
  if (hit && hit.key === key && age < CACHE_MS && !(age >= MIN_MS && movedM > MOVED_M)) {
    value = hit.value;
  } else {
    value = await computeRoute(from, target)
      .then((r) => ({ distanceM: r.distanceM, durationSec: r.durationSec, source: "route" }))
      .catch(() => estimateFallback(from, target));
    cache.set(ride.id, { at: now, key, value, from });
    if (cache.size > 500) for (const [id, v] of cache) if (now - v.at > 60_000) cache.delete(id);
  }
  return {
    minutes: Math.max(1, Math.ceil(value.durationSec / 60)),
    distanceM: value.distanceM,
    to,
    source: value.source,
    stale,
  };
}
