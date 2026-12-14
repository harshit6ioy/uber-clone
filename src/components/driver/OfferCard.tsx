"use client";

import { Button } from "@/components/ui/Button";
import { useSecondsLeft } from "@/components/ui/Countdown";
import { formatDistance, formatDuration, formatINR } from "@/lib/format";
import type { RideOfferPayload } from "@/lib/socket-events";

export type Offer = Omit<RideOfferPayload, "pickupDistanceKm"> & {
  pickupDistanceKm: number | null;
};

export function OfferCard({
  offer,
  onAccept,
  onReject,
  onExpire,
  busy,
}: {
  offer: Offer;
  onAccept: () => void;
  onReject: () => void;
  onExpire: () => void;
  busy: boolean;
}) {
  const left = useSecondsLeft(offer.expiresAt, onExpire);
  return (
    <article
      className="space-y-3 rounded-2xl border-2 border-emerald-600 bg-white p-4 shadow-lg"
      aria-label="Ride request"
    >
      <div className="flex items-center justify-between">
        <p className="text-xs font-semibold tracking-wide text-emerald-700 uppercase">
          New ride request
        </p>
        <span className="rounded-full bg-zinc-900 px-2 py-0.5 text-xs font-semibold text-white tabular-nums">
          {left}s
        </span>
      </div>
      <p className="text-3xl font-bold text-zinc-900">{formatINR(offer.fare)}</p>
      <p className="text-sm text-zinc-600">
        {offer.pickupDistanceKm != null
          ? `${formatDistance(offer.pickupDistanceKm)} to pickup · `
          : ""}
        trip {formatDistance(offer.distanceKm)} · {formatDuration(offer.durationMin)}
      </p>
      <div className="space-y-1.5 text-sm">
        <p className="flex gap-2">
          <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-emerald-600" />
          {offer.pickup.address}
        </p>
        <p className="flex gap-2">
          <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-red-600" />
          {offer.drop.address}
        </p>
      </div>
      <div className="flex gap-2">
        <Button className="flex-1" onClick={onAccept} loading={busy}>
          Accept
        </Button>
        <Button variant="secondary" onClick={onReject} disabled={busy}>
          Reject
        </Button>
      </div>
    </article>
  );
}
