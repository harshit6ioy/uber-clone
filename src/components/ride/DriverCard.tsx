import type { RideView } from "@/hooks/useRide";

const ICON = { BIKE: "🏍️", AUTO: "🛺", CAR: "🚗" } as const;

export function DriverCard({ driver }: { driver: NonNullable<RideView["driver"]> }) {
  return (
    <div className="flex items-center gap-3 rounded-xl border border-line p-3">
      <span
        className="flex h-12 w-12 items-center justify-center rounded-full bg-sunken text-2xl"
        aria-hidden
      >
        {ICON[driver.vehicleType]}
      </span>
      <div className="min-w-0 flex-1">
        <p className="font-semibold text-ink">{driver.name}</p>
        <p className="truncate text-sm text-muted">
          {driver.vehicleName} · <span className="font-mono">{driver.vehicleNo}</span>
        </p>
        <p className="text-xs text-muted">
          {driver.rating.count > 0
            ? `★ ${driver.rating.avg.toFixed(1)} (${driver.rating.count})`
            : "New driver"}
        </p>
      </div>
      {driver.phone && (
        <a
          href={`tel:${driver.phone}`}
          className="rounded-full border border-line-strong px-3 py-2 text-sm font-semibold text-ink hover:bg-sunken"
        >
          Call
        </a>
      )}
    </div>
  );
}
