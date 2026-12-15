"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";
import { LazyMap } from "@/components/map/LazyMap";
import { DriverCard } from "@/components/ride/DriverCard";
import { DriverReviews } from "@/components/ride/DriverReviews";
import { RatingForm } from "@/components/ride/RatingForm";
import { TripSummary } from "@/components/ride/TripSummary";
import { Alert } from "@/components/ui/Alert";
import { Button, buttonClass } from "@/components/ui/Button";
import { useSecondsLeft } from "@/components/ui/Countdown";
import { rideKey, useRide, type RideView } from "@/hooks/useRide";
import { useRideRealtime } from "@/hooks/useRideRealtime";
import { useRiderLocationSharing } from "@/hooks/useRiderLocationSharing";
import { apiFetch } from "@/lib/api-client";
import { formatDistance, formatDuration, formatINR, formatPickupTime } from "@/lib/format";
import type { RouteGeometry } from "@/lib/osrm";

const STATUS_TEXT: Record<RideView["status"], { title: string; text: string }> = {
  SCHEDULED: {
    title: "Ride scheduled",
    text: "We'll start looking for a driver 10 minutes before your pickup time.",
  },
  REQUESTED: { title: "Finding your driver…", text: "We've sent your request to drivers nearby." },
  ACCEPTED: { title: "Driver is on the way", text: "Share the OTP with your driver at pickup." },
  ARRIVED: {
    title: "Your driver has arrived",
    text: "Meet your driver and share the OTP to start.",
  },
  STARTED: { title: "On the way", text: "Enjoy your ride." },
  COMPLETED: { title: "You've arrived", text: "Thanks for riding with RideX." },
  CANCELLED: { title: "Ride cancelled", text: "" },
  NO_DRIVER: {
    title: "No drivers available",
    text: "Nobody nearby accepted in time. Try again or pick another vehicle.",
  },
};

function Otp({ code }: { code: string }) {
  return (
    <div className="rounded-xl bg-ink p-4 text-center text-canvas">
      <p className="text-xs tracking-wide text-faint uppercase">Your ride OTP</p>
      <p
        className="mt-1 font-mono text-4xl font-bold tracking-[0.4em]"
        aria-label={`OTP ${code.split("").join(" ")}`}
      >
        {code}
      </p>
    </div>
  );
}

function Searching({ ride, onExpired }: { ride: RideView; onExpired: () => void }) {
  const left = useSecondsLeft(ride.offerExpiresAt, onExpired);
  return (
    <div className="flex items-center gap-3 rounded-xl bg-brand-soft p-4">
      <span className="h-3 w-3 animate-ping rounded-full bg-brand" />
      <p className="text-sm text-ink">
        Waiting for a driver to accept · <span className="font-semibold tabular-nums">{left}s</span>
      </p>
    </div>
  );
}

export function RideTracker({ id }: { id: string }) {
  const queryClient = useQueryClient();
  const { data: ride, isPending, isError, error, refetch } = useRide(id);
  const inRide = ride ? ["ACCEPTED", "ARRIVED", "STARTED"].includes(ride.status) : false;
  const { live } = useRideRealtime(id, inRide);
  // Until pickup, share the rider's position so the driver can find them.
  const waitingForPickup = ride?.status === "ACCEPTED" || ride?.status === "ARRIVED";
  const myLocation = useRiderLocationSharing(id, waitingForPickup);
  const [confirming, setConfirming] = useState(false);
  const cancel = useMutation({
    mutationFn: () =>
      apiFetch<{ ride: RideView }>(`/api/rides/${id}/cancel`, { method: "POST", body: "{}" }),
    onSuccess: (d) => queryClient.setQueryData(rideKey(id), d.ride),
  });

  if (isPending) return <div className="h-96 animate-pulse rounded-2xl bg-sunken" />;
  if (isError) return <Alert>{error.message}</Alert>;

  const statusText = STATUS_TEXT[ride.status];
  const canCancel = ["SCHEDULED", "REQUESTED", "ACCEPTED", "ARRIVED"].includes(ride.status);
  const finished = ["COMPLETED", "CANCELLED", "NO_DRIVER"].includes(ride.status);
  const driverPos =
    ride.driver?.lat != null && ride.driver.lng != null
      ? { lat: ride.driver.lat, lng: ride.driver.lng }
      : null;

  return (
    <div className="-mx-4 -my-6 flex h-[calc(100dvh-6.5rem)] flex-col md:flex-row">
      <div className="relative h-[42%] shrink-0 md:order-2 md:h-full md:flex-1">
        <LazyMap
          pickup={ride.pickup}
          drop={ride.drop}
          driver={driverPos}
          rider={myLocation.position}
          route={(ride.routeGeometry as RouteGeometry | null) ?? null}
        />
      </div>
      <aside className="flex-1 space-y-4 overflow-y-auto bg-surface p-4 md:order-1 md:w-[400px] md:flex-none md:border-r md:border-line">
        <div>
          <h1 className="text-xl font-bold text-ink">{statusText.title}</h1>
          {statusText.text && <p className="text-sm text-muted">{statusText.text}</p>}
          {inRide && (
            <p className="mt-1 flex items-center gap-1.5 text-xs text-muted">
              <span className={`h-2 w-2 rounded-full ${live ? "bg-success" : "bg-warn"}`} />
              {live ? "Live tracking" : "Updating every few seconds"}
            </p>
          )}
          {ride.status === "CANCELLED" && (
            <p className="text-sm text-muted">
              {ride.cancelledBy === "DRIVER" ? "Your driver cancelled" : "You cancelled this ride"}
              {ride.cancelReason ? `: ${ride.cancelReason}` : "."}
            </p>
          )}
        </div>

        {ride.status === "SCHEDULED" && ride.scheduledFor && (
          <div className="rounded-xl bg-brand-soft p-4">
            <p className="text-xs font-semibold tracking-wide text-ink uppercase">Pickup time</p>
            <p className="mt-1 text-lg font-bold text-ink">{formatPickupTime(ride.scheduledFor)}</p>
          </div>
        )}
        {ride.status === "REQUESTED" && <Searching ride={ride} onExpired={() => refetch()} />}
        {ride.driver && !finished && <DriverCard driver={ride.driver} />}
        {waitingForPickup && (
          <p className="flex items-center gap-1.5 text-xs text-muted">
            <span className="h-2 w-2 rounded-full bg-info" />
            {myLocation.error ?? "Sharing your location with your driver until pickup"}
          </p>
        )}
        {waitingForPickup && <DriverReviews rideId={id} />}
        {ride.otp && <Otp code={ride.otp} />}
        {ride.status === "COMPLETED" && (
          <>
            <TripSummary ride={ride} audience="rider" />
            {ride.driver && <RatingForm ride={ride} />}
          </>
        )}

        <div className="space-y-2 rounded-xl border border-line p-3 text-sm">
          <p className="flex gap-2">
            <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-pickup" />
            <span className="text-ink">{ride.pickup.address}</span>
          </p>
          <p className="flex gap-2">
            <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-drop" />
            <span className="text-ink">{ride.drop.address}</span>
          </p>
          <p className="flex justify-between border-t border-line pt-2 text-muted">
            <span>
              {formatDistance(ride.distanceKm)} · {formatDuration(ride.durationMin)} · Cash
            </span>
            <span className="font-bold text-ink">{formatINR(ride.fare)}</span>
          </p>
          {ride.boostAmount > 0 && (
            <p className="text-right text-xs text-muted">
              includes {formatINR(ride.boostAmount)} boost for your driver
            </p>
          )}
        </div>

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
                Yes, cancel ride
              </Button>
              <Button variant="secondary" onClick={() => setConfirming(false)}>
                Keep ride
              </Button>
            </div>
          ) : (
            <Button variant="secondary" className="w-full" onClick={() => setConfirming(true)}>
              Cancel ride
            </Button>
          ))}
        {finished && (
          <Link href="/rider" className={buttonClass("primary", "w-full")}>
            {ride.status === "COMPLETED" ? "Book another ride" : "Try again"}
          </Link>
        )}
      </aside>
    </div>
  );
}
