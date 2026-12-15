"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useEffect, useState } from "react";
import { TripActions } from "@/components/driver/TripActions";
import { LazyMap } from "@/components/map/LazyMap";
import { TripSummary } from "@/components/ride/TripSummary";
import { Alert } from "@/components/ui/Alert";
import { Button, buttonClass } from "@/components/ui/Button";
import { DRIVER_ME_KEY } from "@/hooks/useDriverMe";
import { useLocationSharing } from "@/hooks/useLocationSharing";
import { rideKey, useRide, type RideView } from "@/hooks/useRide";
import { useRideRealtime } from "@/hooks/useRideRealtime";
import { apiFetch } from "@/lib/api-client";
import { formatDistance, formatDuration, formatINR } from "@/lib/format";
import type { RouteGeometry } from "@/lib/osrm";

const TITLE: Record<RideView["status"], string> = {
  SCHEDULED: "Scheduled ride",
  REQUESTED: "Ride request",
  ACCEPTED: "Head to pickup",
  ARRIVED: "Waiting for rider",
  STARTED: "Trip in progress",
  COMPLETED: "Trip completed",
  CANCELLED: "Ride cancelled",
  NO_DRIVER: "Ride expired",
};

export function TripView({ id }: { id: string }) {
  const queryClient = useQueryClient();
  const { data: ride, isPending, isError, error } = useRide(id);
  const active = ride && ["ACCEPTED", "ARRIVED", "STARTED"].includes(ride.status);
  const gps = useLocationSharing(Boolean(active), id);
  useRideRealtime(id, Boolean(active));
  const [confirming, setConfirming] = useState(false);
  const cancel = useMutation({
    mutationFn: () =>
      apiFetch<{ ride: RideView }>(`/api/rides/${id}/cancel`, { method: "POST", body: "{}" }),
    onSuccess: (d) => queryClient.setQueryData(rideKey(id), d.ride),
  });
  const finishedNow = ride && ["COMPLETED", "CANCELLED", "NO_DRIVER"].includes(ride.status);

  // Once the trip is over, forget it locally so the dashboard doesn't bounce back here.
  useEffect(() => {
    if (!finishedNow) return;
    queryClient.setQueryData(DRIVER_ME_KEY, (old: { activeRide: unknown } | undefined) =>
      old ? { ...old, activeRide: null } : old,
    );
    void queryClient.invalidateQueries({ queryKey: DRIVER_ME_KEY });
  }, [finishedNow, queryClient]);

  if (isPending) return <div className="h-96 animate-pulse rounded-2xl bg-sunken" />;
  if (isError) return <Alert>{error.message}</Alert>;

  const canCancel = ride.status === "ACCEPTED" || ride.status === "ARRIVED";
  // The rider shares their live position until pickup (blue dot on the map).
  const waitingForRider = canCancel;
  const finished = ["COMPLETED", "CANCELLED", "NO_DRIVER"].includes(ride.status);

  return (
    <div className="-mx-4 -my-6 flex h-[calc(100dvh-6.5rem)] flex-col md:flex-row">
      <div className="relative h-[42%] shrink-0 md:order-2 md:h-full md:flex-1">
        <LazyMap
          pickup={ride.pickup}
          drop={ride.drop}
          driver={gps.position}
          rider={waitingForRider ? ride.rider.location : null}
          route={(ride.routeGeometry as RouteGeometry | null) ?? null}
        />
      </div>
      <aside className="flex-1 space-y-4 overflow-y-auto bg-surface p-4 md:order-1 md:w-[400px] md:flex-none md:border-r md:border-line">
        <div>
          <h1 className="text-xl font-bold text-ink">{TITLE[ride.status]}</h1>
          {ride.status === "CANCELLED" && (
            <p className="text-sm text-muted">
              {ride.cancelledBy === "RIDER" ? "The rider cancelled" : "You cancelled this ride"}
              {ride.cancelReason ? `: ${ride.cancelReason}` : "."}
            </p>
          )}
        </div>

        <div className="flex items-center justify-between rounded-xl border border-line p-3">
          <div>
            <p className="text-xs text-muted">Rider</p>
            <p className="font-semibold text-ink">{ride.rider.name}</p>
            {waitingForRider && (
              <p className="text-xs text-muted">
                {ride.rider.location
                  ? "Blue dot = rider's live location"
                  : "Rider location not shared yet"}
              </p>
            )}
          </div>
          {ride.rider.phone && !finished && (
            <a
              href={`tel:${ride.rider.phone}`}
              className="rounded-full border border-line-strong px-3 py-2 text-sm font-semibold text-ink hover:bg-sunken"
            >
              Call
            </a>
          )}
        </div>

        <div className="space-y-2 rounded-xl border border-line p-3 text-sm">
          <p className="flex gap-2">
            <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-pickup" />
            <span>{ride.pickup.address}</span>
          </p>
          <p className="flex gap-2">
            <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-drop" />
            <span>{ride.drop.address}</span>
          </p>
          <p className="flex justify-between border-t border-line pt-2 text-muted">
            <span>
              {formatDistance(ride.distanceKm)} · {formatDuration(ride.durationMin)} · Collect cash
            </span>
            <span className="font-bold text-ink">{formatINR(ride.fare)}</span>
          </p>
          {ride.boostAmount > 0 && (
            <p className="text-right text-xs text-success">
              includes {formatINR(ride.boostAmount)} boost from the rider
            </p>
          )}
        </div>

        {ride.status === "COMPLETED" && <TripSummary ride={ride} audience="driver" />}
        {active && <TripActions ride={ride} />}
        {active && gps.error && <Alert>{gps.error}</Alert>}
        {cancel.isError && <Alert>{cancel.error.message}</Alert>}
        {canCancel &&
          (confirming ? (
            <div className="flex gap-2">
              <Button
                variant="danger"
                className="flex-1"
                loading={cancel.isPending}
                onClick={() => cancel.mutate()}
              >
                Yes, cancel trip
              </Button>
              <Button variant="secondary" onClick={() => setConfirming(false)}>
                Keep trip
              </Button>
            </div>
          ) : (
            <Button variant="secondary" className="w-full" onClick={() => setConfirming(true)}>
              Cancel trip
            </Button>
          ))}
        {finished && (
          <Link href="/driver" className={buttonClass("primary", "w-full")}>
            Back to dashboard
          </Link>
        )}
      </aside>
    </div>
  );
}
