import type { RideStatus } from "@prisma/client";

export const ALLOWED: Record<RideStatus, RideStatus[]> = {
  REQUESTED: ["ACCEPTED", "CANCELLED", "NO_DRIVER"],
  ACCEPTED: ["ARRIVED", "CANCELLED"],
  ARRIVED: ["STARTED", "CANCELLED"],
  STARTED: ["COMPLETED"],
  COMPLETED: [],
  CANCELLED: [],
  NO_DRIVER: [],
};

export const canTransition = (from: RideStatus, to: RideStatus) => ALLOWED[from].includes(to);
