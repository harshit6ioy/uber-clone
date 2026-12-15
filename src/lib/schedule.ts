import {
  SCHEDULE_DISPATCH_LEAD_MS,
  SCHEDULE_MAX_AHEAD_MS,
  SCHEDULE_MIN_LEAD_MS,
  SCHEDULE_MISSED_AFTER_MS,
} from "@/lib/constants";

/*
 * SCHEDULED RIDES, the simple version
 * ===================================
 * A ride booked for later is saved with status SCHEDULED and a `scheduledFor`
 * time. There is no cron job or queue. Instead, every time an online driver's
 * app asks "any offers for me?" (every few seconds), the server first checks
 * "is any scheduled ride due in the next 10 minutes?" and, if so, turns it into
 * a normal REQUESTED ride and offers it to nearby drivers. This is the same
 * "lazy" idea as offer expiry: do the work when someone reads, not on a timer.
 */

/** Why this pickup time can't be booked, or null if it is fine. */
export function scheduleError(scheduledFor: Date, now = new Date()): string | null {
  const ahead = scheduledFor.getTime() - now.getTime();
  if (Number.isNaN(ahead)) return "Pick a valid date and time";
  if (ahead < SCHEDULE_MIN_LEAD_MS) return "Schedule at least 30 minutes ahead";
  if (ahead > SCHEDULE_MAX_AHEAD_MS) return "You can schedule up to 7 days ahead";
  return null;
}

/** Scheduled rides with a pickup time before this moment are due to be offered. */
export function dispatchCutoff(now = new Date()) {
  return new Date(now.getTime() + SCHEDULE_DISPATCH_LEAD_MS);
}

/** A due ride whose pickup time passed this long ago is given up (nobody was online). */
export function isMissed(scheduledFor: Date, now = new Date()) {
  return now.getTime() - scheduledFor.getTime() > SCHEDULE_MISSED_AFTER_MS;
}
