import { localDate } from "@/lib/earnings";

const DAY_MS = 86_400_000;

type RideRow = {
  status: string;
  fare: number;
  requestedAt: Date;
  completedAt: Date | null;
};

/**
 * One row per local (India-time) day for the last `days` days, oldest first,
 * with zeros for quiet days so the chart has no gaps.
 * Rides count by request day; revenue counts completed fares by completion day.
 */
export function dailySeries(rows: RideRow[], days: number, now = new Date()) {
  const series = new Map<
    string,
    { date: string; rides: number; completed: number; revenue: number }
  >();
  for (let i = days - 1; i >= 0; i--) {
    const date = localDate(new Date(now.getTime() - i * DAY_MS));
    series.set(date, { date, rides: 0, completed: 0, revenue: 0 });
  }
  for (const r of rows) {
    const asked = series.get(localDate(r.requestedAt));
    if (asked) asked.rides += 1;
    if (r.status === "COMPLETED" && r.completedAt) {
      const done = series.get(localDate(r.completedAt));
      if (done) {
        done.completed += 1;
        done.revenue += r.fare;
      }
    }
  }
  return [...series.values()];
}
