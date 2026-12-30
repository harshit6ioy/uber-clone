import { prisma } from "@/lib/prisma";

export const VEHICLE_TYPES = ["BIKE", "AUTO", "CAR"];

export async function getPricingRules() {
  const rules = await prisma.pricingRule.findMany();
  if (rules.length !== VEHICLE_TYPES.length) {
    throw new Error("Pricing rules missing. Run `npm run db:seed`.");
  }
  return Object.fromEntries(rules.map((r) => [r.vehicleType, r]));
}
