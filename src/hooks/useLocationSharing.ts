"use client";

import { useEffect, useRef, useState } from "react";
import { useSocket } from "@/hooks/useSocket";
import { apiFetch } from "@/lib/api-client";
import { LOCATION_INTERVAL_MS, SOCKET_LOCATION_INTERVAL_MS } from "@/lib/constants";
import type { LatLng } from "@/lib/haversine";
import { shouldSend } from "@/lib/throttle";

/**
 * While `enabled`, watches the browser GPS and sends the latest position:
 * over Socket.IO every ~2 s when connected (relayed live to the rider when
 * `rideId` is set), otherwise over REST every ~5 s. Keeps sending while the
 * driver stands still so lastSeenAt never goes stale.
 * Testing tip: Chrome DevTools → More tools → Sensors → Location.
 */
export function useLocationSharing(enabled: boolean, rideId?: string) {
  const { socket, connected } = useSocket();
  const [position, setPosition] = useState<LatLng | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [lastSentAt, setLastSentAt] = useState<number | null>(null);
  const latest = useRef<LatLng | null>(null);
  const lastSent = useRef<number | null>(null);

  useEffect(() => {
    if (!enabled || !("geolocation" in navigator)) return;
    const live = Boolean(socket && connected);
    const interval = live ? SOCKET_LOCATION_INTERVAL_MS : LOCATION_INTERVAL_MS;

    const send = () => {
      const point = latest.current;
      const now = Date.now();
      if (!point || !shouldSend(lastSent.current, now, interval - 250)) return;
      lastSent.current = now;
      if (live && socket) {
        socket.emit("driver:location", { ...point, ...(rideId ? { rideId } : {}) });
        setLastSentAt(now);
        return;
      }
      apiFetch("/api/driver/location", { method: "PATCH", body: JSON.stringify(point) })
        .then(() => setLastSentAt(now))
        .catch(() => setError("Couldn't save your location. Retrying…"));
    };

    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        latest.current = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        setPosition(latest.current);
        setError(null);
        send();
      },
      (err) =>
        setError(
          err.code === err.PERMISSION_DENIED
            ? "Location permission is blocked. Allow it to receive rides."
            : "Waiting for GPS signal…",
        ),
      { enableHighAccuracy: true, maximumAge: 2000, timeout: 15_000 },
    );
    const timer = setInterval(send, interval);

    return () => {
      navigator.geolocation.clearWatch(watchId);
      clearInterval(timer);
      lastSent.current = null;
    };
  }, [enabled, socket, connected, rideId]);

  const unsupported = enabled && typeof navigator !== "undefined" && !("geolocation" in navigator);
  return {
    position,
    error: unsupported ? "This browser can't share location." : error,
    lastSentAt,
    live: Boolean(socket && connected),
  };
}
