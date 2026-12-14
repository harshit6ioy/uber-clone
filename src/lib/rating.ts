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
