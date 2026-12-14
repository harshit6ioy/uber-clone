"use client";

import dynamic from "next/dynamic";
import { useLayoutEffect, useState } from "react";
import type { MapViewProps } from "./MapView";

// Leaflet touches `window`, so the map only renders in the browser.
const MapView = dynamic(() => import("./MapView"), {
  ssr: false,
  loading: () => <MapPlaceholder />,
});

function MapPlaceholder() {
  return <div className="h-full w-full animate-pulse bg-zinc-200" />;
}

/**
 * Next 16 keeps visited pages alive (hidden with React <Activity>) and re-runs
 * their effects when you come back. Leaflet can't be re-attached to a map it
 * already tore down, so we unmount the map when the page is hidden and build a
 * fresh one when it's shown again (pattern from Next's "Preserving UI state" guide).
 */
export function LazyMap(props: MapViewProps) {
  const [visible, setVisible] = useState(false);
  useLayoutEffect(() => {
    // Intentional: this effect mirrors Activity visibility into state (see comment above).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setVisible(true);
    return () => setVisible(false);
  }, []);
  return visible ? <MapView {...props} /> : <MapPlaceholder />;
}
