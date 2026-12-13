import crypto from "crypto";

export interface FareInput {
  distanceM: number;
  durationSec: number;      // traffic-aware duration from Routes API
  staticDurationSec: number; // duration without traffic
  rule: { baseFare: number; perKm: number; perMin: number; minFare: number };
  demandRatio?: number;      // requests / online drivers
}

export interface FareBreakdown {
  baseFare: number;
  distanceFare: number;
  timeFare: number;
  surgeMultiplier: number;
  surgeAmount: number;
  bookingFee: number;
  total: number;
}

const BOOKING_FEE = 500; // ₹5
export const MAX_SURGE = 2;

/** Surge from demand/supply AND traffic delay, smoothed in 0.25 steps and capped. */
export function computeSurge(demandRatio = 1, durationSec: number, staticDurationSec: number) {
  const demand = demandRatio > 2 ? 1 + Math.min((demandRatio - 2) * 0.25, 0.75) : 1;
  const trafficRatio = staticDurationSec > 0 ? durationSec / staticDurationSec : 1;
  const traffic = trafficRatio > 1.3 ? 1 + Math.min((trafficRatio - 1.3) * 0.5, 0.5) : 1;
  const raw = Math.max(demand, traffic);
  return Math.min(MAX_SURGE, Math.round(raw * 4) / 4);
}

export function computeFare(i: FareInput): FareBreakdown {
  const km = i.distanceM / 1000;
  const min = i.durationSec / 60;
  const baseFare = i.rule.baseFare;
  const distanceFare = Math.round(i.rule.perKm * km);
  const timeFare = Math.round(i.rule.perMin * min);
  const subtotal = Math.max(i.rule.minFare, baseFare + distanceFare + timeFare);
  const surgeMultiplier = computeSurge(i.demandRatio, i.durationSec, i.staticDurationSec);
  const surgeAmount = Math.round(subtotal * (surgeMultiplier - 1));
  const total = subtotal + surgeAmount + BOOKING_FEE;
  return { baseFare, distanceFare, timeFare, surgeMultiplier, surgeAmount, bookingFee: BOOKING_FEE, total };
}

// ---- Tamper-proof quote signature ----
const secret = () => {
  const s = process.env.QUOTE_SIGNING_SECRET;
  if (!s) throw new Error("QUOTE_SIGNING_SECRET is not set");
  return s;
};

export function signQuote(f: {
  id: string; riderId: string; total: number; distanceM: number; durationSec: number;
  surgeMultiplier: number; pricingVersion: string; expiresAt: Date;
}) {
  const payload = [f.id, f.riderId, f.total, f.distanceM, f.durationSec, f.surgeMultiplier, f.pricingVersion, f.expiresAt.toISOString()].join("|");
  return crypto.createHmac("sha256", secret()).update(payload).digest("hex");
}

export function verifyQuote(f: Parameters<typeof signQuote>[0], signature: string) {
  const expected = Buffer.from(signQuote(f));
  const given = Buffer.from(signature);
  return expected.length === given.length && crypto.timingSafeEqual(expected, given);
}

/**
 * Final fare policy:
 *  - Rider always pays the quoted fare (traffic/detour risk is on the platform).
 *  - Waiting fee only after a grace period, with a hard ceiling of +20% of the quote.
 */
export const WAIT_GRACE_MIN = 3;
export const WAIT_PER_MIN = 200; // ₹2/min
export function finalFare(quotedFare: number, waitMinutes: number) {
  const billable = Math.max(0, waitMinutes - WAIT_GRACE_MIN);
  const waitFee = Math.min(Math.round(billable * WAIT_PER_MIN), Math.round(quotedFare * 0.2));
  return { waitFee, total: quotedFare + waitFee };
}
