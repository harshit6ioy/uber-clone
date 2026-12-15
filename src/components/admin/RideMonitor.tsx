"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import type { RideView } from "@/hooks/useRide";
import { apiFetch } from "@/lib/api-client";
import { formatDistance, formatINR } from "@/lib/format";

type Filter = "ACTIVE" | "" | "SCHEDULED" | "COMPLETED" | "CANCELLED" | "NO_DRIVER";
type Page = { items: RideView[]; page: number; limit: number; total: number };

const LIMIT = 20;
const FILTERS: { value: Filter; label: string }[] = [
  { value: "ACTIVE", label: "Active" },
  { value: "", label: "All" },
  { value: "SCHEDULED", label: "Scheduled" },
  { value: "COMPLETED", label: "Completed" },
  { value: "CANCELLED", label: "Cancelled" },
  { value: "NO_DRIVER", label: "No driver" },
];
const STATUS: Record<RideView["status"], { label: string; className: string }> = {
  SCHEDULED: { label: "Scheduled", className: "bg-brand-soft text-brand-ink" },
  REQUESTED: { label: "Searching", className: "bg-warn-soft text-warn" },
  ACCEPTED: { label: "Driver on the way", className: "bg-info-soft text-info" },
  ARRIVED: { label: "Driver arrived", className: "bg-info-soft text-info" },
  STARTED: { label: "On trip", className: "bg-info-soft text-info" },
  COMPLETED: { label: "Completed", className: "bg-success-soft text-success" },
  CANCELLED: { label: "Cancelled", className: "bg-sunken text-muted" },
  NO_DRIVER: { label: "No driver", className: "bg-sunken text-muted" },
};
const ICON = { BIKE: "🏍️", AUTO: "🛺", CAR: "🚗" } as const;
const when = new Intl.DateTimeFormat("en-IN", {
  day: "numeric",
  month: "short",
  hour: "numeric",
  minute: "2-digit",
});

function cancelText(r: RideView) {
  if (r.status !== "CANCELLED") return null;
  const who = r.cancelledBy === "SYSTEM" ? "system" : r.cancelledBy?.toLowerCase();
  return `Cancelled by ${who}${r.cancelReason ? `: ${r.cancelReason}` : ""}`;
}

export function RideMonitor() {
  const [filter, setFilter] = useState<Filter>("ACTIVE");
  const [page, setPage] = useState(1);
  const params = new URLSearchParams({ page: String(page), limit: String(LIMIT) });
  if (filter) params.set("status", filter);
  const { data, isPending, isError, error } = useQuery({
    queryKey: ["admin-rides", filter, page],
    queryFn: () => apiFetch<Page>(`/api/admin/rides?${params}`),
    placeholderData: keepPreviousData,
    refetchInterval: filter === "ACTIVE" || filter === "" ? 10_000 : false,
  });
  const pages = data ? Math.max(1, Math.ceil(data.total / LIMIT)) : 1;

  return (
    <div className="space-y-4">
      <div className="flex gap-1 overflow-x-auto rounded-xl bg-sunken p-1" role="tablist">
        {FILTERS.map((f) => (
          <button
            key={f.value}
            role="tab"
            aria-selected={filter === f.value}
            onClick={() => {
              setFilter(f.value);
              setPage(1);
            }}
            className={`flex-1 rounded-lg px-3 py-1.5 text-sm font-medium whitespace-nowrap ${filter === f.value ? "bg-surface text-ink shadow-sm" : "text-muted"}`}
          >
            {f.label}
          </button>
        ))}
      </div>
      {isError && <Alert>{error.message}</Alert>}
      {isPending ? (
        <div className="h-48 animate-pulse rounded-xl bg-sunken" />
      ) : (
        data && (
          <>
            <p className="text-sm text-muted">
              {data.total} ride{data.total === 1 ? "" : "s"}
              {filter === "ACTIVE" ? " in progress · refreshes every 10 s" : ""}
            </p>
            {data.items.length === 0 ? (
              <p className="rounded-xl border border-dashed border-line-strong p-6 text-center text-sm text-muted">
                {filter === "ACTIVE" ? "No rides in progress right now." : "No rides here yet."}
              </p>
            ) : (
              <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
                {data.items.map((r) => (
                  <li key={r.id} className="grid gap-2 p-3 text-sm md:grid-cols-[1fr_auto]">
                    <div className="min-w-0">
                      <p className="text-xs text-muted">
                        {when.format(new Date(r.requestedAt))} · {ICON[r.vehicleType]}{" "}
                        {formatDistance(r.distanceKm)} ·{" "}
                        <span className="font-mono">{r.id.slice(-6)}</span>
                      </p>
                      <p className="truncate text-ink">{r.pickup.address}</p>
                      <p className="truncate text-muted">→ {r.drop.address}</p>
                      <p className="mt-1 text-xs text-muted">
                        Rider: {r.rider.name}
                        {r.rider.phone ? ` (${r.rider.phone})` : ""} · Driver:{" "}
                        {r.driver
                          ? `${r.driver.name} · ${r.driver.vehicleNo}`
                          : r.status === "REQUESTED"
                            ? "searching…"
                            : "none"}
                      </p>
                      {cancelText(r) && <p className="text-xs text-muted">{cancelText(r)}</p>}
                      {r.rating && (
                        <p className="text-xs text-warn">
                          {"★".repeat(r.rating.score)}
                          {r.rating.comment ? ` “${r.rating.comment}”` : ""}
                        </p>
                      )}
                    </div>
                    <div className="flex items-center justify-between gap-2 md:flex-col md:items-end md:justify-start">
                      <span
                        className={`rounded-full px-2 py-0.5 text-xs font-medium ${STATUS[r.status].className}`}
                      >
                        {STATUS[r.status].label}
                      </span>
                      <span className="font-bold text-ink">{formatINR(r.fare)}</span>
                    </div>
                  </li>
                ))}
              </ul>
            )}
            {pages > 1 && (
              <div className="flex items-center justify-between">
                <Button variant="secondary" disabled={page === 1} onClick={() => setPage(page - 1)}>
                  Previous
                </Button>
                <span className="text-sm text-muted">
                  Page {page} of {pages}
                </span>
                <Button
                  variant="secondary"
                  disabled={page >= pages}
                  onClick={() => setPage(page + 1)}
                >
                  Next
                </Button>
              </div>
            )}
          </>
        )
      )}
    </div>
  );
}
