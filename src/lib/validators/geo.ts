import { z } from "zod";
import { haversineKm } from "@/lib/haversine";
import { Lat, Lng, Point } from "./common";

export const GeoSearchQuery = z.object({
  q: z.string().trim().min(3, "Type at least 3 characters").max(200),
});

export const GeoReverseQuery = z.object({
  lat: z.coerce.number().pipe(Lat),
  lng: z.coerce.number().pipe(Lng),
});

export const MIN_TRIP_KM = 0.05;

export const FareEstimateSchema = z
  .object({ pickup: Point, drop: Point })
  .refine((v) => haversineKm(v.pickup, v.drop) > MIN_TRIP_KM, {
    message: "Pickup and drop are the same place",
    path: ["drop"],
  });

export type FareEstimateInput = z.infer<typeof FareEstimateSchema>;
