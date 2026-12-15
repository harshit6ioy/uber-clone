import type { FareOption } from "@/lib/fare-estimate";
import { formatINR } from "@/lib/format";

const VEHICLES = {
  BIKE: { name: "Bike", icon: "🏍️", seats: "1 rider" },
  AUTO: { name: "Auto", icon: "🛺", seats: "Up to 3" },
  CAR: { name: "Car", icon: "🚗", seats: "Up to 4" },
} as const;

export function VehicleOption({
  option,
  boostPaise = 0,
  selected,
  onSelect,
}: {
  option: FareOption;
  boostPaise?: number;
  selected: boolean;
  onSelect: () => void;
}) {
  const v = VEHICLES[option.vehicleType];
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={selected}
      className={`flex w-full items-center gap-3 rounded-xl border p-3 text-left transition ${selected ? "border-ink bg-brand-soft ring-1 ring-ink" : "border-line hover:bg-sunken"}`}
    >
      <span className="text-2xl" aria-hidden>
        {v.icon}
      </span>
      <span className="flex-1">
        <span className="block text-sm font-semibold text-ink">{v.name}</span>
        <span className="block text-xs text-muted">
          {v.seats} ·{" "}
          {option.nearbyDrivers > 0
            ? `${option.nearbyDrivers} nearby`
            : "no drivers nearby right now"}
          {option.nearbyRating != null && ` · ★ ${option.nearbyRating.toFixed(1)} avg`}
        </span>
      </span>
      <span className="text-base font-bold text-ink">{formatINR(option.fare + boostPaise)}</span>
    </button>
  );
}
