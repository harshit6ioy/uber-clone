"use client";

import { useQuery } from "@tanstack/react-query";
import { apiFetch } from "@/lib/api-client";

export const DRIVER_ME_KEY = ["driver-me"];

export function useDriverMe() {
  return useQuery({
    queryKey: DRIVER_ME_KEY,
    queryFn: () => apiFetch("/api/driver/me"),
    // While waiting for approval, check every 15 s so the page flips by itself.
    refetchInterval: (q) => (q.state.data?.driverProfile?.status === "PENDING" ? 15_000 : false),
  });
}
