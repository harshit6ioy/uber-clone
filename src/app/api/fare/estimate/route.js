import { AppError, handle, ok } from "@/lib/api";
import { requireRole } from "@/lib/auth-guard";
import { estimateFares } from "@/lib/fare-estimate";
import { fareEstimateLimiter } from "@/lib/rate-limit";
import { FareEstimateSchema } from "@/lib/validators/geo";

// POST /api/fare/estimate { pickup: {lat,lng}, drop: {lat,lng} }
// → distance, duration, route line and a server-computed fare per vehicle type.
export const POST = handle(async (req) => {
  const user = await requireRole("RIDER");
  if (!fareEstimateLimiter(user.id).allowed) {
    throw new AppError("RATE_LIMITED", "Too many price checks. Wait a minute.");
  }
  const input = FareEstimateSchema.parse(await req.json());
  return ok(await estimateFares(input));
});
