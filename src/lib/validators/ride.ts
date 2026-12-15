import { z } from "zod";
import { FARE_BOOST_OPTIONS_RUPEES } from "@/lib/constants";
import { haversineKm } from "@/lib/haversine";
import { scheduleError } from "@/lib/schedule";
import { Pagination, Place, Point, VehicleType } from "./common";
import { MIN_TRIP_KM } from "./geo";

export const RideStatusEnum = z.enum([
  "SCHEDULED",
  "REQUESTED",
  "ACCEPTED",
  "ARRIVED",
  "STARTED",
  "COMPLETED",
  "CANCELLED",
  "NO_DRIVER",
]);

/** Extra rupees the rider adds to get a driver faster: 0, 10, 20 or 30. */
export const FareBoost = z
  .number()
  .int()
  .refine((n) => (FARE_BOOST_OPTIONS_RUPEES as readonly number[]).includes(n), {
    message: "Boost must be ₹0, ₹10, ₹20 or ₹30",
  });

export const CreateRideSchema = z
  .object({
    pickup: Place,
    drop: Place,
    vehicleType: VehicleType,
    boostRupees: FareBoost.default(0),
    // Leave out (or null) to ride now; an ISO date-time to book for later.
    scheduledFor: z.iso
      .datetime({ offset: true })
      .transform((s) => new Date(s))
      .nullish(),
  })
  .refine((v) => haversineKm(v.pickup, v.drop) > MIN_TRIP_KM, {
    message: "Pickup and drop are the same place",
    path: ["drop"],
  })
  .superRefine((v, ctx) => {
    // instanceof: if the date text itself was invalid, Zod already reported that.
    const error = v.scheduledFor instanceof Date ? scheduleError(v.scheduledFor) : null;
    if (error) ctx.addIssue({ code: "custom", message: error, path: ["scheduledFor"] });
  });

// PATCH /api/rides/:id/rider-location { lat, lng }
export const RiderLocationSchema = Point;

export const CancelRideSchema = z.object({ reason: z.string().trim().max(200).optional() });

export const RidesQuery = Pagination.extend({ status: RideStatusEnum.optional() });

export type CreateRideInput = z.infer<typeof CreateRideSchema>;

export const StartRideSchema = z.object({
  otp: z
    .string()
    .trim()
    .regex(/^\d{4}$/, "Enter the 4-digit code from the rider"),
});

export const RateRideSchema = z.object({
  score: z.number().int().min(1).max(5),
  comment: z.string().trim().max(500).optional(),
});

export type RateRideInput = z.infer<typeof RateRideSchema>;
