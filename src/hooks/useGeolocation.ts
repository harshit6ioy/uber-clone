"use client";

import { useCallback, useState } from "react";
import type { LatLng } from "@/lib/haversine";

export type Located = LatLng & { accuracyM: number };

/** One-shot "use my current location" helper. */
export function useGeolocation() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const locate = useCallback(
    () =>
      new Promise<Located | null>((resolve) => {
        if (!("geolocation" in navigator)) {
          setError("Your browser can't share location.");
          return resolve(null);
        }
        setLoading(true);
        setError(null);
        navigator.geolocation.getCurrentPosition(
          (pos) => {
            setLoading(false);
            resolve({
              lat: pos.coords.latitude,
              lng: pos.coords.longitude,
              accuracyM: pos.coords.accuracy, // radius in metres, ~95% confidence
            });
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
          { enableHighAccuracy: true, timeout: 10_000, maximumAge: 0 },
        );
      }),
    [],
  );

  return { locate, loading, error };
}
