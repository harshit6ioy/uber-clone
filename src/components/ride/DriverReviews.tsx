"use client";

import { useQuery } from "@tanstack/react-query";
import { Stars } from "@/components/ride/RatingForm";
import { apiFetch } from "@/lib/api-client";

type Review = { score: number; comment: string | null; createdAt: string; riderFirstName: string };

/** What other riders said about your driver, shown while you wait for pickup. */
export function DriverReviews({ rideId }: { rideId: string }) {
  const { data, isPending, isError } = useQuery({
    queryKey: ["ride", rideId, "driver-reviews"],
    queryFn: () =>
      apiFetch<{ reviews: Review[] }>(`/api/rides/${rideId}/driver-reviews`).then((d) => d.reviews),
    staleTime: 5 * 60_000, // reviews don't change during a ride
  });

  if (isPending) return <div className="h-16 animate-pulse rounded-xl bg-sunken" />;
  if (isError) return null; // optional extra: the ride screen works without it
  if (data.length === 0) {
    return <p className="text-xs text-muted">No reviews yet for this driver.</p>;
  }
  return (
    <section className="space-y-2 rounded-xl border border-line p-3">
      <h2 className="text-xs font-semibold tracking-wide text-muted uppercase">Recent reviews</h2>
      <ul className="space-y-2">
        {data.map((review, i) => (
          <li key={i} className="text-sm">
            <div className="flex items-center justify-between">
              <Stars score={review.score} />
              <span className="text-xs text-muted">{review.riderFirstName}</span>
            </div>
            {review.comment && <p className="text-ink-soft">“{review.comment}”</p>}
          </li>
        ))}
      </ul>
    </section>
  );
}
