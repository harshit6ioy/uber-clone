"use client";

import { useInfiniteQuery } from "@tanstack/react-query";
import Link from "next/link";
import { Stars } from "@/components/ride/RatingForm";
import { Alert } from "@/components/ui/Alert";
import { Button, buttonClass } from "@/components/ui/Button";
import type { RideView } from "@/hooks/useRide";
import { apiFetch } from "@/lib/api-client";
import { formatDistance, formatINR } from "@/lib/format";

type Page = { items: RideView[]; page: number; limit: number; total: number };

const PAGE_SIZE = 10;

const BADGE: Record<RideView["status"], { label: string; className: string }> = {
  SCHEDULED: { label: "Scheduled", className: "bg-brand-soft text-brand-ink" },
  REQUESTED: { label: "Searching", className: "bg-warn-soft text-warn" },
  ACCEPTED: { label: "In progress", className: "bg-info-soft text-info" },
  ARRIVED: { label: "In progress", className: "bg-info-soft text-info" },
  STARTED: { label: "In progress", className: "bg-info-soft text-info" },
  COMPLETED: { label: "Completed", className: "bg-success-soft text-success" },
  CANCELLED: { label: "Cancelled", className: "bg-sunken text-muted" },
  NO_DRIVER: { label: "No driver", className: "bg-sunken text-muted" },
};

const ICON = { BIKE: "🏍️", AUTO: "🛺", CAR: "🚗" } as const;

const when = new Intl.DateTimeFormat("en-IN", {
  day: "numeric",
  month: "short",
  hour: "numeric",
  minute: "2-digit",
});

export function RideHistory({ role }: { role: "rider" | "driver" }) {
  const query = useInfiniteQuery({
    queryKey: ["rides", role],
    queryFn: ({ pageParam }) => apiFetch<Page>(`/api/rides?page=${pageParam}&limit=${PAGE_SIZE}`),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.page * last.limit < last.total ? last.page + 1 : undefined),
  });

  if (query.isPending) {
    return (
      <div className="space-y-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-24 animate-pulse rounded-xl bg-sunken" />
        ))}
      </div>
    );
  }
  if (query.isError) return <Alert>{query.error.message}</Alert>;

  const rides = query.data.pages.flatMap((p) => p.items);
  if (rides.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-line-strong p-8 text-center">
        <p className="font-semibold text-ink">No rides yet</p>
        <p className="mt-1 text-sm text-muted">
          {role === "rider"
            ? "Book your first ride and it will show up here."
            : "Go online to get ride requests. Finished trips show up here."}
        </p>
        <Link href={`/${role}`} className={buttonClass("primary", "mt-4")}>
          {role === "rider" ? "Book a ride" : "Go to dashboard"}
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <ul className="space-y-3">
        {rides.map((ride) => {
          const badge = BADGE[ride.status];
          const other = role === "rider" ? ride.driver?.name : ride.rider.name;
          return (
            <li key={ride.id}>
              <Link
                href={role === "rider" ? `/rider/ride/${ride.id}` : `/driver/trip/${ride.id}`}
                className="block rounded-xl border border-line bg-surface p-3 transition hover:border-line-strong hover:shadow-sm"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs text-muted">
                      {when.format(new Date(ride.requestedAt))} · {ICON[ride.vehicleType]}{" "}
                      {formatDistance(ride.distanceKm)}
                    </p>
                    <p className="mt-1 truncate text-sm text-ink">{ride.pickup.address}</p>
                    <p className="truncate text-sm text-muted">→ {ride.drop.address}</p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p
                      className={`font-bold ${ride.status === "COMPLETED" ? "text-ink" : "text-faint line-through"}`}
                    >
                      {formatINR(ride.fare)}
                    </p>
                    <span
                      className={`mt-1 inline-block rounded-full px-2 py-0.5 text-xs font-medium ${badge.className}`}
                    >
                      {badge.label}
                    </span>
                  </div>
                </div>
                {(other || ride.rating || ride.status === "COMPLETED") && (
                  <div className="mt-2 flex items-center justify-between border-t border-line pt-2 text-xs text-muted">
                    <span>{other ? `${role === "rider" ? "Driver" : "Rider"}: ${other}` : ""}</span>
                    {ride.rating ? (
                      <Stars score={ride.rating.score} />
                    ) : (
                      role === "rider" &&
                      ride.status === "COMPLETED" && (
                        <span className="font-semibold text-brand-ink">Rate trip →</span>
                      )
                    )}
                  </div>
                )}
              </Link>
            </li>
          );
        })}
      </ul>
      {query.hasNextPage && (
        <Button
          variant="secondary"
          className="w-full"
          loading={query.isFetchingNextPage}
          onClick={() => query.fetchNextPage()}
        >
          Load more
        </Button>
      )}
    </div>
  );
}
