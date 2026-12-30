// Fare = max(minFare, base + perKm × km + perMin × min) × surge, in paise.
// Pure functions: no DB access, easy to unit test and explain.

export function calculateFare(rule, distanceKm, durationMin, surge = 1) {
  if (distanceKm < 0 || durationMin < 0 || surge < 1) throw new Error("Invalid fare input");
  const raw = rule.baseFare + rule.perKm * distanceKm + rule.perMin * durationMin;
  const withSurge = Math.max(rule.minFare, raw) * surge;
  return Math.ceil(withSurge / 100) * 100; // round UP to the whole rupee, still in paise
}
