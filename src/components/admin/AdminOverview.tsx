"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { Alert } from "@/components/ui/Alert";
import { apiFetch } from "@/lib/api-client";
import { formatINR } from "@/lib/format";

type Stats = {
  users: { riders: number; drivers: number };
  drivers: { pending: number; approved: number; online: number };
  rides: { today: number; completedToday: number; cancelledToday: number; active: number };
  revenueToday: number;
  ridesByStatus: Record<string, number>;
  last7Days: { date: string; rides: number; completed: number; revenue: number }[];
};

const STATUS_LABEL: Record<string, string> = {
  REQUESTED: "Searching",
  ACCEPTED: "Driver on the way",
  ARRIVED: "Driver arrived",
  STARTED: "On trip",
  COMPLETED: "Completed",
  CANCELLED: "Cancelled",
  NO_DRIVER: "No driver",
};

const day = new Intl.DateTimeFormat("en-IN", { weekday: "short", day: "numeric", timeZone: "UTC" });

function Tile({
  label,
  value,
  sub,
  href,
  highlight,
}: {
  label: string;
  value: string | number;
  sub?: string;
  href?: string;
  highlight?: boolean;
}) {
  const body = (
    <>
      <p className="text-xs text-zinc-500">{label}</p>
      <p className="mt-1 text-2xl font-bold text-zinc-900 tabular-nums">{value}</p>
      {sub && <p className="text-xs text-zinc-500">{sub}</p>}
    </>
  );
  const cls = `block rounded-xl border bg-white p-3 ${highlight ? "border-amber-300 bg-amber-50" : "border-zinc-200"}`;
  return href ? (
    <Link href={href} className={`${cls} transition hover:shadow-sm`}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  );
}

export function AdminOverview() {
  const { data, isPending, isError, error, dataUpdatedAt } = useQuery({
    queryKey: ["admin-stats"],
    queryFn: () => apiFetch<Stats>("/api/admin/stats"),
    refetchInterval: 10_000, // "live enough" without sockets for admin
  });

  if (isPending) return <div className="h-64 animate-pulse rounded-xl bg-zinc-100" />;
  if (isError) return <Alert>{error.message}</Alert>;

  const maxRevenue = Math.max(1, ...data.last7Days.map((d) => d.revenue));
  const weekRevenue = data.last7Days.reduce((n, d) => n + d.revenue, 0);
  const weekRides = data.last7Days.reduce((n, d) => n + d.rides, 0);

  return (
    <div className="space-y-6">
      <section aria-label="Today" className="space-y-2">
        <h2 className="text-sm font-semibold text-zinc-700">Today</h2>
        <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
          <Tile label="Revenue" value={formatINR(data.revenueToday)} sub="completed trips, cash" />
          <Tile
            label="Rides requested"
            value={data.rides.today}
            sub={`${data.rides.completedToday} completed · ${data.rides.cancelledToday} cancelled`}
          />
          <Tile label="Active right now" value={data.rides.active} href="/admin/rides" />
          <Tile
            label="Drivers online"
            value={data.drivers.online}
            sub={`of ${data.drivers.approved} approved`}
          />
        </div>
      </section>

      <section aria-label="People" className="space-y-2">
        <h2 className="text-sm font-semibold text-zinc-700">People</h2>
        <div className="grid grid-cols-3 gap-2">
          <Tile label="Riders" value={data.users.riders} href="/admin/users" />
          <Tile label="Drivers" value={data.users.drivers} href="/admin/users" />
          <Tile
            label="Waiting for approval"
            value={data.drivers.pending}
            href="/admin/drivers"
            highlight={data.drivers.pending > 0}
          />
        </div>
      </section>

      <div className="grid gap-6 md:grid-cols-2">
        <section aria-label="Last 7 days" className="space-y-2">
          <h2 className="text-sm font-semibold text-zinc-700">
            Last 7 days · {formatINR(weekRevenue)} from {weekRides} ride
            {weekRides === 1 ? "" : "s"}
          </h2>
          <ul className="space-y-1.5 rounded-xl border border-zinc-200 bg-white p-3">
            {data.last7Days.map((d) => (
              <li key={d.date} className="flex items-center gap-3 text-sm">
                <span className="w-16 shrink-0 text-zinc-600">
                  {day.format(new Date(`${d.date}T00:00:00Z`))}
                </span>
                <div className="h-2 flex-1 rounded-full bg-zinc-100">
                  <div
                    className="h-2 rounded-full bg-emerald-500"
                    style={{ width: `${(d.revenue / maxRevenue) * 100}%` }}
                  />
                </div>
                <span className="w-16 shrink-0 text-right font-medium text-zinc-900 tabular-nums">
                  {formatINR(d.revenue)}
                </span>
                <span className="w-14 shrink-0 text-right text-xs text-zinc-500">
                  {d.rides} ride{d.rides === 1 ? "" : "s"}
                </span>
              </li>
            ))}
          </ul>
        </section>

        <section aria-label="All rides by status" className="space-y-2">
          <h2 className="text-sm font-semibold text-zinc-700">All rides by status</h2>
          <dl className="grid grid-cols-2 gap-x-4 gap-y-1.5 rounded-xl border border-zinc-200 bg-white p-3 text-sm">
            {Object.entries(data.ridesByStatus).map(([status, count]) => (
              <div key={status} className="contents">
                <dt className="text-zinc-600">{STATUS_LABEL[status] ?? status}</dt>
                <dd className="text-right font-medium text-zinc-900 tabular-nums">{count}</dd>
              </div>
            ))}
          </dl>
        </section>
      </div>
      <p className="text-xs text-zinc-400">
        Refreshes every 10 seconds · updated {new Date(dataUpdatedAt).toLocaleTimeString("en-IN")}
      </p>
    </div>
  );
}
