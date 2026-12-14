"use client";

import { useInfiniteQuery } from "@tanstack/react-query";
import Link from "next/link";
import { Stars } from "@/components/ride/RatingForm";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import type { RideView } from "@/hooks/useRide";
import { apiFetch } from "@/lib/api-client";
import { formatDistance, formatINR } from "@/lib/format";

type Page = { items: RideView[]; page: number; limit: number; total: number };

const PAGE_SIZE = 10;

const BADGE: Record<RideView["status"], { label: string; className: string }> = {
  REQUESTED: { label: "Searching", className: "bg-amber-100 text-amber-800" },
  ACCEPTED: { label: "In progress", className: "bg-sky-100 text-sky-800" },
  ARRIVED: { label: "In progress", className: "bg-sky-100 text-sky-800" },
  STARTED: { label: "In progress", className: "bg-sky-100 text-sky-800" },
  COMPLETED: { label: "Completed", className: "bg-emerald-100 text-emerald-800" },
  CANCELLED: { label: "Cancelled", className: "bg-zinc-100 text-zinc-700" },
  NO_DRIVER: { label: "No driver", className: "bg-zinc-100 text-zinc-700" },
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
          <div key={i} className="h-24 animate-pulse rounded-xl bg-zinc-100" />
        ))}
      </div>
    );
  }
  if (query.isError) return <Alert>{query.error.message}</Alert>;

  const rides = query.data.pages.flatMap((p) => p.items);
  if (rides.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-zinc-300 p-8 text-center">
        <p className="font-semibold text-zinc-900">No rides yet</p>
        <p className="mt-1 text-sm text-zinc-600">
          {role === "rider"
            ? "Book your first ride and it will show up here."
            : "Go online to get ride requests. Finished trips show up here."}
        </p>
        <Link
          href={`/${role}`}
          className="mt-4 inline-block rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
        >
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
                className="block rounded-xl border border-zinc-200 bg-white p-3 transition hover:border-zinc-300 hover:shadow-sm"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs text-zinc-500">
                      {when.format(new Date(ride.requestedAt))} · {ICON[ride.vehicleType]}{" "}
                      {formatDistance(ride.distanceKm)}
                    </p>
                    <p className="mt-1 truncate text-sm text-zinc-900">{ride.pickup.address}</p>
                    <p className="truncate text-sm text-zinc-600">→ {ride.drop.address}</p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p
                      className={`font-bold ${ride.status === "COMPLETED" ? "text-zinc-900" : "text-zinc-400 line-through"}`}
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
                  <div className="mt-2 flex items-center justify-between border-t border-zinc-100 pt-2 text-xs text-zinc-600">
                    <span>{other ? `${role === "rider" ? "Driver" : "Rider"}: ${other}` : ""}</span>
                    {ride.rating ? (
                      <Stars score={ride.rating.score} />
                    ) : (
                      role === "rider" &&
                      ride.status === "COMPLETED" && (
                        <span className="font-semibold text-emerald-700">Rate trip →</span>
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
