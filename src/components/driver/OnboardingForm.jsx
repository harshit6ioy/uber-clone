"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { DRIVER_ME_KEY } from "@/hooks/useDriverMe";
import { apiFetch, ApiClientError } from "@/lib/api-client";
import { OnboardSchema } from "@/lib/validators/driver";

const TYPES = [
  { value: "BIKE", label: "Bike", icon: "🏍️" },
  { value: "AUTO", label: "Auto", icon: "🛺" },
  { value: "CAR", label: "Car", icon: "🚗" },
];

export function OnboardingForm({ previous }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [vehicleType, setVehicleType] = useState(previous?.vehicleType ?? "CAR");
  const [errors, setErrors] = useState({});
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);

  async function onSubmit(e) {
    e.preventDefault();
    const form = Object.fromEntries(new FormData(e.currentTarget));
    const parsed = OnboardSchema.safeParse({ ...form, vehicleType });
    if (!parsed.success) {
      const flat = parsed.error.flatten().fieldErrors;
      setErrors({ vehicleNo: flat.vehicleNo?.[0], vehicleName: flat.vehicleName?.[0] });
      return;
    }
    setErrors({});
    setError(null);
    setLoading(true);
    try {
      await apiFetch("/api/driver/onboard", { method: "POST", body: JSON.stringify(parsed.data) });
      await queryClient.invalidateQueries({ queryKey: DRIVER_ME_KEY });
      router.replace("/driver");
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Couldn't save. Try again.");
      setLoading(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4" noValidate>
      {error && <Alert>{error}</Alert>}
      <fieldset>
        <legend className="mb-1.5 text-sm font-medium text-ink-soft">Vehicle type</legend>
        <div className="grid grid-cols-3 gap-2">
          {TYPES.map((t) => (
            <button
              key={t.value}
              type="button"
              aria-pressed={vehicleType === t.value}
              onClick={() => setVehicleType(t.value)}
              className={`rounded-xl border p-3 text-center transition ${vehicleType === t.value ? "border-ink bg-brand-soft ring-1 ring-ink" : "border-line-strong hover:bg-sunken"}`}
            >
              <span className="block text-2xl" aria-hidden>
                {t.icon}
              </span>
              <span className="text-sm font-semibold text-ink">{t.label}</span>
            </button>
          ))}
        </div>
      </fieldset>
      <Input
        label="Vehicle number"
        name="vehicleNo"
        placeholder="DL01AB1234"
        autoCapitalize="characters"
        defaultValue={previous?.vehicleNo}
        error={errors.vehicleNo}
      />
      <Input
        label="Make and model"
        name="vehicleName"
        placeholder="e.g. Maruti Swift, Bajaj RE, Honda Activa"
        defaultValue={previous?.vehicleName}
        error={errors.vehicleName}
      />
      <Button type="submit" loading={loading} className="w-full">
        {previous ? "Resubmit for approval" : "Submit for approval"}
      </Button>
      <p className="text-xs text-muted">An admin checks your details before you can go online.</p>
    </form>
  );
}
