import { decodePolyline, finalFare, haversineKm, minDistanceToPathKm } from "@ridex/shared";
import { prisma } from "./db";
import { summariseDispute } from "./openrouter";
import { getRazorpay } from "./razorpay";

export const DISPUTE_WINDOW_HOURS = 48;

/** Ride evidence fetched from the ride service. Dates arrive as ISO strings. */
export interface Evidence {
  ride: {
    id: string; riderId: string; status: string; quotedFare: number; finalFare: number | null;
    arrivedAt: string | null; startedAt: string | null; completedAt: string | null; cancelledAt: string | null; requestedAt: string;
    pickupLat: number; pickupLng: number; polyline: string | null;
    surgeMultiplier: number; surgeAmount: number; surgeAcknowledgedAt: string | null;
  };
  events: { type: string }[];
  locations: { lat: number; lng: number }[];
}

type Outcome = {
  status: "AUTO_RESOLVED" | "NEEDS_REVIEW";
  resolution?: "FULL_REFUND" | "PARTIAL_REFUND" | "REJECTED";
  refundAmount?: number;
  explanation: string;
};

/** Evidence-based auto resolution. Pure rules decide; the LLM only writes the summary. */
export async function resolveDispute(disputeId: string, ev: Evidence) {
  const d = await prisma.dispute.findUniqueOrThrow({ where: { id: disputeId } });
  const payment = await prisma.payment.findUnique({ where: { rideId: ev.ride.id } });
  const r = ev.ride;
  const has = (t: string) => ev.events.some((e) => e.type === t);
  const paid = r.finalFare ?? r.quotedFare;
  let out: Outcome;

  if (!["STARTED", "COMPLETED", "CANCELLED"].includes(r.status)) {
    out = { status: "AUTO_RESOLVED", resolution: "REJECTED", explanation: "The ride is still in progress, so there is nothing to dispute yet." };
  } else if (r.status === "CANCELLED" || !has("STARTED")) {
    out = payment?.status === "PAID"
      ? { status: "AUTO_RESOLVED", resolution: "FULL_REFUND", refundAmount: payment.amount, explanation: "The trip never started, so the full amount is refunded." }
      : { status: "AUTO_RESOLVED", resolution: "REJECTED", explanation: "The trip never started and no payment was taken." };
  } else if (d.reason === "OVERCHARGED") {
    const waitMin = r.arrivedAt && r.startedAt ? (new Date(r.startedAt).getTime() - new Date(r.arrivedAt).getTime()) / 60000 : 0;
    const allowed = finalFare(r.quotedFare, waitMin).total;
    if (paid > allowed) {
      out = { status: "AUTO_RESOLVED", resolution: "PARTIAL_REFUND", refundAmount: paid - allowed,
        explanation: "The charged amount was higher than the quote plus a justified waiting fee. The difference is refunded." };
    } else if (r.surgeMultiplier > 1 && !r.surgeAcknowledgedAt) {
      out = { status: "AUTO_RESOLVED", resolution: "PARTIAL_REFUND", refundAmount: r.surgeAmount,
        explanation: "A surge multiplier was applied without your explicit confirmation, so the surge amount is refunded." };
    } else {
      out = { status: "AUTO_RESOLVED", resolution: "REJECTED",
        explanation: `The fare matches the price locked before booking${r.surgeMultiplier > 1 ? ` (including a ${r.surgeMultiplier}x surge you confirmed)` : ""}. Traffic after booking does not change a locked fare.` };
    }
  } else if (d.reason === "DETOUR") {
    const planned = r.polyline ? decodePolyline(r.polyline) : [];
    const dev = planned.length && ev.locations.length ? Math.max(...ev.locations.map((l) => minDistanceToPathKm(l.lat, l.lng, planned))) : null;
    if (dev === null) out = { status: "NEEDS_REVIEW", explanation: "Not enough GPS data to verify the route. Sent to an admin." };
    else if (dev > 2) out = { status: "AUTO_RESOLVED", resolution: "PARTIAL_REFUND", refundAmount: Math.round(paid * 0.25),
      explanation: `The driver left the planned route by about ${dev.toFixed(1)} km. A 25% refund is applied.` };
    else out = { status: "AUTO_RESOLVED", resolution: "REJECTED", explanation: "The GPS trail stayed within the planned route." };
  } else if (d.reason === "NO_SHOW") {
    const near = ev.locations.some((l) => haversineKm(l.lat, l.lng, r.pickupLat, r.pickupLng) < 0.3);
    out = !has("ARRIVED") || !near
      ? { status: "AUTO_RESOLVED", resolution: "FULL_REFUND", refundAmount: payment?.status === "PAID" ? payment.amount : 0,
          explanation: "GPS and ride events show the driver never reached the pickup point." }
      : { status: "AUTO_RESOLVED", resolution: "REJECTED", explanation: "The driver was recorded at the pickup point." };
  } else {
    out = { status: "NEEDS_REVIEW", explanation: "This case needs a human review." };
  }

  // Never refund more than was charged.
  let refundAmount = Math.min(out.refundAmount ?? 0, payment?.amount ?? paid);
  if (refundAmount > 0 && payment?.status === "PAID" && payment.razorpayPaymentId) {
    try {
      await getRazorpay().payments.refund(payment.razorpayPaymentId, { amount: refundAmount, notes: { disputeId } });
      await prisma.ledgerEntry.create({ data: { rideId: r.id, account: `RIDER:${r.riderId}`, amount: refundAmount, type: "REFUND", note: disputeId } });
    } catch (e) {
      console.error("refund failed", e);
      out = { status: "NEEDS_REVIEW", explanation: "Refund could not be processed automatically. An admin will complete it." };
      refundAmount = 0;
    }
  } else if (refundAmount > 0) {
    await prisma.ledgerEntry.create({ data: { rideId: r.id, account: `RIDER:${r.riderId}`, amount: refundAmount, type: "REFUND", note: `${disputeId} (cash/credit)` } });
  }

  const aiSummary = await summariseDispute({
    reason: d.reason, ride: r.status, quoted: r.quotedFare, charged: paid,
    outcome: out.resolution ?? "NEEDS_REVIEW", refund: refundAmount, explanation: out.explanation,
  });
  return prisma.dispute.update({
    where: { id: disputeId },
    data: { status: out.status, resolution: out.resolution, refundAmount, explanation: out.explanation, aiSummary },
  });
}
