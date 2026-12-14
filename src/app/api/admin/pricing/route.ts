import { handle, ok } from "@/lib/api";
import { requireRole } from "@/lib/auth-guard";
import { getPricingRules, VEHICLE_TYPES } from "@/lib/pricing";

// GET /api/admin/pricing → current rule per vehicle type (paise)
export const GET = handle(async () => {
  await requireRole("ADMIN");
  const rules = await getPricingRules();
  return ok({
    rules: VEHICLE_TYPES.map((t) => {
      const { vehicleType, baseFare, perKm, perMin, minFare, updatedAt } = rules[t];
      return { vehicleType, baseFare, perKm, perMin, minFare, updatedAt };
    }),
  });
});
