import { z } from "zod";
import { haversineKm } from "@/lib/haversine";
import { Pagination, Place, VehicleType } from "./common";
import { MIN_TRIP_KM } from "./geo";

export const RideStatusEnum = z.enum([
  "REQUESTED",
  "ACCEPTED",
  "ARRIVED",
  "STARTED",
  "COMPLETED",
  "CANCELLED",
  "NO_DRIVER",
]);

export const CreateRideSchema = z
  .object({ pickup: Place, drop: Place, vehicleType: VehicleType })
  .refine((v) => haversineKm(v.pickup, v.drop) > MIN_TRIP_KM, {
    message: "Pickup and drop are the same place",
    path: ["drop"],
  });

export const CancelRideSchema = z.object({ reason: z.string().trim().max(200).optional() });

export const RidesQuery = Pagination.extend({ status: RideStatusEnum.optional() });

export type CreateRideInput = z.infer<typeof CreateRideSchema>;
