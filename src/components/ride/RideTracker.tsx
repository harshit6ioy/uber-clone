"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";
import { LazyMap } from "@/components/map/LazyMap";
import { DriverCard } from "@/components/ride/DriverCard";
import { RatingForm } from "@/components/ride/RatingForm";
import { TripSummary } from "@/components/ride/TripSummary";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { useSecondsLeft } from "@/components/ui/Countdown";
import { rideKey, useRide, type RideView } from "@/hooks/useRide";
import { useRideRealtime } from "@/hooks/useRideRealtime";
import { apiFetch } from "@/lib/api-client";
import { formatDistance, formatDuration, formatINR } from "@/lib/format";
import type { RouteGeometry } from "@/lib/osrm";

const STATUS_TEXT: Record<RideView["status"], { title: string; text: string }> = {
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
    <div className="rounded-xl bg-zinc-900 p-4 text-center text-white">
      <p className="text-xs tracking-wide text-zinc-300 uppercase">Your ride OTP</p>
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
    <div className="flex items-center gap-3 rounded-xl bg-emerald-50 p-4">
      <span className="h-3 w-3 animate-ping rounded-full bg-emerald-500" />
      <p className="text-sm text-emerald-900">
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
  const [confirming, setConfirming] = useState(false);
  const cancel = useMutation({
    mutationFn: () =>
      apiFetch<{ ride: RideView }>(`/api/rides/${id}/cancel`, { method: "POST", body: "{}" }),
    onSuccess: (d) => queryClient.setQueryData(rideKey(id), d.ride),
  });

  if (isPending) return <div className="h-96 animate-pulse rounded-2xl bg-zinc-100" />;
  if (isError) return <Alert>{error.message}</Alert>;

  const statusText = STATUS_TEXT[ride.status];
  const canCancel = ["REQUESTED", "ACCEPTED", "ARRIVED"].includes(ride.status);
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
          route={(ride.routeGeometry as RouteGeometry | null) ?? null}
        />
      </div>
      <aside className="flex-1 space-y-4 overflow-y-auto bg-white p-4 md:order-1 md:w-[400px] md:flex-none md:border-r md:border-zinc-200">
        <div>
          <h1 className="text-xl font-bold text-zinc-900">{statusText.title}</h1>
          {statusText.text && <p className="text-sm text-zinc-600">{statusText.text}</p>}
          {inRide && (
            <p className="mt-1 flex items-center gap-1.5 text-xs text-zinc-500">
              <span
                className={`h-2 w-2 rounded-full ${live ? "bg-emerald-500" : "bg-amber-400"}`}
              />
              {live ? "Live tracking" : "Updating every few seconds"}
            </p>
          )}
          {ride.status === "CANCELLED" && (
            <p className="text-sm text-zinc-600">
              {ride.cancelledBy === "DRIVER" ? "Your driver cancelled" : "You cancelled this ride"}
              {ride.cancelReason ? `: ${ride.cancelReason}` : "."}
            </p>
          )}
        </div>

        {ride.status === "REQUESTED" && <Searching ride={ride} onExpired={() => refetch()} />}
        {ride.driver && !finished && <DriverCard driver={ride.driver} />}
        {ride.otp && <Otp code={ride.otp} />}
        {ride.status === "COMPLETED" && (
          <>
            <TripSummary ride={ride} audience="rider" />
            {ride.driver && <RatingForm ride={ride} />}
          </>
        )}

        <div className="space-y-2 rounded-xl border border-zinc-200 p-3 text-sm">
          <p className="flex gap-2">
            <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-emerald-600" />
            <span className="text-zinc-800">{ride.pickup.address}</span>
          </p>
          <p className="flex gap-2">
            <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-red-600" />
            <span className="text-zinc-800">{ride.drop.address}</span>
          </p>
          <p className="flex justify-between border-t border-zinc-100 pt-2 text-zinc-600">
            <span>
              {formatDistance(ride.distanceKm)} · {formatDuration(ride.durationMin)} · Cash
            </span>
            <span className="font-bold text-zinc-900">{formatINR(ride.fare)}</span>
          </p>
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
          <Link
            href="/rider"
            className="block rounded-xl bg-emerald-600 px-4 py-2.5 text-center text-sm font-semibold text-white hover:bg-emerald-700"
          >
            {ride.status === "COMPLETED" ? "Book another ride" : "Try again"}
          </Link>
        )}
      </aside>
    </div>
  );
}
