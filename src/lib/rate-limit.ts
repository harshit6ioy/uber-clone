// Simple fixed-window rate limiter kept in memory.
// Best-effort only: on serverless each instance has its own memory.
// Production answer: a shared store such as Redis/Upstash (see README section 15).

type Bucket = { count: number; resetAt: number };

export function createRateLimiter(opts: { limit: number; windowMs: number }) {
  const buckets = new Map<string, Bucket>();

  return function check(key: string, now = Date.now()) {
    const bucket = buckets.get(key);
    if (!bucket || bucket.resetAt <= now) {
      buckets.set(key, { count: 1, resetAt: now + opts.windowMs });
      if (buckets.size > 10_000) prune(now);
      return { allowed: true, remaining: opts.limit - 1 };
    }
    bucket.count += 1;
    const allowed = bucket.count <= opts.limit;
    return { allowed, remaining: Math.max(0, opts.limit - bucket.count) };
  };

  function prune(now: number) {
    for (const [k, b] of buckets) if (b.resetAt <= now) buckets.delete(k);
  }
}

/** Best-guess client IP for rate-limit keys. */
export function clientIp(req: Request): string {
  return req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
}

export const registerLimiter = createRateLimiter({ limit: 5, windowMs: 15 * 60_000 });
export const loginLimiter = createRateLimiter({ limit: 10, windowMs: 15 * 60_000 });
// Per-user limits for endpoints that call free public services (OSRM) or create rows.
export const fareEstimateLimiter = createRateLimiter({ limit: 30, windowMs: 60_000 });
export const rideRequestLimiter = createRateLimiter({ limit: 10, windowMs: 10 * 60_000 });
