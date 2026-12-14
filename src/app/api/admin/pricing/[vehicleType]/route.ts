import { handle, ok } from "@/lib/api";
import { updatePricing } from "@/lib/admin";
import { requireRole } from "@/lib/auth-guard";
import { PricingRuleSchema, VehicleTypeParam } from "@/lib/validators/admin";

type Ctx = { params: Promise<{ vehicleType: string }> };

// PATCH /api/admin/pricing/:vehicleType { baseFare, perKm, perMin, minFare } (paise)
// New prices apply to new estimates and bookings; existing rides keep their upfront fare.
export const PATCH = handle(async (req, { params }: Ctx) => {
  await requireRole("ADMIN");
  const vehicleType = VehicleTypeParam.parse((await params).vehicleType);
  const rule = PricingRuleSchema.parse(await req.json().catch(() => ({})));
  return ok({ pricingRule: await updatePricing(vehicleType, rule) });
});
