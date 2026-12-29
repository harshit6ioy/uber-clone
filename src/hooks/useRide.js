"use client";

import { useQuery } from "@tanstack/react-query";
import { apiFetch } from "@/lib/api-client";
import { ACTIVE_RIDE_POLL_MS, SCHEDULED_POLL_MS, SEARCH_POLL_MS } from "@/lib/constants";

export const rideKey = (id) => ["ride", id];

/**
 * One ride, polled fast while searching and slower during the trip.
 * Its shape is toRideDTO() in src/lib/ride-dto.js, with dates as ISO strings.
 */
export function useRide(id) {
  return useQuery({
    queryKey: rideKey(id),
    queryFn: () => apiFetch(`/api/rides/${id}`).then((d) => d.ride),
    refetchInterval: (q) => {
      const status = q.state.data?.status;
      if (status === "REQUESTED") return SEARCH_POLL_MS;
      if (status === "SCHEDULED") return SCHEDULED_POLL_MS; // waiting for its pickup time
      if (status === "ACCEPTED" || status === "ARRIVED" || status === "STARTED")
        return ACTIVE_RIDE_POLL_MS;
      return false; // finished rides don't change
    },
  });
}
