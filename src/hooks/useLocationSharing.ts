"use client";

import { useEffect, useRef, useState } from "react";
import { apiFetch } from "@/lib/api-client";
import { LOCATION_INTERVAL_MS } from "@/lib/constants";
import type { LatLng } from "@/lib/haversine";
import { shouldSend } from "@/lib/throttle";

/**
 * While `enabled`, watches the browser GPS and saves the latest position every ~5 s,
 * even when the driver is standing still (so lastSeenAt never goes stale).
 * Phase 6 switches the transport to Socket.IO; this REST call stays as fallback.
 * Testing tip: Chrome DevTools → More tools → Sensors → Location.
 */
export function useLocationSharing(enabled: boolean) {
  const [position, setPosition] = useState<LatLng | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [lastSentAt, setLastSentAt] = useState<number | null>(null);
  const latest = useRef<LatLng | null>(null);
  const lastSent = useRef<number | null>(null);

  useEffect(() => {
    if (!enabled || !("geolocation" in navigator)) return;

    const send = () => {
      const point = latest.current;
      const now = Date.now();
      if (!point || !shouldSend(lastSent.current, now, LOCATION_INTERVAL_MS - 250)) return;
      lastSent.current = now;
      apiFetch("/api/driver/location", { method: "PATCH", body: JSON.stringify(point) })
        .then(() => setLastSentAt(now))
        .catch(() => setError("Couldn't save your location. Retrying…"));
    };

    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        latest.current = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        setPosition(latest.current);
        setError(null);
        send(); // first fix goes out immediately, later ones are throttled
      },
      (err) =>
        setError(
          err.code === err.PERMISSION_DENIED
            ? "Location permission is blocked. Allow it to receive rides."
            : "Waiting for GPS signal…",
        ),
      { enableHighAccuracy: true, maximumAge: 2000, timeout: 15_000 },
    );
    const timer = setInterval(send, LOCATION_INTERVAL_MS);

    return () => {
      navigator.geolocation.clearWatch(watchId);
      clearInterval(timer);
      lastSent.current = null;
    };
  }, [enabled]);

  const unsupported = enabled && typeof navigator !== "undefined" && !("geolocation" in navigator);
  return {
    position,
    error: unsupported ? "This browser can't share location." : error,
    lastSentAt,
  };
}
