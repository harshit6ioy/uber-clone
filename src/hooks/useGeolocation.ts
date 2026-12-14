"use client";

import { useCallback, useState } from "react";
import type { LatLng } from "@/lib/haversine";

/** One-shot "use my current location" helper. */
export function useGeolocation() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const locate = useCallback(
    () =>
      new Promise<LatLng | null>((resolve) => {
        if (!("geolocation" in navigator)) {
          setError("Your browser can't share location.");
          return resolve(null);
        }
        setLoading(true);
        setError(null);
        navigator.geolocation.getCurrentPosition(
          (pos) => {
            setLoading(false);
            resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude });
          },
          (err) => {
            setLoading(false);
            setError(
              err.code === err.PERMISSION_DENIED
                ? "Location permission denied."
                : "Couldn't get your location.",
            );
            resolve(null);
          },
          { enableHighAccuracy: true, timeout: 10_000 },
        );
      }),
    [],
  );

  return { locate, loading, error };
}
