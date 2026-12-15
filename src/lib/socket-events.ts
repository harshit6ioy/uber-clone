// Socket.IO event names and payloads shared by the browser, the Next.js API and
// socket-server/. Use these constants; never type event names as raw strings.
// See docs/ARCHITECTURE.md section 6.

import type { RideStatus, VehicleType } from "@/generated/prisma/enums";

type PlaceDTO = { lat: number; lng: number; address: string };

export type RideOfferPayload = {
  rideId: string;
  vehicleType: VehicleType;
  pickup: PlaceDTO;
  drop: PlaceDTO;
  distanceKm: number;
  durationMin: number;
  fare: number; // total, including boostAmount
  boostAmount: number; // paise the rider added; shown as "+₹20 boost"
  pickupDistanceKm: number;
  expiresAt: string;
};

export type ServerEvents = {
  "ride:offer": RideOfferPayload;
  "ride:offer:closed": { rideId: string; reason: "TAKEN" | "CANCELLED" | "EXPIRED" };
  "ride:accepted": { rideId: string };
  "ride:status": { rideId: string; status: RideStatus; at: string; cancelledBy?: string | null };
  "driver:location": { rideId: string; lat: number; lng: number; heading?: number; at: string };
  "rider:location": { rideId: string; lat: number; lng: number; at: string };
  "driver:approval": { status: "APPROVED" | "REJECTED"; reason?: string | null };
};

export type ServerEventName = keyof ServerEvents;

export const rooms = {
  user: (userId: string) => `user:${userId}`,
  ride: (rideId: string) => `ride:${rideId}`,
};
