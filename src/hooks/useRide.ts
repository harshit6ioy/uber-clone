"use client";

import { useQuery } from "@tanstack/react-query";
import { apiFetch } from "@/lib/api-client";
import { ACTIVE_RIDE_POLL_MS, SCHEDULED_POLL_MS, SEARCH_POLL_MS } from "@/lib/constants";
import type { RideDTO } from "@/lib/ride-dto";

// Dates arrive as ISO strings over JSON.
export type RideView = Omit<
  RideDTO,
  | "requestedAt"
  | "acceptedAt"
  | "arrivedAt"
  | "startedAt"
  | "completedAt"
  | "cancelledAt"
  | "offerExpiresAt"
  | "scheduledFor"
  | "rider"
> & {
  rider: Omit<RideDTO["rider"], "location"> & {
    location: { lat: number; lng: number; at: string | null } | null;
  };
  scheduledFor: string | null;
  requestedAt: string;
  acceptedAt: string | null;
  arrivedAt: string | null;
  startedAt: string | null;
  completedAt: string | null;
  cancelledAt: string | null;
  offerExpiresAt?: string;
};

export const rideKey = (id: string) => ["ride", id] as const;

/** One ride, polled fast while searching and slower during the trip. */
export function useRide(id: string) {
  return useQuery({
    queryKey: rideKey(id),
    queryFn: () => apiFetch<{ ride: RideView }>(`/api/rides/${id}`).then((d) => d.ride),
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
