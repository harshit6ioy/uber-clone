export function haversineKm(lat1, lon1, lat2, lon2) {
  const toRad = (d) => (d * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

/** Minimum distance (km) from a point to a polyline of [lat,lng] points (coarse, vertex based). */
export function minDistanceToPathKm(lat, lng, path) {
  let min = Infinity;
  for (const [pLat, pLng] of path) min = Math.min(min, haversineKm(lat, lng, pLat, pLng));
  return min;
}

/** Decode an encoded polyline (the format OSRM returns) into [lat,lng] pairs. */
export function decodePolyline(encoded) {
  const out = [];
  let index = 0,
    lat = 0,
    lng = 0;
  while (index < encoded.length) {
    for (const axis of ["lat", "lng"]) {
      let result = 0,
        shift = 0,
        b;
      do {
        b = encoded.charCodeAt(index++) - 63;
        result |= (b & 0x1f) << shift;
        shift += 5;
      } while (b >= 0x20);
      const delta = result & 1 ? ~(result >> 1) : result >> 1;
      if (axis === "lat") lat += delta;
      else lng += delta;
    }
    out.push([lat / 1e5, lng / 1e5]);
  }
  return out;
}
