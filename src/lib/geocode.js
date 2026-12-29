import { AppError } from "@/lib/api";
import { haversineKm } from "@/lib/haversine";
import { getEnv } from "@/lib/env";
import { createSerialThrottle, createTtlCache } from "@/lib/ttl-cache";

// Nominatim usage policy: ≤1 request/second, identifying User-Agent, cache
// results, no autocomplete. So: server-side only, cached, throttled, and the UI
// searches on submit. https://operations.osmfoundation.org/policies/nominatim/

const DAY = 24 * 60 * 60 * 1000;
const searchCache = createTtlCache({ maxEntries: 500, ttlMs: DAY });
const reverseCache = createTtlCache({ maxEntries: 1000, ttlMs: DAY });
const nearbyCache = createTtlCache({ maxEntries: 1000, ttlMs: DAY });
const throttle = createSerialThrottle(1100);

/** "India Gate, Kartavya Path, Delhi, 110001, India" → first 4 parts, no postcode/country. */
export function shortLabel(place) {
  const parts = place.display_name
    .split(",")
    .map((p) => p.trim())
    .filter((p) => p && !/^\d{5,6}$/.test(p) && p !== "India");
  const unique = parts.filter((p, i) => parts.indexOf(p) === i);
  return unique.slice(0, 4).join(", ") || place.display_name;
}

function toResult(place) {
  return { label: shortLabel(place), lat: Number(place.lat), lng: Number(place.lon) };
}

async function callNominatim(path, params, fetchFn) {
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
  return await res.json();
}

export async function searchPlaces(query, fetchFn = fetch) {
  const q = query.trim().replace(/\s+/g, " ");
  const key = q.toLowerCase();
  const cached = searchCache.get(key);
  if (cached) return cached;

  const country = getEnv().NOMINATIM_COUNTRY_CODES;
  const places = await callNominatim(
    "/search",
    { q, limit: "5", ...(country ? { countrycodes: country } : {}) },
    fetchFn,
  );
  const results = places.map(toResult);
  searchCache.set(key, results);
  return results;
}

/**
 * Pickup label from the address parts, most specific first:
 * spot name → street → colony/sector → city. e.g. "PAP Chowk, GT road, Jalandhar",
 * "Outer Circle, Connaught Place, New Delhi". `vague` = nothing finer than the city.
 */
export function addressLabel(place) {
  const a = place.address ?? {};
  const street = a.road ?? a.pedestrian ?? a.junction;
  const streetLine = street && a.house_number ? `${a.house_number}, ${street}` : street;
  const locality =
    a.neighbourhood ?? a.residential ?? a.quarter ?? a.city_block ?? a.hamlet ?? a.suburb;
  const area = a.suburb && a.suburb !== locality ? a.suburb : undefined;
  const city = a.city ?? a.town ?? a.village ?? a.county;
  const spot = place.name && place.name !== street ? place.name : undefined;

  const parts = [spot, streetLine, locality, area, city].filter(
    (p, i, all) => Boolean(p) && all.indexOf(p) === i,
  );
  if (parts.length === 0) return { label: shortLabel(place), vague: true };
  return { label: parts.join(", "), vague: !spot && !street && !locality };
}

/**
 * Name of the closest colony / sector / village within ~1 km, from OpenStreetMap
 * via Overpass. Used only when Nominatim knows nothing finer than the city
 * (common in smaller Indian cities where streets are unnamed in OSM).
 * Best effort: any error or slowness just returns null.
 */
export async function nearestLocality(lat, lng, fetchFn = fetch) {
  const key = `${lat.toFixed(3)},${lng.toFixed(3)}`; // ~110 m buckets
  const hit = nearbyCache.get(key);
  if (hit !== undefined) return hit; // null is cached too: "nothing nearby"

  const env = getEnv();
  const query = `[out:json][timeout:4];
(
  node(around:1000,${lat},${lng})[place~"^(neighbourhood|suburb|quarter|hamlet|village|locality)$"][name];
  way(around:1000,${lat},${lng})[landuse=residential][name];
);
out tags center 30;`;
  let name = null;
  try {
    const res = await fetchFn(env.OVERPASS_URL, {
      method: "POST",
      headers: {
        "User-Agent": env.NOMINATIM_USER_AGENT,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({ data: query }),
      signal: AbortSignal.timeout(4000),
    });
    if (res.ok) {
      const { elements = [] } = await res.json();
      let best = Infinity;
      for (const el of elements) {
        const pos = el.center ?? (el.lat != null && el.lon != null ? el : null);
        const label = el.tags?.["name:en"] ?? el.tags?.name;
        if (!pos || pos.lat == null || pos.lon == null || !label) continue;
        const km = haversineKm({ lat, lng }, { lat: pos.lat, lng: pos.lon });
        if (km < best) {
          best = km;
          name = label;
        }
      }
    }
  } catch {
    // Overpass is an optional nicety: fall back to the city-level label.
  }
  nearbyCache.set(key, name);
  return name;
}

export async function reverseGeocode(lat, lng, fetchFn = fetch) {
  // ~11 m precision is plenty for a pickup point and makes the cache useful.
  const rLat = Number(lat.toFixed(4));
  const rLng = Number(lng.toFixed(4));
  const key = `${rLat},${rLng}`;
  const cached = reverseCache.get(key);
  if (cached) return cached;

  // zoom 18 = building/street level; addressdetails gives the parts we label from.
  const place = await callNominatim(
    "/reverse",
    { lat: String(rLat), lon: String(rLng), zoom: "18", addressdetails: "1" },
    fetchFn,
  );
  let label;
  if (place.error) {
    // Unknown spot (e.g. middle of a field): still usable, label it by coordinates.
    label = `Pinned location (${rLat}, ${rLng})`;
  } else {
    const built = addressLabel(place);
    label = built.label;
    if (built.vague) {
      const near = await nearestLocality(rLat, rLng, fetchFn);
      if (near && !label.startsWith(near)) label = `Near ${near}, ${label}`;
    }
  }
  const result = { label, lat, lng };
  reverseCache.set(key, result);
  return result;
}
