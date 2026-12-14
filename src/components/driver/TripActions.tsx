"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { rideKey, type RideView } from "@/hooks/useRide";
import { apiFetch } from "@/lib/api-client";
import { formatINR } from "@/lib/format";

type Step = "arrived" | "start" | "complete";

/** The one next action for the driver: Arrived → Start with OTP → Complete. */
export function TripActions({ ride }: { ride: RideView }) {
  const queryClient = useQueryClient();
  const [otp, setOtp] = useState("");
  const [confirmComplete, setConfirmComplete] = useState(false);
  const step = useMutation({
    mutationFn: (s: Step) =>
      apiFetch<{ ride: RideView }>(`/api/rides/${ride.id}/${s}`, {
        method: "POST",
        body: JSON.stringify(s === "start" ? { otp } : {}),
      }),
    onSuccess: (d) => {
      queryClient.setQueryData(rideKey(ride.id), d.ride);
      setOtp("");
      setConfirmComplete(false);
    },
  });
  const error = step.isError && <Alert>{step.error.message}</Alert>;

  if (ride.status === "ACCEPTED") {
    return (
      <div className="space-y-2">
        {error}
        <Button className="w-full" loading={step.isPending} onClick={() => step.mutate("arrived")}>
          I&apos;ve arrived at pickup
        </Button>
      </div>
    );
  }

  if (ride.status === "ARRIVED") {
    return (
      <form
        className="space-y-2 rounded-xl border border-zinc-200 p-3"
        onSubmit={(e) => {
          e.preventDefault();
          step.mutate("start");
        }}
      >
        <label htmlFor="otp" className="block text-sm font-semibold text-zinc-900">
          Ask the rider for their 4-digit OTP
        </label>
        <input
          id="otp"
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={4}
          value={otp}
          onChange={(e) => setOtp(e.target.value.replace(/\D/g, "").slice(0, 4))}
          className="w-full rounded-xl border border-zinc-300 px-3 py-3 text-center font-mono text-3xl tracking-[0.5em] focus:border-emerald-600 focus:outline-none"
          placeholder="••••"
          aria-describedby={step.isError ? "otp-error" : undefined}
        />
        <div id="otp-error">{error}</div>
        <Button
          type="submit"
          className="w-full"
          disabled={otp.length !== 4}
          loading={step.isPending}
        >
          Start trip
        </Button>
      </form>
    );
  }

  if (ride.status === "STARTED") {
    return (
      <div className="space-y-2">
        {error}
        {confirmComplete ? (
          <div className="flex gap-2">
            <Button
              className="flex-1"
              loading={step.isPending}
              onClick={() => step.mutate("complete")}
            >
              Yes, complete · collect {formatINR(ride.fare)}
            </Button>
            <Button variant="secondary" onClick={() => setConfirmComplete(false)}>
              Not yet
            </Button>
          </div>
        ) : (
          <Button className="w-full" onClick={() => setConfirmComplete(true)}>
            Complete trip
          </Button>
        )}
      </div>
    );
  }

  return null;
}
