"use client";

import { useEffect, useRef, useState } from "react";
import { apiFetch } from "@/lib/api-client";
import { LOCATION_INTERVAL_MS } from "@/lib/constants";
import type { LatLng } from "@/lib/haversine";

/**
 * While the rider waits for pickup, sends their GPS position to the server
 * every ~5 s. The server saves it on the ride and tells the driver over the
 * socket, so the driver can see exactly where the rider is standing.
 * Plain REST (not a socket emit) on purpose: every change goes through the API.
 */
export function useRiderLocationSharing(rideId: string, enabled: boolean) {
  const [position, setPosition] = useState<LatLng | null>(null);
  const [error, setError] = useState<string | null>(null);
  const latest = useRef<LatLng | null>(null);

  useEffect(() => {
    if (!enabled || !("geolocation" in navigator)) return;

    const send = () => {
      if (!latest.current) return;
      apiFetch(`/api/rides/${rideId}/rider-location`, {
        method: "PATCH",
        body: JSON.stringify(latest.current),
      }).catch(() => undefined); // the next tick tries again; the ride page still works
    };

    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        const first = latest.current === null;
        latest.current = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        setPosition(latest.current);
        setError(null);
        if (first) send(); // share right away, then on the timer
      },
      (err) =>
        setError(
          err.code === err.PERMISSION_DENIED
            ? "Allow location so your driver can find you."
            : "Waiting for GPS signal…",
        ),
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 15_000 },
    );
    const timer = setInterval(send, LOCATION_INTERVAL_MS);

    return () => {
      navigator.geolocation.clearWatch(watchId);
      clearInterval(timer);
      latest.current = null;
    };
  }, [enabled, rideId]);

  return { position: enabled ? position : null, error: enabled ? error : null };
}
