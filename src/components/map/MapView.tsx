"use client";

import "leaflet/dist/leaflet.css";
import L from "leaflet";
import { useEffect, useMemo } from "react";
import { MapContainer, Marker, Polyline, TileLayer, useMap, useMapEvents } from "react-leaflet";
import type { LatLng } from "@/lib/haversine";
import { DEFAULT_CENTER, geoJsonToLatLngs, TILE_ATTRIBUTION, TILE_URL } from "@/lib/map-config";
import type { RouteGeometry } from "@/lib/osrm";

// Custom HTML markers avoid Leaflet's default-icon image paths, which break with bundlers.
// Colours come from the theme's CSS variables, so pins match the rest of the UI.
// Pickup is round and drop is square, so they differ by shape as well as colour.
function pin(colorVar: string, letter: string, shape: "rounded-full" | "rounded-md") {
  return L.divIcon({
    className: "",
    html: `<div style="background:var(${colorVar})" class="flex h-8 w-8 -translate-y-1/2 items-center justify-center ${shape} border-[3px] border-white text-xs font-bold text-white shadow-lg">${letter}</div>`,
    iconSize: [32, 32],
    iconAnchor: [16, 16],
  });
}
const PICKUP_ICON = pin("--pickup", "P", "rounded-full");
const DROP_ICON = pin("--drop", "D", "rounded-md");
const DRIVER_ICON = L.divIcon({
  className: "",
  html: `<div class="flex h-10 w-10 items-center justify-center rounded-full border-[3px] border-[#16140f] bg-brand text-lg shadow-lg">🚘</div>`,
  iconSize: [40, 40],
  iconAnchor: [20, 20],
});

// The rider waiting for pickup: a blue "you are here" dot.
const RIDER_ICON = L.divIcon({
  className: "",
  html: `<div style="background:var(--info)" class="h-5 w-5 rounded-full border-[3px] border-white shadow-lg ring-4 ring-[color:var(--info-soft)]"></div>`,
  iconSize: [20, 20],
  iconAnchor: [10, 10],
});

// Route = dark casing under a yellow line, like a highlighted road. Readable on
// both the light map and the inverted dark map.
const ROUTE_CASING = { color: "#16140f", weight: 9, opacity: 0.55 };
const ROUTE_LINE = { color: "#ffc21a", weight: 5, opacity: 1 };

export type MapViewProps = {
  pickup?: LatLng | null;
  drop?: LatLng | null;
  driver?: LatLng | null;
  /** The rider's live position while they wait for pickup. */
  rider?: LatLng | null;
  route?: RouteGeometry | null;
  onMapClick?: (point: LatLng) => void;
  /** When set, the pickup and drop pins can be dragged to fine-tune them. */
  onPinDrag?: (pin: "pickup" | "drop", point: LatLng) => void;
  className?: string;
};

function dragEnd(cb: (p: LatLng) => void): L.LeafletEventHandlerFnMap {
  return {
    dragend: (e) => {
      const { lat, lng } = (e.target as L.Marker).getLatLng();
      cb({ lat, lng });
    },
  };
}

function ClickHandler({ onMapClick }: { onMapClick?: (p: LatLng) => void }) {
  useMapEvents({ click: (e) => onMapClick?.({ lat: e.latlng.lat, lng: e.latlng.lng }) });
  return null;
}

/** Keeps pickup, drop and the route in view whenever they change. */
function FitToContent({ points }: { points: [number, number][] }) {
  const map = useMap();
  const key = JSON.stringify(points);
  useEffect(() => {
    const fit = (animate: boolean) => {
      if (points.length === 1) {
        map.setView(points[0], Math.max(map.getZoom(), 15), { animate });
      } else if (points.length > 1) {
        map.fitBounds(L.latLngBounds(points), { padding: [48, 48], animate });
      }
    };
    fit(true);
    // Phones rotate and layouts change: Leaflet must re-measure its container.
    const observer = new ResizeObserver(() => {
      map.invalidateSize();
      fit(false);
    });
    observer.observe(map.getContainer());
    return () => observer.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- key captures the points
  }, [key, map]);
  return null;
}

export default function MapView({
  pickup,
  drop,
  driver,
  rider,
  route,
  onMapClick,
  onPinDrag,
  className = "",
}: MapViewProps) {
  const line = useMemo(() => (route ? geoJsonToLatLngs(route.coordinates) : null), [route]);
  const points = useMemo(() => {
    const pts: [number, number][] = line ? [...line] : [];
    if (pickup) pts.push([pickup.lat, pickup.lng]);
    if (drop) pts.push([drop.lat, drop.lng]);
    if (driver && !pickup && !drop) pts.push([driver.lat, driver.lng]); // follow the driver when alone
    return pts;
  }, [line, pickup, drop, driver]);

  return (
    <MapContainer
      center={[DEFAULT_CENTER.lat, DEFAULT_CENTER.lng]}
      zoom={13}
      className={`h-full w-full ${className}`}
      zoomControl={false}
    >
      <TileLayer url={TILE_URL} attribution={TILE_ATTRIBUTION} maxZoom={19} />
      {line && <Polyline positions={line} pathOptions={ROUTE_CASING} />}
      {line && <Polyline positions={line} pathOptions={ROUTE_LINE} />}
      {pickup && (
        <Marker
          position={[pickup.lat, pickup.lng]}
          icon={PICKUP_ICON}
          draggable={Boolean(onPinDrag)}
          eventHandlers={onPinDrag ? dragEnd((p) => onPinDrag("pickup", p)) : undefined}
          title={onPinDrag ? "Drag to move pickup" : undefined}
        />
      )}
      {drop && (
        <Marker
          position={[drop.lat, drop.lng]}
          icon={DROP_ICON}
          draggable={Boolean(onPinDrag)}
          eventHandlers={onPinDrag ? dragEnd((p) => onPinDrag("drop", p)) : undefined}
          title={onPinDrag ? "Drag to move drop" : undefined}
        />
      )}
      {rider && <Marker position={[rider.lat, rider.lng]} icon={RIDER_ICON} title="Rider" />}
      {driver && <Marker position={[driver.lat, driver.lng]} icon={DRIVER_ICON} />}
      <ClickHandler onMapClick={onMapClick} />
      <FitToContent points={points} />
    </MapContainer>
  );
}
