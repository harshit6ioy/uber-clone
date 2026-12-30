"use client";

import { useQuery } from "@tanstack/react-query";
import { apiFetch } from "@/lib/api-client";

/** Fetches route + fares whenever both points are set. */
export function useFareEstimate(pickup, drop) {
  return useQuery({
    queryKey: ["fare-estimate", pickup?.lat, pickup?.lng, drop?.lat, drop?.lng],
    enabled: Boolean(pickup && drop),
    queryFn: () =>
      apiFetch("/api/fare/estimate", {
        method: "POST",
        body: JSON.stringify({ pickup, drop }),
      }),
  });
}
