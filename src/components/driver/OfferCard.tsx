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
      className="space-y-3 rounded-2xl border-2 border-ink bg-surface p-4 shadow-lg"
      aria-label="Ride request"
    >
      <div className="flex items-center justify-between">
        <p className="text-xs font-semibold tracking-wide text-brand-ink uppercase">
          New ride request
        </p>
        <span className="rounded-full bg-ink px-2 py-0.5 text-xs font-semibold text-canvas tabular-nums">
          {left}s
        </span>
      </div>
      <p className="flex items-baseline gap-2 text-3xl font-bold text-ink">
        {formatINR(offer.fare)}
        {offer.boostAmount > 0 && (
          <span className="rounded-full bg-success-soft px-2 py-0.5 text-xs font-semibold text-success">
            incl. +{formatINR(offer.boostAmount)} boost
          </span>
        )}
      </p>
      <p className="text-sm text-muted">
        {offer.pickupDistanceKm != null
          ? `${formatDistance(offer.pickupDistanceKm)} to pickup · `
          : ""}
        trip {formatDistance(offer.distanceKm)} · {formatDuration(offer.durationMin)}
      </p>
      <div className="space-y-1.5 text-sm">
        <p className="flex gap-2">
          <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-pickup" />
          {offer.pickup.address}
        </p>
        <p className="flex gap-2">
          <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-drop" />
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
