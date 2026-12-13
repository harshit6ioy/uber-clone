"use client";
import dynamic from "next/dynamic";

const LeafletMap = dynamic(() => import("./LeafletMap"), {
  ssr: false,
  loading: () => <div className="flex h-full items-center justify-center text-sm text-neutral-500">Loading map...</div>,
});

/**
 * Props: center {lat,lng}, pickup, drop, driver ({lat,lng} or null), polyline (encoded), height, onMapClick({lat,lng}).
 * Leaflet + OpenStreetMap tiles: no API key needed.
 */
export default function MapShell({ height = 360, ...rest }) {
  return (
    <div style={{ height }} className="overflow-hidden rounded-xl border">
      <LeafletMap {...rest} />
    </div>
  );
}
