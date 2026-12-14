"use client";

import { useQuery } from "@tanstack/react-query";
import { apiFetch } from "@/lib/api-client";

export type DriverProfileDTO = {
  id: string;
  status: "PENDING" | "APPROVED" | "REJECTED";
  rejectionReason: string | null;
  isOnline: boolean;
  vehicleType: "BIKE" | "AUTO" | "CAR";
  vehicleNo: string;
  vehicleName: string;
  lat: number | null;
  lng: number | null;
  lastSeenAt: string | null;
  ratingAvg: number;
  ratingCount: number;
};

export const DRIVER_ME_KEY = ["driver-me"] as const;

export function useDriverMe() {
  return useQuery({
    queryKey: DRIVER_ME_KEY,
    queryFn: () =>
      apiFetch<{ driverProfile: DriverProfileDTO | null; activeRide: { id: string } | null }>(
        "/api/driver/me",
      ),
    // While waiting for approval, check every 15 s so the page flips by itself.
    refetchInterval: (q) => (q.state.data?.driverProfile?.status === "PENDING" ? 15_000 : false),
  });
}
