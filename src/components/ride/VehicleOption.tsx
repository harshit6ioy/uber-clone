import type { FareOption } from "@/lib/fare-estimate";
import { formatINR } from "@/lib/format";

const VEHICLES = {
  BIKE: { name: "Bike", icon: "🏍️", seats: "1 rider" },
  AUTO: { name: "Auto", icon: "🛺", seats: "Up to 3" },
  CAR: { name: "Car", icon: "🚗", seats: "Up to 4" },
} as const;

export function VehicleOption({
  option,
  selected,
  onSelect,
}: {
  option: FareOption;
  selected: boolean;
  onSelect: () => void;
}) {
  const v = VEHICLES[option.vehicleType];
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={selected}
      className={`flex w-full items-center gap-3 rounded-xl border p-3 text-left transition ${selected ? "border-emerald-600 bg-emerald-50 ring-1 ring-emerald-600" : "border-zinc-200 hover:bg-zinc-50"}`}
    >
      <span className="text-2xl" aria-hidden>
        {v.icon}
      </span>
      <span className="flex-1">
        <span className="block text-sm font-semibold text-zinc-900">{v.name}</span>
        <span className="block text-xs text-zinc-500">
          {v.seats} ·{" "}
          {option.nearbyDrivers > 0
            ? `${option.nearbyDrivers} nearby`
            : "no drivers nearby right now"}
        </span>
      </span>
      <span className="text-base font-bold text-zinc-900">{formatINR(option.fare)}</span>
    </button>
  );
}
