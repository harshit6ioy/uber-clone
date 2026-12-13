import { prisma } from "./prisma";
import { decodePolyline, haversineKm, minDistanceToPathKm } from "./geo";
import { finalFare, WAIT_GRACE_MIN } from "./fare";
import { summariseDispute } from "./openrouter";
import { getRazorpay } from "./razorpay";
import { logEvent } from "./rides";

export const DISPUTE_WINDOW_HOURS = 48;

type Outcome = {
  status: "AUTO_RESOLVED" | "NEEDS_REVIEW";
  resolution?: "FULL_REFUND" | "PARTIAL_REFUND" | "REJECTED";
  refundAmount?: number;
  explanation: string;
};

/** Evidence-based auto resolution. Pure rules first; the LLM only writes the summary. */
export async function resolveDispute(disputeId: string) {
  const d = await prisma.dispute.findUniqueOrThrow({
    where: { id: disputeId },
    include: { ride: { include: { quote: true, events: true, locations: true, payment: true } } },
  });
  const r = d.ride;
  const has = (t: string) => r.events.some((e) => e.type === t);
  const paid = r.finalFare ?? r.quotedFare;
  let out: Outcome;

  if (!["STARTED", "COMPLETED"].includes(r.status) && r.status !== "CANCELLED") {
    out = { status: "AUTO_RESOLVED", resolution: "REJECTED", explanation: "The ride is still in progress, so there is nothing to dispute yet." };
  } else if (r.status === "CANCELLED" || !has("STARTED")) {
    out = r.payment?.status === "PAID"
      ? { status: "AUTO_RESOLVED", resolution: "FULL_REFUND", refundAmount: r.payment.amount, explanation: "The trip never started, so the full amount is refunded." }
      : { status: "AUTO_RESOLVED", resolution: "REJECTED", explanation: "The trip never started and no payment was taken." };
  } else if (d.reason === "OVERCHARGED") {
    const waitMin = r.arrivedAt && r.startedAt ? (r.startedAt.getTime() - r.arrivedAt.getTime()) / 60000 : 0;
    const allowed = finalFare(r.quotedFare, waitMin).total;
    if (paid > allowed) {
      out = { status: "AUTO_RESOLVED", resolution: "PARTIAL_REFUND", refundAmount: paid - allowed,
        explanation: "The charged amount was higher than the quote plus a justified waiting fee. The difference is refunded." };
    } else if (r.quote.surgeMultiplier > 1 && !r.quote.surgeAcknowledgedAt) {
      out = { status: "AUTO_RESOLVED", resolution: "PARTIAL_REFUND", refundAmount: r.quote.surgeAmount,
        explanation: "A surge multiplier was applied without your explicit confirmation, so the surge amount is refunded." };
    } else {
      out = { status: "AUTO_RESOLVED", resolution: "REJECTED",
        explanation: `The fare matches the price locked before booking${r.quote.surgeMultiplier > 1 ? ` (including a ${r.quote.surgeMultiplier}x surge you confirmed)` : ""}. Traffic after booking does not change a locked fare.` };
    }
  } else if (d.reason === "DETOUR") {
    const planned = r.quote.polyline ? decodePolyline(r.quote.polyline) : [];
    const dev = planned.length && r.locations.length
      ? Math.max(...r.locations.map((l) => minDistanceToPathKm(l.lat, l.lng, planned))) : null;
    if (dev === null) out = { status: "NEEDS_REVIEW", explanation: "Not enough GPS data to verify the route. Sent to an admin." };
    else if (dev > 2) out = { status: "AUTO_RESOLVED", resolution: "PARTIAL_REFUND", refundAmount: Math.round(paid * 0.25),
      explanation: `The driver left the planned route by about ${dev.toFixed(1)} km. A 25% refund is applied.` };
    else out = { status: "AUTO_RESOLVED", resolution: "REJECTED", explanation: "The GPS trail stayed within the planned route." };
  } else if (d.reason === "NO_SHOW") {
    const near = r.locations.some((l) => haversineKm(l.lat, l.lng, r.quote.pickupLat, r.quote.pickupLng) < 0.3);
    out = !has("ARRIVED") || !near
      ? { status: "AUTO_RESOLVED", resolution: "FULL_REFUND", refundAmount: r.payment?.status === "PAID" ? r.payment.amount : 0,
          explanation: "GPS and ride events show the driver never reached the pickup point." }
      : { status: "AUTO_RESOLVED", resolution: "REJECTED", explanation: "The driver was recorded at the pickup point." };
  } else {
    out = { status: "NEEDS_REVIEW", explanation: "This case needs a human review." };
  }

  // Refund money only if it was actually collected online.
  let refundAmount = out.refundAmount ?? 0;
  if (refundAmount > 0 && r.payment?.status === "PAID" && r.payment.razorpayPaymentId) {
    try {
      await getRazorpay().payments.refund(r.payment.razorpayPaymentId, { amount: refundAmount, notes: { disputeId } });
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
  await logEvent(r.id, "DISPUTE_RESOLVED", { disputeId, outcome: out.resolution ?? "NEEDS_REVIEW", refundAmount });
  return prisma.dispute.update({
    where: { id: disputeId },
    data: { status: out.status, resolution: out.resolution, refundAmount, explanation: out.explanation, aiSummary },
  });
}

export { WAIT_GRACE_MIN };
