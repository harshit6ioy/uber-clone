"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect } from "react";
import { OffersPanel } from "@/components/driver/OffersPanel";
import { LazyMap } from "@/components/map/LazyMap";
import { Alert } from "@/components/ui/Alert";
import { DRIVER_ME_KEY, useDriverMe, type DriverProfileDTO } from "@/hooks/useDriverMe";
import { useLocationSharing } from "@/hooks/useLocationSharing";
import { useSocketEvent } from "@/hooks/useSocket";
import { apiFetch } from "@/lib/api-client";

const VEHICLE = { BIKE: "🏍️ Bike", AUTO: "🛺 Auto", CAR: "🚗 Car" } as const;

function VehicleSummary({ p }: { p: DriverProfileDTO }) {
  return (
    <dl className="grid grid-cols-3 gap-3 text-sm">
      <div>
        <dt className="text-xs text-zinc-500">Vehicle</dt>
        <dd className="font-medium text-zinc-900">{VEHICLE[p.vehicleType]}</dd>
      </div>
      <div>
        <dt className="text-xs text-zinc-500">Number</dt>
        <dd className="font-mono font-medium text-zinc-900">{p.vehicleNo}</dd>
      </div>
      <div>
        <dt className="text-xs text-zinc-500">Rating</dt>
        <dd className="font-medium text-zinc-900">
          {p.ratingCount > 0 ? `★ ${p.ratingAvg.toFixed(1)} (${p.ratingCount})` : "New"}
        </dd>
      </div>
    </dl>
  );
}

function OnlinePanel({ profile }: { profile: DriverProfileDTO }) {
  const queryClient = useQueryClient();
  const toggle = useMutation({
    mutationFn: (isOnline: boolean) =>
      apiFetch<{ isOnline: boolean }>("/api/driver/status", {
        method: "PATCH",
        body: JSON.stringify({ isOnline }),
      }),
    onSuccess: ({ isOnline }) =>
      queryClient.setQueryData(
        DRIVER_ME_KEY,
        (old: { driverProfile: DriverProfileDTO } | undefined) =>
          old ? { ...old, driverProfile: { ...old.driverProfile, isOnline } } : old,
      ),
  });
  const online = profile.isOnline;
  const gps = useLocationSharing(online);
  const lastKnown =
    profile.lat !== null && profile.lng !== null ? { lat: profile.lat, lng: profile.lng } : null;

  return (
    <div className="-mx-4 -my-6 flex h-[calc(100dvh-6.5rem)] flex-col md:flex-row">
      <div className="relative h-[45%] shrink-0 md:order-2 md:h-full md:flex-1">
        <LazyMap driver={gps.position ?? lastKnown} />
      </div>
      <aside className="flex-1 space-y-5 overflow-y-auto bg-white p-4 md:order-1 md:w-[380px] md:flex-none md:border-r md:border-zinc-200">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-bold text-zinc-900">
              {online ? "You're online" : "You're offline"}
            </h1>
            <p className="text-sm text-zinc-600">
              {online
                ? "Waiting for ride requests near you."
                : "Go online to start receiving rides."}
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={online}
            aria-label="Online"
            disabled={toggle.isPending}
            onClick={() => toggle.mutate(!online)}
            className={`relative h-9 w-16 shrink-0 rounded-full transition disabled:opacity-60 ${online ? "bg-emerald-600" : "bg-zinc-300"}`}
          >
            <span
              className={`absolute top-1 h-7 w-7 rounded-full bg-white shadow transition-all ${online ? "left-8" : "left-1"}`}
            />
          </button>
        </div>

        {toggle.isError && <Alert>{toggle.error.message}</Alert>}
        {online && gps.error && <Alert>{gps.error}</Alert>}
        {online && (
          <p className="flex items-center gap-2 text-xs text-zinc-500">
            <span
              className={`h-2 w-2 rounded-full ${gps.lastSentAt ? "animate-pulse bg-emerald-500" : "bg-amber-400"}`}
            />
            {gps.lastSentAt
              ? `Sharing location${gps.live ? " live" : ""} · updated ${new Date(gps.lastSentAt).toLocaleTimeString()}`
              : "Getting your location…"}
          </p>
        )}

        <div className="rounded-xl border border-zinc-200 p-4">
          <VehicleSummary p={profile} />
        </div>

        {online && <OffersPanel />}
      </aside>
    </div>
  );
}

export function DriverDashboard() {
  const router = useRouter();
  const queryClient = useQueryClient();
  // Admin decisions arrive instantly over the socket (polling still covers it).
  useSocketEvent(
    "driver:approval",
    useCallback(
      () => void queryClient.invalidateQueries({ queryKey: DRIVER_ME_KEY }),
      [queryClient],
    ),
  );
  const { data, isPending, isError, error, refetch } = useDriverMe();
  const profile = data?.driverProfile;
  const needsOnboarding = data && !profile;
  const activeRideId = data?.activeRide?.id;

  useEffect(() => {
    if (needsOnboarding) router.replace("/driver/onboarding");
    else if (activeRideId) router.replace(`/driver/trip/${activeRideId}`); // resume the trip
  }, [needsOnboarding, activeRideId, router]);

  if (isPending || needsOnboarding || activeRideId)
    return <div className="h-80 animate-pulse rounded-2xl bg-zinc-100" />;
  if (isError)
    return (
      <Alert>
        {error.message}{" "}
        <button className="font-semibold underline" onClick={() => refetch()}>
          Retry
        </button>
      </Alert>
    );
  if (!profile) return null;

  if (profile.status === "APPROVED") return <OnlinePanel profile={profile} />;

  return (
    <div className="mx-auto max-w-lg space-y-4 rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm">
      {profile.status === "PENDING" ? (
        <>
          <p className="text-xs font-semibold tracking-wide text-amber-600 uppercase">
            Under review
          </p>
          <h1 className="text-xl font-bold text-zinc-900">Waiting for admin approval</h1>
          <p className="text-sm text-zinc-600">
            We&apos;re checking your vehicle details. This page updates when you&apos;re approved.
          </p>
        </>
      ) : (
        <>
          <p className="text-xs font-semibold tracking-wide text-red-600 uppercase">Not approved</p>
          <h1 className="text-xl font-bold text-zinc-900">Your application was rejected</h1>
          <Alert>Reason: {profile.rejectionReason ?? "No reason given"}</Alert>
          <Link
            href="/driver/onboarding"
            className="inline-block rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700"
          >
            Update details and resubmit
          </Link>
        </>
      )}
      <div className="rounded-xl bg-zinc-50 p-4">
        <VehicleSummary p={profile} />
      </div>
    </div>
  );
}
