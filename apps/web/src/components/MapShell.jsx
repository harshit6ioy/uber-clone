"use client";
import dynamic from "next/dynamic";

const LeafletMap = dynamic(() => import("./LeafletMap"), {
  ssr: false,
  loading: () => <div className="flex h-full items-center justify-center text-sm text-mute">Loading map…</div>,
});

/**
 * Props: center {lat,lng}, pickup, drop, driver ({lat,lng} or null), polyline (encoded), height, onMapClick({lat,lng}).
 * Leaflet + OpenStreetMap tiles: no API key needed. `height` can be a number (px) or any CSS length.
 */
export default function MapShell({ height = 360, className = "", ...rest }) {
  return (
    <div style={{ height }} className={`overflow-hidden rounded-2xl border border-line bg-ink-2 ${className}`}>
      <LeafletMap {...rest} />
    </div>
  );
}
