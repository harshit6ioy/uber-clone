// Tunable numbers in one place (see docs/ARCHITECTURE.md section 7).

export const MATCH_RADIUS_KM = 5;
export const MAX_OFFERS = 3;
export const MAX_OFFERS_BOOSTED = 5; // a boosted ride is offered to more drivers at once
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

// Wrong-OTP guard: a 4-digit code is guessable, so cap attempts per ride.
export const OTP_MAX_ATTEMPTS = 5;
export const OTP_WINDOW_MS = 10 * 60_000;

// Earnings and history group days in India time (UTC+5:30, no daylight saving).
export const APP_TZ_OFFSET_MIN = 330;

// Fare boost: the rider may add one of these amounts (in rupees) to get a driver
// faster. The driver sees the higher fare and keeps the whole boost.
export const FARE_BOOST_OPTIONS_RUPEES = [0, 10, 20, 30] as const;

// Scheduled rides: book between 30 minutes and 7 days ahead. The ride is
// offered to drivers 10 minutes before the pickup time.
export const SCHEDULE_MIN_LEAD_MS = 30 * 60_000;
export const SCHEDULE_MAX_AHEAD_MS = 7 * 24 * 60 * 60_000;
export const SCHEDULE_DISPATCH_LEAD_MS = 10 * 60_000;
// Nobody was online to dispatch it in time: give up 15 min after the pickup time.
export const SCHEDULE_MISSED_AFTER_MS = 15 * 60_000;
export const MAX_SCHEDULED_PER_RIDER = 3;
export const SCHEDULED_POLL_MS = 30_000; // a scheduled ride page checks every 30 s

// How many past reviews the rider sees for their assigned driver.
export const DRIVER_REVIEWS_SHOWN = 3;

// Laptops without GPS locate by Wi-Fi/IP, often kilometres off. Above this we ask
// the rider to check the pickup pin.
export const LOCATION_ACCURACY_WARN_M = 300;
