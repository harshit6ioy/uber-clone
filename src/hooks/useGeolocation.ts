"use client";

import { useCallback, useState } from "react";
import type { LatLng } from "@/lib/haversine";

export type Located = LatLng & { accuracyM: number };

// The first fix is often a rough Wi-Fi/cell guess; better ones follow within
// seconds (especially on phones). So we listen briefly and keep the best.
const WATCH_MS = 6_000;
const GOOD_ENOUGH_M = 30; // stop early once a reading is this precise

/** One-shot "use my current location": best reading from a few seconds of GPS. */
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

        let best: Located | null = null;
        let done = false;
        const finish = (lastError?: GeolocationPositionError) => {
          if (done) return;
          done = true;
          navigator.geolocation.clearWatch(watchId);
          clearTimeout(timer);
          setLoading(false);
          if (!best && lastError) {
            setError(
              lastError.code === lastError.PERMISSION_DENIED
                ? "Location permission denied."
                : "Couldn't get your location.",
            );
          } else if (!best) {
            setError("Couldn't get your location.");
          }
          resolve(best);
        };

        const watchId = navigator.geolocation.watchPosition(
          (pos) => {
            // accuracy = radius in metres (~95% confidence); smaller is better.
            if (!best || pos.coords.accuracy < best.accuracyM) {
              best = {
                lat: pos.coords.latitude,
                lng: pos.coords.longitude,
                accuracyM: pos.coords.accuracy,
              };
            }
            if (best.accuracyM <= GOOD_ENOUGH_M) finish();
          },
          (err) => {
            // Permission denied won't change; other errors may be followed by a fix.
            if (err.code === err.PERMISSION_DENIED) finish(err);
          },
          { enableHighAccuracy: true, timeout: WATCH_MS, maximumAge: 0 },
        );
        const timer = setTimeout(() => finish(), WATCH_MS);
      }),
    [],
  );

  return { locate, loading, error };
}
