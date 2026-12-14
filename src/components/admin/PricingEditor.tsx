"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { apiFetch } from "@/lib/api-client";
import { calculateFare, type PricingInput } from "@/lib/fare";
import { formatINR } from "@/lib/format";

type Rule = PricingInput & { vehicleType: "BIKE" | "AUTO" | "CAR"; updatedAt: string };
type Field = keyof PricingInput;

const FIELDS: { key: Field; label: string }[] = [
  { key: "baseFare", label: "Base fare" },
  { key: "perKm", label: "Per km" },
  { key: "perMin", label: "Per minute" },
  { key: "minFare", label: "Minimum fare" },
];
const NAME = { BIKE: "🏍️ Bike", AUTO: "🛺 Auto", CAR: "🚗 Car" } as const;
const SAMPLE = { km: 5, min: 15 };

// The form works in rupees (what admins think in); the API stores paise.
const toRupees = (paise: number) => String(paise / 100);
const toPaise = (rupees: string) => Math.round(Number(rupees) * 100);

function RuleCard({ rule }: { rule: Rule }) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState<Record<Field, string>>({
    baseFare: toRupees(rule.baseFare),
    perKm: toRupees(rule.perKm),
    perMin: toRupees(rule.perMin),
    minFare: toRupees(rule.minFare),
  });
  const parsed = Object.fromEntries(FIELDS.map((f) => [f.key, toPaise(form[f.key])])) as Record<
    Field,
    number
  >;
  const valid = FIELDS.every(
    (f) => form[f.key] !== "" && Number.isFinite(parsed[f.key]) && parsed[f.key] >= 0,
  );
  const dirty = FIELDS.some((f) => parsed[f.key] !== rule[f.key]);
  const save = useMutation({
    mutationFn: () =>
      apiFetch(`/api/admin/pricing/${rule.vehicleType}`, {
        method: "PATCH",
        body: JSON.stringify(parsed),
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["admin-pricing"] }),
  });

  return (
    <form
      className="space-y-3 rounded-xl border border-zinc-200 bg-white p-4"
      aria-label={`${rule.vehicleType} pricing`}
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate();
      }}
    >
      <h2 className="font-semibold text-zinc-900">{NAME[rule.vehicleType]}</h2>
      <div className="grid grid-cols-2 gap-3">
        {FIELDS.map((f) => (
          <label key={f.key} className="block space-y-1 text-sm">
            <span className="text-zinc-600">{f.label} (₹)</span>
            <input
              name={f.key}
              inputMode="decimal"
              value={form[f.key]}
              onChange={(e) => setForm({ ...form, [f.key]: e.target.value.replace(/[^\d.]/g, "") })}
              className="w-full rounded-xl border border-zinc-300 px-3 py-2 tabular-nums outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </label>
        ))}
      </div>
      <p className="text-sm text-zinc-600">
        A {SAMPLE.km} km, {SAMPLE.min} min trip costs{" "}
        <span className="font-semibold text-zinc-900">
          {valid ? formatINR(calculateFare(parsed, SAMPLE.km, SAMPLE.min)) : "–"}
        </span>
      </p>
      {save.isError && <Alert>{save.error.message}</Alert>}
      {save.isSuccess && !dirty && (
        <p className="text-sm text-emerald-700">Saved. New bookings use these prices.</p>
      )}
      <Button type="submit" className="w-full" disabled={!valid || !dirty} loading={save.isPending}>
        Save {rule.vehicleType.toLowerCase()} prices
      </Button>
    </form>
  );
}

export function PricingEditor() {
  const { data, isPending, isError, error } = useQuery({
    queryKey: ["admin-pricing"],
    queryFn: () => apiFetch<{ rules: Rule[] }>("/api/admin/pricing"),
  });
  if (isPending) return <div className="h-64 animate-pulse rounded-xl bg-zinc-100" />;
  if (isError) return <Alert>{error.message}</Alert>;
  return (
    <div className="grid gap-4 md:grid-cols-3">
      {data.rules.map((r) => (
        <RuleCard key={r.vehicleType} rule={r} />
      ))}
    </div>
  );
}
