"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { LazyMap } from "@/components/map/LazyMap";
import { PlaceField, type Place } from "@/components/ride/PlaceField";
import { VehicleOption } from "@/components/ride/VehicleOption";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import type { VehicleType } from "@/generated/prisma/enums";
import { useFareEstimate } from "@/hooks/useFareEstimate";
import { useGeolocation } from "@/hooks/useGeolocation";
import { apiFetch, ApiClientError } from "@/lib/api-client";
import { LOCATION_ACCURACY_WARN_M } from "@/lib/constants";
import { formatDistance, formatDuration } from "@/lib/format";
import type { LatLng } from "@/lib/haversine";

type Field = "pickup" | "drop";

async function addressFor(point: LatLng): Promise<string> {
  try {
    const { label } = await apiFetch<{ label: string }>(
      `/api/geocode/reverse?lat=${point.lat}&lng=${point.lng}`,
    );
    return label;
  } catch {
    return `Pinned location (${point.lat.toFixed(4)}, ${point.lng.toFixed(4)})`;
  }
}

export function BookRide() {
  const [pickup, setPickup] = useState<Place | null>(null);
  const [drop, setDrop] = useState<Place | null>(null);
  const [active, setActive] = useState<Field>("pickup");
  const [vehicle, setVehicle] = useState<VehicleType>("AUTO");
  // Set when "use my location" came back imprecise (Wi-Fi/IP based), in metres.
  const [roughPickupM, setRoughPickupM] = useState<number | null>(null);
  const router = useRouter();
  const geo = useGeolocation();
  const estimate = useFareEstimate(pickup, drop);

  // A rider with a ride in progress goes straight back to it.
  const activeRide = useQuery({
    queryKey: ["active-ride"],
    queryFn: () => apiFetch<{ ride: { id: string } | null }>("/api/rides/active"),
    staleTime: 0,
  });
  const activeId = activeRide.data?.ride?.id;
  useEffect(() => {
    if (activeId) router.replace(`/rider/ride/${activeId}`);
  }, [activeId, router]);

  const request = useMutation({
    mutationFn: () =>
      apiFetch<{ ride: { id: string } }>("/api/rides", {
        method: "POST",
        body: JSON.stringify({ pickup, drop, vehicleType: vehicle }),
      }),
    onSuccess: (d) => router.push(`/rider/ride/${d.ride.id}`),
    onError: (err) => {
      // The server says "you already have a ride" and tells us its id: go there.
      const details = (err as ApiClientError).details as { rideId?: string } | undefined;
      if (err instanceof ApiClientError && err.code === "ACTIVE_RIDE_EXISTS" && details?.rideId) {
        router.push(`/rider/ride/${details.rideId}`);
      }
    },
  });

  /** Fill pickup or drop. After the pickup is set, the next map tap sets the drop. */
  function setField(field: Field, place: Place) {
    if (field === "pickup") {
      setRoughPickupM(null);
      setPickup(place);
      if (!drop) setActive("drop");
    } else {
      setDrop(place);
    }
  }

  /** Show the pin at once, then fill in the address when the lookup returns. */
  async function placeAt(field: Field, point: LatLng) {
    setField(field, { ...point, address: "Finding address…" });
    setField(field, { ...point, address: await addressFor(point) });
  }

  function onMapClick(point: LatLng) {
    void placeAt(active, point);
  }

  function onPinDrag(pin: Field, point: LatLng) {
    setActive(pin);
    void placeAt(pin, point);
  }

  async function useMyLocation() {
    const found = await geo.locate();
    if (!found) return;
    const { accuracyM, ...point } = found;
    await placeAt("pickup", point);
    if (accuracyM > LOCATION_ACCURACY_WARN_M) {
      // Probably a laptop locating by Wi-Fi/IP: keep the pickup open for correction.
      setRoughPickupM(accuracyM);
      setActive("pickup");
    }
  }

  function swap() {
    setPickup(drop);
    setDrop(pickup);
  }

  return (
    <div className="-mx-4 -my-6 flex h-[calc(100dvh-6.5rem)] flex-col md:flex-row">
      <div className="relative h-[42%] shrink-0 md:order-2 md:h-full md:flex-1">
        <LazyMap
          pickup={pickup}
          drop={drop}
          route={estimate.data?.routeGeometry ?? null}
          onMapClick={onMapClick}
          onPinDrag={onPinDrag}
        />
        <div className="pointer-events-none absolute top-3 left-1/2 z-[500] -translate-x-1/2 rounded-full bg-white/95 px-3 py-1.5 text-xs font-medium text-zinc-700 shadow">
          Tap the map to set {active === "pickup" ? "pickup" : "drop"}
          {(pickup || drop) && " · drag pins to adjust"}
        </div>
      </div>

      <aside className="flex-1 space-y-4 overflow-y-auto bg-white p-4 md:order-1 md:w-[400px] md:flex-none md:border-r md:border-zinc-200">
        <h1 className="text-xl font-bold text-zinc-900">Where to?</h1>

        <div className="space-y-2">
          <PlaceField
            kind="pickup"
            value={pickup}
            active={active === "pickup"}
            onActivate={() => setActive("pickup")}
            onSelect={(p) => setField("pickup", p)}
            extraAction={
              <button
                type="button"
                onClick={useMyLocation}
                disabled={geo.loading}
                className="text-xs font-semibold text-emerald-700 hover:underline disabled:opacity-50"
              >
                {geo.loading ? "Locating…" : "◎ Use my current location"}
              </button>
            }
          />
          <PlaceField
            kind="drop"
            value={drop}
            active={active === "drop"}
            onActivate={() => setActive("drop")}
            onSelect={(p) => setField("drop", p)}
          />
          {geo.error && <p className="text-xs text-red-600">{geo.error}</p>}
          {roughPickupM != null && (
            <p role="status" className="rounded-lg bg-amber-50 p-2.5 text-xs text-amber-900">
              Your browser could only guess your location (within about{" "}
              {formatDistance(roughPickupM / 1000)}). Check the green pin: drag it, tap the map, or
              search your pickup above.
            </p>
          )}
          {pickup && drop && (
            <button
              type="button"
              onClick={swap}
              className="text-xs font-semibold text-zinc-600 hover:underline"
            >
              ⇅ Swap pickup and drop
            </button>
          )}
        </div>

        {!pickup || !drop ? (
          <p className="rounded-xl bg-zinc-50 p-4 text-sm text-zinc-600">
            Set a pickup and a drop to see prices for Bike, Auto and Car.
          </p>
        ) : estimate.isPending ? (
          <div className="space-y-2" aria-label="Loading fares">
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-16 animate-pulse rounded-xl bg-zinc-100" />
            ))}
          </div>
        ) : estimate.isError ? (
          <Alert>
            {estimate.error.message}{" "}
            <button className="font-semibold underline" onClick={() => estimate.refetch()}>
              Retry
            </button>
          </Alert>
        ) : (
          <section className="space-y-3">
            <p className="text-sm text-zinc-600">
              {formatDistance(estimate.data.distanceKm)} · about{" "}
              {formatDuration(estimate.data.durationMin)}
            </p>
            <div className="space-y-2">
              {estimate.data.options.map((o) => (
                <VehicleOption
                  key={o.vehicleType}
                  option={o}
                  selected={vehicle === o.vehicleType}
                  onSelect={() => setVehicle(o.vehicleType)}
                />
              ))}
            </div>
            {request.isError && <Alert>{request.error.message}</Alert>}
            <Button
              className="w-full"
              loading={request.isPending}
              onClick={() => request.mutate()}
              disabled={
                pickup.address === "Finding address…" || drop.address === "Finding address…"
              }
            >
              Request {vehicle.toLowerCase()}
            </Button>
            <p className="text-center text-xs text-zinc-500">
              Fares are calculated on the server. Cash payment.
            </p>
          </section>
        )}
      </aside>
    </div>
  );
}
