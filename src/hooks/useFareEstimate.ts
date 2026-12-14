"use client";

import { useQuery } from "@tanstack/react-query";
import { apiFetch } from "@/lib/api-client";
import type { FareEstimate } from "@/lib/fare-estimate";
import type { LatLng } from "@/lib/haversine";

/** Fetches route + fares whenever both points are set. */
export function useFareEstimate(pickup: LatLng | null, drop: LatLng | null) {
  return useQuery({
    queryKey: ["fare-estimate", pickup?.lat, pickup?.lng, drop?.lat, drop?.lng],
    enabled: Boolean(pickup && drop),
    queryFn: () =>
      apiFetch<FareEstimate>("/api/fare/estimate", {
        method: "POST",
        body: JSON.stringify({ pickup, drop }),
      }),
  });
}
