// Running average without re-reading every rating:
// newAvg = (oldAvg * count + score) / (count + 1)
// The database does the same math in one UPDATE (see rateRide in rides.ts),
// so two ratings landing together can't overwrite each other.
export function nextAverage(avg: number, count: number, score: number): number {
  return (avg * count + score) / (count + 1);
}

/** 4.666… → "4.7", count 0 → "New" */
export function formatRating(avg: number, count: number): string {
  return count === 0 ? "New" : avg.toFixed(1);
}

/**
 * Average rating of a group of drivers (e.g. the ones near your pickup), so the
 * rider can compare vehicle types before booking. Drivers with no ratings yet
 * are skipped; if nobody has a rating, the answer is null ("New").
 */
export function groupAverage(drivers: { ratingAvg: number; ratingCount: number }[]) {
  const rated = drivers.filter((driver) => driver.ratingCount > 0);
  if (rated.length === 0) return null;
  const sum = rated.reduce((total, driver) => total + driver.ratingAvg, 0);
  return Math.round((sum / rated.length) * 10) / 10;
}
