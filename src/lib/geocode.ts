import { AppError } from "@/lib/api";
import { getEnv } from "@/lib/env";
import { createSerialThrottle, createTtlCache } from "@/lib/ttl-cache";

// Nominatim usage policy: ≤1 request/second, identifying User-Agent, cache
// results, no autocomplete. So: server-side only, cached, throttled, and the UI
// searches on submit. https://operations.osmfoundation.org/policies/nominatim/

export type GeoResult = { label: string; lat: number; lng: number };

type NominatimPlace = { display_name: string; name?: string; lat: string; lon: string };

const DAY = 24 * 60 * 60 * 1000;
const searchCache = createTtlCache<GeoResult[]>({ maxEntries: 500, ttlMs: DAY });
const reverseCache = createTtlCache<GeoResult>({ maxEntries: 1000, ttlMs: DAY });
const throttle = createSerialThrottle(1100);

/** "India Gate, Kartavya Path, Delhi, 110001, India" → first 4 parts, no postcode/country. */
export function shortLabel(place: NominatimPlace): string {
  const parts = place.display_name
    .split(",")
    .map((p) => p.trim())
    .filter((p) => p && !/^\d{5,6}$/.test(p) && p !== "India");
  const unique = parts.filter((p, i) => parts.indexOf(p) === i);
  return unique.slice(0, 4).join(", ") || place.display_name;
}

function toResult(place: NominatimPlace): GeoResult {
  return { label: shortLabel(place), lat: Number(place.lat), lng: Number(place.lon) };
}

async function callNominatim<T>(
  path: string,
  params: Record<string, string>,
  fetchFn: typeof fetch,
) {
  const env = getEnv();
  const url = new URL(path, env.NOMINATIM_URL);
  for (const [k, v] of Object.entries({ format: "jsonv2", ...params })) url.searchParams.set(k, v);
  const res = await throttle(() =>
    fetchFn(url, {
      headers: { "User-Agent": env.NOMINATIM_USER_AGENT, "Accept-Language": "en" },
      signal: AbortSignal.timeout(6000),
    }),
  ).catch(() => {
    throw new AppError("UPSTREAM_ERROR", "Address search is not responding. Try again.");
  });
  if (!res.ok)
    throw new AppError("UPSTREAM_ERROR", "Address search is busy. Try again in a moment.");
  return (await res.json()) as T;
}

export async function searchPlaces(
  query: string,
  fetchFn: typeof fetch = fetch,
): Promise<GeoResult[]> {
  const q = query.trim().replace(/\s+/g, " ");
  const key = q.toLowerCase();
  const cached = searchCache.get(key);
  if (cached) return cached;

  const country = getEnv().NOMINATIM_COUNTRY_CODES;
  const places = await callNominatim<NominatimPlace[]>(
    "/search",
    { q, limit: "5", ...(country ? { countrycodes: country } : {}) },
    fetchFn,
  );
  const results = places.map(toResult);
  searchCache.set(key, results);
  return results;
}

export async function reverseGeocode(
  lat: number,
  lng: number,
  fetchFn: typeof fetch = fetch,
): Promise<GeoResult> {
  // ~11 m precision is plenty for a pickup point and makes the cache useful.
  const rLat = Number(lat.toFixed(4));
  const rLng = Number(lng.toFixed(4));
  const key = `${rLat},${rLng}`;
  const cached = reverseCache.get(key);
  if (cached) return cached;

  const place = await callNominatim<NominatimPlace & { error?: string }>(
    "/reverse",
    { lat: String(rLat), lon: String(rLng), zoom: "18" },
    fetchFn,
  );
  // Unknown spot (e.g. middle of a field): still usable, label it by coordinates.
  const result: GeoResult = place.error
    ? { label: `Pinned location (${rLat}, ${rLng})`, lat, lng }
    : { label: shortLabel(place), lat, lng };
  reverseCache.set(key, result);
  return result;
}
