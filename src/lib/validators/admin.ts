import { z } from "zod";
import { Pagination, VehicleType } from "./common";
import { RideStatusEnum } from "./ride";

export const AdminUsersQuery = Pagination.extend({
  role: z.enum(["RIDER", "DRIVER", "ADMIN"]).optional(),
  q: z.string().trim().max(100).optional(),
});

export const SetUserActiveSchema = z.object({ isActive: z.boolean() });

// "ACTIVE" is a shortcut for every in-progress status.
export const AdminRidesQuery = Pagination.extend({
  status: z.union([RideStatusEnum, z.literal("ACTIVE")]).optional(),
});

const Paise = z.number().int().min(0).max(1_000_000); // up to ₹10,000

export const PricingRuleSchema = z.object({
  baseFare: Paise,
  perKm: Paise,
  perMin: Paise,
  minFare: Paise.min(100, "Minimum fare must be at least ₹1"),
});

export const VehicleTypeParam = VehicleType;
