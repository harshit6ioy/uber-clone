import { APP_TZ_OFFSET_MIN } from "@/lib/constants";

export const EARNINGS_RANGES = ["today", "week", "month", "all"] as const;
export type EarningsRange = (typeof EARNINGS_RANGES)[number];

const DAY_MS = 86_400_000;
const OFFSET_MS = APP_TZ_OFFSET_MIN * 60_000;

/** "YYYY-MM-DD" of the instant in app time (IST). */
export function localDate(d: Date): string {
  return new Date(d.getTime() + OFFSET_MS).toISOString().slice(0, 10);
}

/** Start of the range in app time: today = since local midnight, week = last 7 days incl. today. */
export function rangeStart(range: EarningsRange, now = new Date()): Date | null {
  if (range === "all") return null;
  const localMidnight = Math.floor((now.getTime() + OFFSET_MS) / DAY_MS) * DAY_MS - OFFSET_MS;
  const days = range === "today" ? 0 : range === "week" ? 6 : 29;
  return new Date(localMidnight - days * DAY_MS);
}

type Trip = { fare: number; completedAt: Date | null };

/** Totals plus one row per day that had trips, newest first. Money stays in paise. */
export function summarize(trips: Trip[]) {
  const byDay = new Map<string, { amount: number; rides: number }>();
  let total = 0;
  for (const t of trips) {
    if (!t.completedAt) continue;
    total += t.fare;
    const key = localDate(t.completedAt);
    const day = byDay.get(key) ?? { amount: 0, rides: 0 };
    day.amount += t.fare;
    day.rides += 1;
    byDay.set(key, day);
  }
  const rideCount = [...byDay.values()].reduce((n, d) => n + d.rides, 0);
  const daily = [...byDay.entries()]
    .sort(([a], [b]) => (a < b ? 1 : -1))
    .map(([date, d]) => ({ date, ...d }));
  return { total, rideCount, avgFare: rideCount ? Math.round(total / rideCount) : 0, daily };
}
