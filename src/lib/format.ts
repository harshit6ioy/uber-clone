const inr = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 2,
  minimumFractionDigits: 0,
});

/** Money is stored as integer paise; format only for display. 22000 → "₹220" */
export function formatINR(paise: number): string {
  return inr.format(paise / 100);
}

/** 1.234 → "1.2 km", 0.42 → "420 m" */
export function formatDistance(km: number): string {
  if (km < 1) return `${Math.round(km * 1000)} m`;
  return `${km.toFixed(1)} km`;
}

/** 75 → "1 h 15 min" */
export function formatDuration(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m === 0 ? `${h} h` : `${h} h ${m} min`;
}

const pickupTime = new Intl.DateTimeFormat("en-IN", {
  weekday: "short",
  day: "numeric",
  month: "short",
  hour: "numeric",
  minute: "2-digit",
  timeZone: "Asia/Kolkata", // the app's time zone (see APP_TZ_OFFSET_MIN)
});

/** Pickup time of a scheduled ride: "Tue, 16 Dec, 6:30 pm" (India time). */
export function formatPickupTime(date: Date | string): string {
  return pickupTime.format(new Date(date));
}
