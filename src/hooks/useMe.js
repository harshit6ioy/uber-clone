"use client";

import { useQuery } from "@tanstack/react-query";
import { apiFetch } from "@/lib/api-client";

export const ME_KEY = ["me"];

/** The logged-in user's own profile (used to check they have added a phone number). */
export function useMe() {
  return useQuery({ queryKey: ME_KEY, queryFn: () => apiFetch("/api/me") });
}
