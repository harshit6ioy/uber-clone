import { AppError, handle, ok } from "@/lib/api";
import { requireUser } from "@/lib/auth-guard";
import { searchPlaces } from "@/lib/geocode";
import { createRateLimiter } from "@/lib/rate-limit";
import { GeoSearchQuery } from "@/lib/validators/geo";

const limiter = createRateLimiter({ limit: 30, windowMs: 60_000 });

// GET /api/geocode/search?q=  → up to 5 places (Nominatim, cached + throttled)
export const GET = handle(async (req) => {
  const user = await requireUser();
  if (!limiter(user.id).allowed)
    throw new AppError("RATE_LIMITED", "Too many searches. Wait a minute.");
  const { q } = GeoSearchQuery.parse(Object.fromEntries(new URL(req.url).searchParams));
  return ok({ results: await searchPlaces(q) });
});
