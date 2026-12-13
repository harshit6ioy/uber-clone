"use client";
// Loaded only in the browser (see MapShell): Leaflet touches `window` when imported.
import { useEffect } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { MapContainer, Marker, Polyline, TileLayer, useMap, useMapEvents } from "react-leaflet";
import { decodePolyline } from "@/lib/geo";

// OpenStreetMap's public tile server: free, but for light use only (https://operations.osmfoundation.org/policies/tiles/).
// For heavy traffic, point NEXT_PUBLIC_TILE_URL at your own tile server or a provider that allows it.
const TILE_URL = process.env.NEXT_PUBLIC_TILE_URL || "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';

// Emoji pins avoid Leaflet's default marker images, which bundlers tend to break.
const pin = (emoji) =>
  L.divIcon({
    html: `<span style="font-size:26px;line-height:1">${emoji}</span>`,
    className: "",
    iconSize: [28, 28],
    iconAnchor: [14, 26],
  });
const ICONS = { pickup: pin("🟢"), drop: pin("🔴"), driver: pin("🚗") };

/** Keep the route (or the two points) in view. */
function FitView({ path, pickup, drop }) {
  const map = useMap();
  useEffect(() => {
    if (path.length > 1) map.fitBounds(L.latLngBounds(path), { padding: [40, 40] });
    else if (pickup && drop)
      map.fitBounds(L.latLngBounds([pickup, drop].map((p) => [p.lat, p.lng])), { padding: [60, 60] });
    else if (pickup || drop) map.setView([(pickup ?? drop).lat, (pickup ?? drop).lng], 15);
  }, [map, path, pickup?.lat, pickup?.lng, drop?.lat, drop?.lng]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}

function ClickHandler({ onMapClick }) {
  useMapEvents({ click: (e) => onMapClick?.({ lat: e.latlng.lat, lng: e.latlng.lng }) });
  return null;
}

export default function LeafletMap({ center, pickup, drop, driver, polyline, onMapClick }) {
  const path = polyline ? decodePolyline(polyline) : [];
  return (
    <MapContainer center={[center.lat, center.lng]} zoom={13} style={{ height: "100%", width: "100%" }} scrollWheelZoom>
      <TileLayer url={TILE_URL} attribution={ATTRIBUTION} maxZoom={19} />
      {path.length > 1 && <Polyline positions={path} pathOptions={{ color: "#111", weight: 5 }} />}
      {pickup && <Marker position={[pickup.lat, pickup.lng]} icon={ICONS.pickup} />}
      {drop && <Marker position={[drop.lat, drop.lng]} icon={ICONS.drop} />}
      {driver && <Marker position={[driver.lat, driver.lng]} icon={ICONS.driver} zIndexOffset={1000} />}
      <FitView path={path} pickup={pickup} drop={drop} />
      <ClickHandler onMapClick={onMapClick} />
    </MapContainer>
  );
}
