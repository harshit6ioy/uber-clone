import { AppError, handle, ok } from "@/lib/api";
import { requireUser } from "@/lib/auth-guard";
import { reverseGeocode } from "@/lib/geocode";
import { createRateLimiter } from "@/lib/rate-limit";
import { GeoReverseQuery } from "@/lib/validators/geo";

const limiter = createRateLimiter({ limit: 30, windowMs: 60_000 });

// GET /api/geocode/reverse?lat=&lng=  → readable address for a map tap
export const GET = handle(async (req) => {
  const user = await requireUser();
  if (!limiter(user.id).allowed)
    throw new AppError("RATE_LIMITED", "Too many lookups. Wait a minute.");
  const { lat, lng } = GeoReverseQuery.parse(Object.fromEntries(new URL(req.url).searchParams));
  const place = await reverseGeocode(lat, lng);
  return ok({ label: place.label });
});
