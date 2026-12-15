"use client";

import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Alert } from "@/components/ui/Alert";
import { apiFetch } from "@/lib/api-client";
import type { EarningsRange } from "@/lib/earnings";
import { formatINR } from "@/lib/format";
import { formatRating } from "@/lib/rating";

type Earnings = {
  range: EarningsRange;
  total: number;
  rideCount: number;
  avgFare: number;
  daily: { date: string; amount: number; rides: number }[];
  ratingAvg: number;
  ratingCount: number;
};

const RANGES: { value: EarningsRange; label: string }[] = [
  { value: "today", label: "Today" },
  { value: "week", label: "7 days" },
  { value: "month", label: "30 days" },
  { value: "all", label: "All time" },
];

const dayLabel = new Intl.DateTimeFormat("en-IN", {
  weekday: "short",
  day: "numeric",
  month: "short",
  timeZone: "UTC", // the date string is already the India-time day
});

function Tile({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-xl border border-line bg-surface p-3">
      <p className="text-xs text-muted">{label}</p>
      <p className="mt-1 text-xl font-bold text-ink tabular-nums">{value}</p>
      {sub && <p className="text-xs text-muted">{sub}</p>}
    </div>
  );
}

export function EarningsView() {
  const [range, setRange] = useState<EarningsRange>("week");
  const { data, isPending, isError, error } = useQuery({
    queryKey: ["earnings", range],
    queryFn: () => apiFetch<Earnings>(`/api/driver/earnings?range=${range}`),
  });
  const max = data ? Math.max(1, ...data.daily.map((d) => d.amount)) : 1;

  return (
    <div className="space-y-4">
      <div className="flex gap-1 rounded-xl bg-sunken p-1" role="tablist" aria-label="Period">
        {RANGES.map((r) => (
          <button
            key={r.value}
            role="tab"
            aria-selected={range === r.value}
            onClick={() => setRange(r.value)}
            className={`flex-1 rounded-lg px-2 py-1.5 text-sm font-medium transition ${
              range === r.value ? "bg-surface text-ink shadow-sm" : "text-muted"
            }`}
          >
            {r.label}
          </button>
        ))}
      </div>

      {isError && <Alert>{error.message}</Alert>}
      {isPending ? (
        <div className="h-40 animate-pulse rounded-xl bg-sunken" />
      ) : (
        data && (
          <>
            <div className="rounded-xl bg-ink p-4 text-canvas">
              <p className="text-sm text-canvas/70">You earned</p>
              <p className="text-4xl font-bold tabular-nums">{formatINR(data.total)}</p>
              <p className="text-sm text-canvas/70">
                from {data.rideCount} completed trip{data.rideCount === 1 ? "" : "s"} · cash
              </p>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <Tile label="Trips" value={String(data.rideCount)} />
              <Tile label="Avg fare" value={data.rideCount ? formatINR(data.avgFare) : "–"} />
              <Tile
                label="Rating"
                value={formatRating(data.ratingAvg, data.ratingCount)}
                sub={`${data.ratingCount} rating${data.ratingCount === 1 ? "" : "s"}`}
              />
            </div>

            {data.daily.length === 0 ? (
              <p className="rounded-xl border border-dashed border-line-strong p-6 text-center text-sm text-muted">
                No completed trips in this period yet.
              </p>
            ) : (
              <ul className="space-y-2" aria-label="Earnings by day">
                {data.daily.map((d) => (
                  <li key={d.date} className="rounded-xl border border-line bg-surface p-3">
                    <div className="flex items-baseline justify-between text-sm">
                      <span className="font-medium text-ink">
                        {dayLabel.format(new Date(`${d.date}T00:00:00Z`))}
                      </span>
                      <span className="font-semibold text-ink tabular-nums">
                        {formatINR(d.amount)}
                      </span>
                    </div>
                    <div className="mt-2 flex items-center gap-2">
                      <div className="h-2 flex-1 rounded-full bg-sunken">
                        <div
                          className="h-2 rounded-full bg-brand"
                          style={{ width: `${(d.amount / max) * 100}%` }}
                        />
                      </div>
                      <span className="w-14 text-right text-xs text-muted">
                        {d.rides} trip{d.rides === 1 ? "" : "s"}
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </>
        )
      )}
    </div>
  );
}
