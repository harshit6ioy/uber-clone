import { z } from "zod";
import { Pagination, Point, VehicleType } from "./common";

/** "dl 01 ab-1234" → "DL01AB1234" (stored form, unique in the DB). */
export function normalizeVehicleNo(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

export const OnboardSchema = z.object({
  vehicleType: VehicleType,
  vehicleNo: z
    .string()
    .transform(normalizeVehicleNo)
    .pipe(
      z
        .string()
        .min(4, "Enter a valid vehicle number")
        .max(15, "Enter a valid vehicle number")
        .regex(/^[A-Z]{2}\d/, "Should start with the state code, e.g. DL01AB1234"),
    ),
  vehicleName: z.string().trim().min(2, "Enter the vehicle make and model").max(60),
});

export const DriverStatusSchema = z.object({ isOnline: z.boolean() });

export const DriverLocationSchema = Point;

export const AdminDriversQuery = Pagination.extend({
  status: z.enum(["PENDING", "APPROVED", "REJECTED"]).optional(),
});

export const DriverDecisionSchema = z
  .object({
    status: z.enum(["APPROVED", "REJECTED"]),
    reason: z.string().trim().max(200).optional(),
  })
  .refine((v) => v.status !== "REJECTED" || (v.reason && v.reason.length >= 3), {
    message: "Give a short reason when rejecting",
    path: ["reason"],
  });

export type OnboardInput = z.infer<typeof OnboardSchema>;
