import type { LatLng } from "@/lib/haversine";

/** Map start point from NEXT_PUBLIC_DEFAULT_CENTER="lat,lng" (defaults to New Delhi). */
export function parseCenter(raw: string | undefined): LatLng {
  const [lat, lng] = (raw ?? "").split(",").map(Number);
  if (Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180) {
    return { lat, lng };
  }
  return { lat: 28.6139, lng: 77.209 };
}

export const DEFAULT_CENTER = parseCenter(process.env.NEXT_PUBLIC_DEFAULT_CENTER);

export const TILE_URL = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
export const TILE_ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';

/** OSRM/GeoJSON uses [lng, lat]; Leaflet uses [lat, lng]. */
export function geoJsonToLatLngs(coords: [number, number][]): [number, number][] {
  return coords.map(([lng, lat]) => [lat, lng]);
}
