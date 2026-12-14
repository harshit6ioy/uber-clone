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
    <div className="rounded-xl bg-emerald-50 p-4">
      <p className="text-xs font-semibold tracking-wide text-emerald-800 uppercase">
        {audience === "driver" ? "Collect in cash" : "Pay your driver in cash"}
      </p>
      <p className="mt-1 text-4xl font-bold text-zinc-900">{formatINR(ride.fare)}</p>
      <dl className="mt-3 grid grid-cols-2 gap-y-1 text-sm">
        <dt className="text-zinc-600">Distance</dt>
        <dd className="text-right text-zinc-900">{formatDistance(ride.distanceKm)}</dd>
        <dt className="text-zinc-600">Trip time</dt>
        <dd className="text-right text-zinc-900">
          {tripMin ? formatDuration(tripMin) : formatDuration(ride.durationMin)}
        </dd>
        <dt className="text-zinc-600">Fare type</dt>
        <dd className="text-right text-zinc-900">Upfront, no surprises</dd>
      </dl>
    </div>
  );
}
