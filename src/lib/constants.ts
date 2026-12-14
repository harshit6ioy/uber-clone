// Tunable numbers in one place (see docs/ARCHITECTURE.md section 7).

export const MATCH_RADIUS_KM = 5;
export const MAX_OFFERS = 3;
export const DRIVER_STALE_MS = 30_000; // driver ignored if no location for 30 s
export const OFFER_TIMEOUT_MS = 60_000; // REQUESTED → NO_DRIVER after 60 s
export const LOCATION_INTERVAL_MS = 5_000; // driver sends GPS every ~5 s over REST (fallback)
export const SOCKET_LOCATION_INTERVAL_MS = 2_000; // smoother live tracking when the socket is up
export const ACTIVE_RIDE_POLL_MS = 10_000; // polling safety net while a ride is active
export const SEARCH_POLL_MS = 3_000; // faster polling while searching for a driver / waiting for offers

export const PAGE_SIZE_DEFAULT = 20;
export const PAGE_SIZE_MAX = 50;

export const ACTIVE_RIDE_STATUSES = ["ACCEPTED", "ARRIVED", "STARTED"] as const;
export const RIDER_ACTIVE_STATUSES = ["REQUESTED", ...ACTIVE_RIDE_STATUSES] as const;
export const TERMINAL_RIDE_STATUSES = ["COMPLETED", "CANCELLED", "NO_DRIVER"] as const;
