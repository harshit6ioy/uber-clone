import { AppError } from "./errors.js";
import { getEnv } from "./env.js";

// [lng, lat]

/** OSRM wants "lng,lat" (not lat,lng). Converting here only avoids a classic bug. */
export function buildRouteUrl(base, from, to) {
  const coords = `${from.lng},${from.lat};${to.lng},${to.lat}`;
  return `${base.replace(/\/$/, "")}/route/v1/driving/${coords}?overview=full&geometries=geojson`;
}

export function parseRoute(body) {
  const route = body.routes?.[0];
  if (body.code !== "Ok" || !route) {
    throw new AppError("UPSTREAM_ERROR", "No road route found between these places");
  }
  return {
    distanceKm: Math.round(route.distance / 100) / 10, // metres → km, 1 decimal
    durationMin: Math.max(1, Math.ceil(route.duration / 60)),
    geometry: route.geometry,
  };
}

/** Driving route from the public OSRM server (car profile is the only one it offers). */
export async function getRoute(from, to, fetchFn = fetch) {
  const env = getEnv();
  let res;
  try {
    res = await fetchFn(buildRouteUrl(env.OSRM_URL, from, to), {
      headers: { "User-Agent": env.NOMINATIM_USER_AGENT },
      signal: AbortSignal.timeout(5000),
    });
  } catch {
    throw new AppError("UPSTREAM_ERROR", "Route service is not responding. Try again.");
  }
  if (!res.ok && res.status !== 400) {
    throw new AppError("UPSTREAM_ERROR", "Route service is not responding. Try again.");
  }
  return parseRoute(await res.json());
}
