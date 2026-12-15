import type { RideView } from "@/hooks/useRide";
import { formatDistance, formatDuration, formatINR } from "@/lib/format";

function minutesBetween(from: string | null, to: string | null) {
  if (!from || !to) return null;
  return Math.max(1, Math.round((Date.parse(to) - Date.parse(from)) / 60_000));
}

/** Receipt shown to both sides when a trip completes. */
export function TripSummary({ ride, audience }: { ride: RideView; audience: "rider" | "driver" }) {
  const tripMin = minutesBetween(ride.startedAt, ride.completedAt);
  return (
    <div className="rounded-xl bg-brand-soft p-4">
      <p className="text-xs font-semibold tracking-wide text-ink uppercase">
        {audience === "driver" ? "Collect in cash" : "Pay your driver in cash"}
      </p>
      <p className="mt-1 text-4xl font-bold text-ink">{formatINR(ride.fare)}</p>
      <dl className="mt-3 grid grid-cols-2 gap-y-1 text-sm">
        <dt className="text-muted">Distance</dt>
        <dd className="text-right text-ink">{formatDistance(ride.distanceKm)}</dd>
        <dt className="text-muted">Trip time</dt>
        <dd className="text-right text-ink">
          {tripMin ? formatDuration(tripMin) : formatDuration(ride.durationMin)}
        </dd>
        {ride.boostAmount > 0 && (
          <>
            <dt className="text-muted">Boost (included)</dt>
            <dd className="text-right text-ink">{formatINR(ride.boostAmount)}</dd>
          </>
        )}
        <dt className="text-muted">Fare type</dt>
        <dd className="text-right text-ink">Upfront, no surprises</dd>
      </dl>
    </div>
  );
}
