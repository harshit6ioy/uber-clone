import type { RideView } from "@/hooks/useRide";

const ICON = { BIKE: "🏍️", AUTO: "🛺", CAR: "🚗" } as const;

export function DriverCard({ driver }: { driver: NonNullable<RideView["driver"]> }) {
  return (
    <div className="flex items-center gap-3 rounded-xl border border-zinc-200 p-3">
      <span
        className="flex h-12 w-12 items-center justify-center rounded-full bg-zinc-100 text-2xl"
        aria-hidden
      >
        {ICON[driver.vehicleType]}
      </span>
      <div className="min-w-0 flex-1">
        <p className="font-semibold text-zinc-900">{driver.name}</p>
        <p className="truncate text-sm text-zinc-600">
          {driver.vehicleName} · <span className="font-mono">{driver.vehicleNo}</span>
        </p>
        <p className="text-xs text-zinc-500">
          {driver.rating.count > 0
            ? `★ ${driver.rating.avg.toFixed(1)} (${driver.rating.count})`
            : "New driver"}
        </p>
      </div>
      {driver.phone && (
        <a
          href={`tel:${driver.phone}`}
          className="rounded-full border border-zinc-300 px-3 py-2 text-sm font-semibold text-zinc-800 hover:bg-zinc-50"
        >
          Call
        </a>
      )}
    </div>
  );
}
