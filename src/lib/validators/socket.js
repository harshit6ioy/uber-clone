import { z } from "zod";
import { Id, Lat, Lng } from "./common.js";

export const RideJoinSchema = z.object({ rideId: Id });

export const DriverLocationEventSchema = z.object({
  lat: Lat,
  lng: Lng,
  heading: z.number().min(0).max(360).optional(),
  rideId: Id.optional(),
});

export const InternalEmitSchema = z.object({
  rooms: z
    .array(z.string().regex(/^(user|ride):[a-z0-9]+$/i))
    .min(1)
    .max(50),
  event: z.enum([
    "ride:offer",
    "ride:offer:closed",
    "ride:accepted",
    "ride:status",
    "driver:location",
    "rider:location",
    "driver:approval",
  ]),
  payload: z.record(z.string(), z.unknown()),
});
