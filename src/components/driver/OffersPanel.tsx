"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useCallback } from "react";
import { OfferCard, type Offer } from "@/components/driver/OfferCard";
import { Alert } from "@/components/ui/Alert";
import { useSocketEvent } from "@/hooks/useSocket";
import { apiFetch } from "@/lib/api-client";
import { SEARCH_POLL_MS } from "@/lib/constants";
import type { ServerEvents } from "@/lib/socket-events";

const OFFERS_KEY = ["driver-offers"] as const;

/** Polls for ride offers while online (Phase 6 adds instant socket pushes). */
export function OffersPanel() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const offers = useQuery({
    queryKey: OFFERS_KEY,
    queryFn: () => apiFetch<{ offers: Offer[] }>("/api/driver/offers").then((d) => d.offers),
    refetchInterval: SEARCH_POLL_MS,
  });
  const removeOffer = useCallback(
    (rideId: string) =>
      queryClient.setQueryData<Offer[]>(OFFERS_KEY, (old) =>
        old?.filter((o) => o.rideId !== rideId),
      ),
    [queryClient],
  );

  // Instant offers over the socket; polling above catches anything missed.
  useSocketEvent(
    "ride:offer",
    useCallback(
      (offer: ServerEvents["ride:offer"]) =>
        queryClient.setQueryData<Offer[]>(OFFERS_KEY, (old = []) =>
          old.some((o) => o.rideId === offer.rideId) ? old : [...old, offer],
        ),
      [queryClient],
    ),
  );
  useSocketEvent(
    "ride:offer:closed",
    useCallback((p: ServerEvents["ride:offer:closed"]) => removeOffer(p.rideId), [removeOffer]),
  );

  const accept = useMutation({
    mutationFn: (rideId: string) =>
      apiFetch(`/api/rides/${rideId}/accept`, { method: "POST", body: "{}" }),
    onSuccess: (_d, rideId) => router.push(`/driver/trip/${rideId}`),
    onError: (_e, rideId) => removeOffer(rideId),
  });
  const reject = useMutation({
    mutationFn: (rideId: string) =>
      apiFetch(`/api/rides/${rideId}/reject`, { method: "POST", body: "{}" }),
    onMutate: removeOffer,
  });

  return (
    <div className="space-y-3">
      {accept.isError && <Alert>{accept.error.message}</Alert>}
      {offers.data && offers.data.length > 0 ? (
        offers.data.map((o) => (
          <OfferCard
            key={o.rideId}
            offer={o}
            busy={accept.isPending && accept.variables === o.rideId}
            onAccept={() => accept.mutate(o.rideId)}
            onReject={() => reject.mutate(o.rideId)}
            onExpire={() => removeOffer(o.rideId)}
          />
        ))
      ) : (
        <div className="rounded-xl border border-dashed border-line-strong p-4 text-sm text-muted">
          No requests right now. New rides near you will appear here.
        </div>
      )}
    </div>
  );
}
