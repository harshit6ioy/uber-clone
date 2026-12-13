/**
 * Route, distance and duration from OSRM (Open Source Routing Machine, built on OpenStreetMap data). Free, no API key.
 *
 * - Default is the public demo server, which is for light use only. For real traffic, self-host OSRM
 *   and set OSRM_URL (see README).
 * - OSRM has NO live traffic. The duration is a free-flow estimate from road speeds.
 * - geometries=polyline gives the standard encoded polyline (precision 5) that our map code decodes.
 */
const baseUrl = () => (process.env.OSRM_URL ?? "https://router.project-osrm.org").replace(/\/+$/, "");

/** Turn an OSRM /route response into the shape the pricing code uses. Exported for tests. */
export function parseOsrm(json) {
  if (json?.code !== "Ok" || !json.routes?.length) {
    const reason =
      json?.code === "NoRoute"
        ? "No drivable route between these points"
        : (json?.message ?? json?.code ?? "unknown error");
    throw new Error(`OSRM: ${reason}`);
  }
  const r = json.routes[0];
  const durationSec = Math.max(1, Math.round(r.duration));
  return {
    distanceM: Math.round(r.distance),
    durationSec,
    // No traffic data, so "with traffic" and "without" are the same number. Surge then comes from demand only.
    staticDurationSec: durationSec,
    polyline: r.geometry ?? "",
  };
}

/** One routing call per fare quote, never on a timer. */
export async function computeRoute(from, to) {
  const coords = `${from.lng},${from.lat};${to.lng},${to.lat}`;
  const res = await fetch(
    `${baseUrl()}/route/v1/driving/${coords}?overview=full&geometries=polyline&alternatives=false&steps=false`,
    {
      headers: { "User-Agent": process.env.OSRM_USER_AGENT ?? "RideX-demo/0.1" },
      signal: AbortSignal.timeout(10_000),
    },
  );
  const json = await res.json().catch(() => null);
  if (!res.ok && !json) throw new Error(`OSRM ${res.status}`);
  return parseOsrm(json);
}
