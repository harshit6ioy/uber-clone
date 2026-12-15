"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import type { RideView } from "@/hooks/useRide";
import { apiFetch } from "@/lib/api-client";
import { formatINR, formatPickupTime } from "@/lib/format";

export const UPCOMING_KEY = ["rides", "scheduled"] as const;

/** The rider's rides booked for later, shown under the booking form. */
export function UpcomingRides() {
  const { data } = useQuery({
    queryKey: UPCOMING_KEY,
    queryFn: () =>
      apiFetch<{ items: RideView[] }>("/api/rides?status=SCHEDULED&limit=5").then((d) => d.items),
  });
  if (!data || data.length === 0) return null; // nothing booked: show nothing

  return (
    <section className="space-y-2">
      <h2 className="text-sm font-semibold text-ink">Upcoming rides</h2>
      <ul className="space-y-2">
        {data.map((ride) => (
          <li key={ride.id}>
            <Link
              href={`/rider/ride/${ride.id}`}
              className="block rounded-xl border border-line p-3 text-sm hover:bg-sunken"
            >
              <p className="flex justify-between font-semibold text-ink">
                <span>{ride.scheduledFor ? formatPickupTime(ride.scheduledFor) : ""}</span>
                <span>{formatINR(ride.fare)}</span>
              </p>
              <p className="truncate text-muted">→ {ride.drop.address}</p>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
