"use client";
import { APIProvider, Map, AdvancedMarker, Pin, useMap } from "@vis.gl/react-google-maps";
import { useEffect } from "react";
import { decodePolyline } from "@/lib/geo";

const KEY = process.env.NEXT_PUBLIC_GOOGLE_MAPS_KEY ?? "";

function RouteLine({ encoded }) {
  const map = useMap();
  useEffect(() => {
    if (!map || !encoded) return;
    const path = decodePolyline(encoded).map(([lat, lng]) => ({ lat, lng }));
    const line = new google.maps.Polyline({ path, strokeColor: "#111", strokeWeight: 4, map });
    const b = new google.maps.LatLngBounds();
    path.forEach((p) => b.extend(p));
    map.fitBounds(b, 60);
    return () => line.setMap(null);
  }, [map, encoded]);
  return null;
}

export default function MapShell(props) {
  if (!KEY)
    return <div className="card text-sm text-red-600">Set NEXT_PUBLIC_GOOGLE_MAPS_KEY in .env to show the map.</div>;
  return (
    <APIProvider apiKey={KEY} libraries={["places"]}>
      <div style={{ height: props.height ?? 360 }} className="overflow-hidden rounded-xl border">
        <Map
          defaultCenter={props.center}
          defaultZoom={13}
          mapId="DEMO_MAP_ID"
          gestureHandling="greedy"
          disableDefaultUI
        >
          {props.pickup && (
            <AdvancedMarker position={props.pickup}>
              <Pin background="#16a34a" glyphColor="#fff" />
            </AdvancedMarker>
          )}
          {props.drop && (
            <AdvancedMarker position={props.drop}>
              <Pin background="#dc2626" glyphColor="#fff" />
            </AdvancedMarker>
          )}
          {props.driver && (
            <AdvancedMarker position={props.driver}>
              <span className="text-2xl">🚗</span>
            </AdvancedMarker>
          )}
          {props.polyline && <RouteLine encoded={props.polyline} />}
        </Map>
      </div>
    </APIProvider>
  );
}
