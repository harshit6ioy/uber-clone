"use client";
// Loaded only in the browser (see MapShell): Leaflet touches `window` when imported.
import { useEffect, useMemo, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { MapContainer, Marker, Polyline, TileLayer, Tooltip, useMap, useMapEvents } from "react-leaflet";
import { decodePolyline } from "@/lib/geo";

// Map styles. All free and key-less. Each one is just a different tile server drawing the same OpenStreetMap-based world.
//  - light:     OpenStreetMap's public tiles (light use only: https://operations.osmfoundation.org/policies/tiles/).
//               Set NEXT_PUBLIC_TILE_URL to use your own tile server instead.
//  - dark:      CARTO "Dark Matter" basemap (free for non-commercial use, attribution required).
//  - satellite: Esri World Imagery + a labels layer on top (roads and place names), free for light/dev use.
// For production traffic, use your own tile server or a provider whose terms allow it.
const OSM_ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';
const STYLES = {
  dark: {
    label: "Dark",
    url: "https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png",
    subdomains: "abcd",
    maxZoom: 20,
    attribution: `${OSM_ATTRIBUTION} &copy; <a href="https://carto.com/attributions">CARTO</a>`,
    route: "#22d3ee",
  },
  light: {
    label: "Light",
    url: process.env.NEXT_PUBLIC_TILE_URL || "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
    subdomains: "abc",
    maxZoom: 19,
    attribution: OSM_ATTRIBUTION,
    route: "#111111",
  },
  satellite: {
    label: "Satellite",
    url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
    labelsUrl:
      "https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}",
    subdomains: "abc", // unused by these URLs, but Leaflet needs a value (undefined breaks it)
    maxZoom: 19,
    attribution: "Tiles &copy; Esri &mdash; Esri, Maxar, Earthstar Geographics, and the GIS User Community",
    route: "#fbbf24",
  },
};
const STORAGE_KEY = "ridex.mapStyle";

function initialStyle() {
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved && STYLES[saved]) return saved;
  } catch {
    /* storage can be blocked: just use the default */
  }
  return "dark";
}

// Emoji pins avoid Leaflet's default marker images, which bundlers tend to break.
const pin = (emoji) =>
  L.divIcon({
    html: `<span style="font-size:26px;line-height:1;filter:drop-shadow(0 0 3px rgba(0,0,0,.9)) drop-shadow(0 0 2px rgba(255,255,255,.7))">${emoji}</span>`,
    className: "",
    iconSize: [28, 28],
    iconAnchor: [14, 26],
  });
const ICONS = { pickup: pin("🟢"), drop: pin("🔴"), driver: pin("🚗") };

/**
 * Keep the route in view, and make sure the driver's car is visible too.
 * - The route fit only runs when the route/points change (NOT on every re-render, or it would fight the user zooming).
 * - The car: fit once when it first appears, then again only if it drives out of the visible map.
 */
function FitView({ path, pickup, drop, driver }) {
  const map = useMap();
  const driverSeen = useRef(false);

  const fitAll = (withDriver) => {
    const pts = path.length > 1 ? [...path] : [pickup, drop].filter(Boolean).map((p) => [p.lat, p.lng]);
    if (withDriver && driver) pts.push([driver.lat, driver.lng]);
    if (pts.length > 1) map.fitBounds(L.latLngBounds(pts), { padding: [50, 50], maxZoom: 16 });
    else if (pts.length === 1) map.setView(pts[0], 15);
  };

  useEffect(() => {
    fitAll(driverSeen.current);
  }, [map, path, pickup?.lat, pickup?.lng, drop?.lat, drop?.lng]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!driver) return;
    const inView = map.getBounds().contains([driver.lat, driver.lng]);
    if (!driverSeen.current || !inView) {
      driverSeen.current = true;
      fitAll(true);
    }
  }, [map, driver?.lat, driver?.lng]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}

function ClickHandler({ onMapClick }) {
  useMapEvents({ click: (e) => onMapClick?.({ lat: e.latlng.lat, lng: e.latlng.lng }) });
  return null;
}

export default function LeafletMap({ center, pickup, drop, driver, driverLabel, polyline, onMapClick }) {
  const path = useMemo(() => (polyline ? decodePolyline(polyline) : []), [polyline]); // stable between renders
  const [styleKey, setStyleKey] = useState(initialStyle);
  const style = STYLES[styleKey];
  function choose(k) {
    setStyleKey(k);
    try {
      window.localStorage.setItem(STORAGE_KEY, k);
    } catch {
      /* ignore */
    }
  }
  return (
    <div style={{ position: "relative", height: "100%", width: "100%" }}>
      <MapContainer
        center={[center.lat, center.lng]}
        zoom={13}
        style={{ height: "100%", width: "100%", background: "#1b1b1f" }}
        scrollWheelZoom
      >
        {/* key= makes Leaflet swap the layer (and its attribution) when the style changes */}
        <TileLayer
          key={styleKey}
          url={style.url}
          attribution={style.attribution}
          maxZoom={style.maxZoom}
          subdomains={style.subdomains}
        />
        {style.labelsUrl && (
          <TileLayer key={`${styleKey}-labels`} url={style.labelsUrl} maxZoom={style.maxZoom} subdomains="abc" />
        )}
        {path.length > 1 && (
          <>
            <Polyline positions={path} pathOptions={{ color: "#000", weight: 9, opacity: 0.35 }} />
            <Polyline positions={path} pathOptions={{ color: style.route, weight: 5 }} />
          </>
        )}
        {pickup && <Marker position={[pickup.lat, pickup.lng]} icon={ICONS.pickup} />}
        {drop && <Marker position={[drop.lat, drop.lng]} icon={ICONS.drop} />}
        {driver && (
          <Marker position={[driver.lat, driver.lng]} icon={ICONS.driver} zIndexOffset={1000}>
            {driverLabel && (
              <Tooltip permanent direction="top" offset={[0, -22]} className="eta-tip">
                {driverLabel}
              </Tooltip>
            )}
          </Marker>
        )}
        <FitView path={path} pickup={pickup} drop={drop} driver={driver} />
        <ClickHandler onMapClick={onMapClick} />
      </MapContainer>
      <div
        style={{ position: "absolute", top: 10, right: 10, zIndex: 1000, display: "flex", gap: 4 }}
        role="group"
        aria-label="Map style"
      >
        {Object.entries(STYLES).map(([k, v]) => (
          <button
            key={k}
            type="button"
            onClick={() => choose(k)}
            aria-pressed={k === styleKey}
            style={{
              padding: "4px 10px",
              fontSize: 12,
              fontWeight: 600,
              borderRadius: 8,
              border: "1px solid rgba(255,255,255,.35)",
              cursor: "pointer",
              color: k === styleKey ? "#111" : "#fff",
              background: k === styleKey ? "#fff" : "rgba(20,20,24,.78)",
              backdropFilter: "blur(4px)",
            }}
          >
            {v.label}
          </button>
        ))}
      </div>
    </div>
  );
}
