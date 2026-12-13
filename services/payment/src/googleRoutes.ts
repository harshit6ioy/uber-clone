export interface RouteInfo {
  distanceM: number;
  durationSec: number;       // traffic-aware
  staticDurationSec: number; // without traffic
  polyline: string;
}

const parseSeconds = (s?: string) => (s ? parseInt(s.replace("s", ""), 10) : 0);

/** Google Routes API (server key). One call per quote, never on a timer. */
export async function computeRoute(
  from: { lat: number; lng: number },
  to: { lat: number; lng: number },
): Promise<RouteInfo> {
  const key = process.env.GOOGLE_MAPS_SERVER_KEY;
  if (!key) throw new Error("GOOGLE_MAPS_SERVER_KEY is not set");

  const res = await fetch("https://routes.googleapis.com/directions/v2:computeRoutes", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Goog-Api-Key": key,
      "X-Goog-FieldMask":
        "routes.distanceMeters,routes.duration,routes.staticDuration,routes.polyline.encodedPolyline",
    },
    body: JSON.stringify({
      origin: { location: { latLng: { latitude: from.lat, longitude: from.lng } } },
      destination: { location: { latLng: { latitude: to.lat, longitude: to.lng } } },
      travelMode: "DRIVE",
      routingPreference: "TRAFFIC_AWARE",
    }),
  });
  if (!res.ok) throw new Error(`Routes API ${res.status}: ${await res.text()}`);
  const json: any = await res.json();
  const r = json.routes?.[0];
  if (!r) throw new Error("No route found");
  return {
    distanceM: r.distanceMeters,
    durationSec: parseSeconds(r.duration),
    staticDurationSec: parseSeconds(r.staticDuration) || parseSeconds(r.duration),
    polyline: r.polyline?.encodedPolyline ?? "",
  };
}
