/**
 * Address search and reverse geocoding with Nominatim (OpenStreetMap). Free, no API key.
 *
 * Nominatim's usage policy (https://operations.osmfoundation.org/policies/nominatim/) requires:
 *   - at most 1 request per second          -> every upstream call goes through one queue
 *   - an identifying User-Agent             -> NOMINATIM_USER_AGENT (put a real contact in it)
 *   - no search-as-you-type autocomplete    -> the UI only searches when the user presses Search/Enter
 *   - cache results                         -> in-memory cache, 1 hour
 * For production traffic, self-host Nominatim or use a provider that allows it, and set NOMINATIM_URL.
 */
const baseUrl = () => (process.env.NOMINATIM_URL ?? "https://nominatim.openstreetmap.org").replace(/\/+$/, "");
const MIN_GAP_MS = Number(process.env.NOMINATIM_MIN_GAP_MS ?? 1100);
const CACHE_TTL_MS = 60 * 60_000;
const CACHE_MAX = 500;
const MAX_QUEUE = 8;

const cache = new Map(); // key -> { at, value }
let chain = Promise.resolve();
let queued = 0;
let lastCall = 0;

export class GeoBusyError extends Error {}

/** Run `fn` after all earlier jobs, leaving at least MIN_GAP_MS between upstream calls. */
function schedule(fn) {
  if (queued >= MAX_QUEUE) throw new GeoBusyError("Search is busy, please try again in a few seconds");
  queued++;
  const job = chain.then(async () => {
    const wait = lastCall + MIN_GAP_MS - Date.now();
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    lastCall = Date.now();
    return fn();
  });
  chain = job.catch(() => {}).finally(() => queued--);
  return job;
}

async function nominatim(path, params) {
  const qs = new URLSearchParams({ format: "jsonv2", ...params });
  if (process.env.NOMINATIM_EMAIL) qs.set("email", process.env.NOMINATIM_EMAIL);
  const key = `${path}?${qs}`;

  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_TTL_MS) return hit.value;

  const value = await schedule(async () => {
    const res = await fetch(`${baseUrl()}${path}?${qs}`, {
      headers: {
        "User-Agent": process.env.NOMINATIM_USER_AGENT ?? "RideX-demo/0.1 (set NOMINATIM_USER_AGENT with a contact)",
        "Accept-Language": process.env.NOMINATIM_LANG ?? "en",
      },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) throw new Error(`Nominatim ${res.status}`);
    return res.json();
  });

  if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value); // drop the oldest entry
  cache.set(key, { at: Date.now(), value });
  return value;
}

const toPlace = (r) => ({ lat: Number(r.lat), lng: Number(r.lon), address: r.display_name });

export async function searchPlaces(q) {
  const params = { q, limit: "5" };
  if (process.env.NOMINATIM_COUNTRY_CODES) params.countrycodes = process.env.NOMINATIM_COUNTRY_CODES; // e.g. "in"
  const rows = await nominatim("/search", params);
  return rows.map(toPlace).filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lng));
}

export async function reversePlace(lat, lng) {
  // Round to ~11 m so nearby clicks share a cache entry.
  const r = await nominatim("/reverse", { lat: lat.toFixed(4), lon: lng.toFixed(4) });
  if (!r || r.error) return null;
  return toPlace(r);
}

export const _resetForTests = () => {
  cache.clear();
  lastCall = 0;
};
