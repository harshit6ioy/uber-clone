import { AppError } from "@/lib/api";
import { getEnv } from "@/lib/env";
import type { LatLng } from "@/lib/haversine";

export type RouteGeometry = { type: "LineString"; coordinates: [number, number][] }; // [lng, lat]

export type Route = { distanceKm: number; durationMin: number; geometry: RouteGeometry };

type OsrmResponse = {
  code: string;
  message?: string;
  routes?: { distance: number; duration: number; geometry: RouteGeometry }[];
};

/** OSRM wants "lng,lat" (not lat,lng). Converting here only avoids a classic bug. */
export function buildRouteUrl(base: string, from: LatLng, to: LatLng): string {
  const coords = `${from.lng},${from.lat};${to.lng},${to.lat}`;
  return `${base.replace(/\/$/, "")}/route/v1/driving/${coords}?overview=full&geometries=geojson`;
}

export function parseRoute(body: OsrmResponse): Route {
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
export async function getRoute(
  from: LatLng,
  to: LatLng,
  fetchFn: typeof fetch = fetch,
): Promise<Route> {
  const env = getEnv();
  let res: Response;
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
  return parseRoute((await res.json()) as OsrmResponse);
}
