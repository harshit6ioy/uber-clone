"use client";

import { useQuery } from "@tanstack/react-query";
import { apiFetch } from "@/lib/api-client";

export type Me = { id: string; name: string; email: string; phone: string | null; role: string };

export const ME_KEY = ["me"] as const;

/** The logged-in user's own profile (used to check they have added a phone number). */
export function useMe() {
  return useQuery({ queryKey: ME_KEY, queryFn: () => apiFetch<Me>("/api/me") });
}
