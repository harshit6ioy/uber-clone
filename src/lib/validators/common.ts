import { z } from "zod";
import { PAGE_SIZE_DEFAULT, PAGE_SIZE_MAX } from "@/lib/constants";

// Shared building blocks reused by API handlers, socket handlers and forms.

export const Lat = z.number().min(-90).max(90);
export const Lng = z.number().min(-180).max(180);
export const Point = z.object({ lat: Lat, lng: Lng });
export const Place = Point.extend({ address: z.string().trim().min(1).max(300) });
export const VehicleType = z.enum(["BIKE", "AUTO", "CAR"]);
export const Id = z.cuid();

export const Pagination = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(PAGE_SIZE_MAX).default(PAGE_SIZE_DEFAULT),
});

export type PointInput = z.infer<typeof Point>;
export type PlaceInput = z.infer<typeof Place>;
