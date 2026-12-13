import "@ridex/shared/env";
import express from "express";
import { z } from "zod";
import {
  callService,
  computeFare,
  errorHandler,
  gatewayAuth,
  HttpError,
  internalOnly,
  notFound,
  ok,
  signQuote,
  subscribe,
  urls,
  verifyQuote,
  wrap,
} from "@ridex/shared";
import { prisma } from "./db.js";
import { computeRoute } from "./googleRoutes.js";
import { explainFare } from "./openrouter.js";
import { getRazorpay, verifyCheckoutSignature, verifyWebhookSignature } from "./razorpay.js";
import { ensurePayment, settle, walletBalance } from "./settle.js";
import { DISPUTE_WINDOW_HOURS, resolveDispute } from "./disputes.js";

const app = express();

app.get("/health", (_q, r) => r.json({ ok: true, service: "payment" }));

// ---- Razorpay webhook: needs the RAW body for signature verification, so it is mounted before express.json() ----
app.post(
  "/payments/webhook",
  express.raw({ type: "*/*", limit: "200kb" }),
  gatewayAuth({ optional: true }),
  wrap(async (req, res) => {
    const raw = Buffer.isBuffer(req.body) ? req.body.toString("utf8") : "";
    const sig = req.header("x-razorpay-signature") ?? "";
    if (!process.env.RAZORPAY_WEBHOOK_SECRET || !sig || !verifyWebhookSignature(raw, sig))
      throw new HttpError(400, "invalid signature");
    const event = JSON.parse(raw);
    const p = event.payload?.payment?.entity;
    if (event.event === "payment.captured" || event.event === "order.paid") {
      const orderId = p?.order_id ?? event.payload?.order?.entity?.id;
      const payment = orderId ? await prisma.payment.findUnique({ where: { razorpayOrderId: orderId } }) : null;
      if (payment) {
        await prisma.payment.updateMany({
          where: { id: payment.id, status: { not: "PAID" } },
          data: { status: "PAID", razorpayPaymentId: p?.id ?? undefined },
        });
        await settle(payment.rideId);
      }
    } else if (event.event === "payment.failed" && p?.order_id) {
      await prisma.payment.updateMany({
        where: { razorpayOrderId: p.order_id, status: "PENDING" },
        data: { status: "FAILED" },
      });
    }
    ok(res, { received: true });
  }),
);

app.use(express.json({ limit: "100kb" }));
const asRider = gatewayAuth({ roles: ["RIDER"] });
const lat = z.number().min(-90).max(90);
const lng = z.number().min(-180).max(180);
const point = z.object({ lat, lng, address: z.string().min(2).max(300) });
const QUOTE_TTL_MS = 3 * 60_000;

// ---------------- Pricing ----------------
app.post(
  "/fare/quote",
  asRider,
  wrap(async (req, res) => {
    const { pickup, drop } = z.object({ pickup: point, drop: point }).parse(req.body);
    const route = await computeRoute(pickup, drop).catch((e) => {
      console.error(e);
      throw new HttpError(502, "Could not compute route. Check the Google Routes key.");
    });
    const rules = await prisma.pricingRule.findMany();
    if (!rules.length) throw new HttpError(500, "Pricing rules not seeded");
    // One call to the ride service for demand on all vehicle types. If it is down, quote without surge.
    const demand = await callService(urls.ride(), "/internal/demand").catch(() => ({}));
    const quotes = [];
    for (const rule of rules) {
      const f = computeFare({
        distanceM: route.distanceM,
        durationSec: route.durationSec,
        staticDurationSec: route.staticDurationSec,
        rule,
        demandRatio: demand[rule.vehicleType] ?? 1,
      });
      const created = await prisma.fareQuote.create({
        data: {
          riderId: req.user.id,
          vehicleType: rule.vehicleType,
          pickupLat: pickup.lat,
          pickupLng: pickup.lng,
          pickupAddress: pickup.address,
          dropLat: drop.lat,
          dropLng: drop.lng,
          dropAddress: drop.address,
          distanceM: route.distanceM,
          durationSec: route.durationSec,
          polyline: route.polyline,
          ...f,
          pricingVersion: rule.version,
          expiresAt: new Date(Date.now() + QUOTE_TTL_MS),
          signature: "pending",
        },
      });
      const signature = signQuote({
        id: created.id,
        riderId: created.riderId,
        total: created.total,
        distanceM: created.distanceM,
        durationSec: created.durationSec,
        surgeMultiplier: created.surgeMultiplier,
        pricingVersion: created.pricingVersion,
        expiresAt: created.expiresAt,
      });
      await prisma.fareQuote.update({ where: { id: created.id }, data: { signature } });
      quotes.push(created);
    }
    const explanation = await explainFare({
      distanceKm: route.distanceM / 1000,
      durationMin: route.durationSec / 60,
      surgeMultiplier: Math.max(...quotes.map((q) => q.surgeMultiplier)),
      totalRupees: quotes[0].total / 100,
      trafficDelayPct: Math.round((route.durationSec / route.staticDurationSec - 1) * 100),
    });
    ok(res, {
      route: { distanceM: route.distanceM, durationSec: route.durationSec, polyline: route.polyline },
      explanation,
      quotes: quotes.map((q) => ({
        id: q.id,
        vehicleType: q.vehicleType,
        total: q.total,
        surgeMultiplier: q.surgeMultiplier,
        surgeAmount: q.surgeAmount,
        bookingFee: q.bookingFee,
        baseFare: q.baseFare,
        distanceFare: q.distanceFare,
        timeFare: q.timeFare,
        expiresAt: q.expiresAt,
      })),
    });
  }),
);

// Called by the ride service when booking. Validates and BURNS the quote.
app.post(
  "/internal/quotes/:id/consume",
  internalOnly,
  wrap(async (req, res) => {
    const { riderId, acknowledgeSurge } = z
      .object({ riderId: z.string(), acknowledgeSurge: z.boolean() })
      .parse(req.body);
    const q = await prisma.fareQuote.findUnique({ where: { id: req.params.id } });
    if (!q || q.riderId !== riderId) throw new HttpError(404, "Quote not found");
    if (q.usedAt) throw new HttpError(409, "Quote already used");
    if (q.expiresAt < new Date()) throw new HttpError(410, "Quote expired. Please get a fresh price.");
    if (
      !verifyQuote(
        {
          id: q.id,
          riderId: q.riderId,
          total: q.total,
          distanceM: q.distanceM,
          durationSec: q.durationSec,
          surgeMultiplier: q.surgeMultiplier,
          pricingVersion: q.pricingVersion,
          expiresAt: q.expiresAt,
        },
        q.signature,
      )
    )
      throw new HttpError(400, "Quote signature invalid");
    if (q.surgeMultiplier > 1 && !acknowledgeSurge)
      throw new HttpError(409, `Fares are ${q.surgeMultiplier}x right now. Please confirm to continue.`);
    const ackAt = q.surgeMultiplier > 1 ? new Date() : null;
    const burned = await prisma.fareQuote.updateMany({
      where: { id: q.id, usedAt: null },
      data: { usedAt: new Date(), surgeAcknowledgedAt: ackAt },
    });
    if (burned.count === 0) throw new HttpError(409, "Quote already used");
    ok(res, { ...q, surgeAcknowledgedAt: ackAt });
  }),
);

// ---------------- Payments ----------------
app.post(
  "/payments/order",
  asRider,
  wrap(async (req, res) => {
    const { rideId } = z.object({ rideId: z.string() }).parse(req.body);
    let payment = await prisma.payment.findUnique({ where: { rideId } });
    if (!payment) {
      // The ride.completed event may have been missed (pub/sub is not durable). Recover from the source of truth.
      const ev = await callService(urls.ride(), `/internal/rides/${encodeURIComponent(rideId)}/evidence`);
      const driverId = ev.ride.driverId;
      if (ev.ride.status !== "COMPLETED" || !driverId || ev.ride.finalFare == null)
        throw new HttpError(409, "Ride not ready for payment");
      payment = await ensurePayment({
        rideId,
        riderId: ev.ride.riderId,
        driverId,
        finalFare: ev.ride.finalFare,
        paymentMethod: ev.ride.paymentMethod,
      });
    }
    if (payment.riderId !== req.user.id) throw new HttpError(404, "Ride not found");
    if (payment.status === "PAID") throw new HttpError(409, "Already paid");
    if (payment.razorpayOrderId)
      return ok(res, { orderId: payment.razorpayOrderId, amount: payment.amount, keyId: process.env.RAZORPAY_KEY_ID });
    // Amount comes from the database, never from the client.
    const order = await getRazorpay().orders.create({
      amount: payment.amount,
      currency: "INR",
      receipt: rideId.slice(0, 40),
      notes: { rideId },
    });
    await prisma.payment.update({ where: { id: payment.id }, data: { razorpayOrderId: order.id, method: "ONLINE" } });
    ok(res, { orderId: order.id, amount: payment.amount, keyId: process.env.RAZORPAY_KEY_ID });
  }),
);

app.post(
  "/payments/verify",
  asRider,
  wrap(async (req, res) => {
    const b = z
      .object({ razorpay_order_id: z.string(), razorpay_payment_id: z.string(), razorpay_signature: z.string() })
      .parse(req.body);
    if (!verifyCheckoutSignature(b.razorpay_order_id, b.razorpay_payment_id, b.razorpay_signature))
      throw new HttpError(400, "Invalid payment signature");
    const payment = await prisma.payment.findUnique({ where: { razorpayOrderId: b.razorpay_order_id } });
    if (!payment || payment.riderId !== req.user.id) throw new HttpError(404, "Payment not found");
    await prisma.payment.updateMany({
      where: { id: payment.id, status: { not: "PAID" } },
      data: { status: "PAID", razorpayPaymentId: b.razorpay_payment_id },
    });
    await settle(payment.rideId);
    ok(res, { status: "PAID" });
  }),
);

// ---------------- Disputes ----------------
app.post(
  "/disputes",
  asRider,
  wrap(async (req, res) => {
    const b = z
      .object({
        rideId: z.string(),
        reason: z.enum(["OVERCHARGED", "DETOUR", "NO_SHOW", "OTHER"]),
        details: z.string().max(500).optional(),
      })
      .parse(req.body);
    const ev = await callService(urls.ride(), `/internal/rides/${encodeURIComponent(b.rideId)}/evidence`);
    if (ev.ride.riderId !== req.user.id) throw new HttpError(404, "Ride not found");
    const ref = new Date(ev.ride.completedAt ?? ev.ride.cancelledAt ?? ev.ride.requestedAt);
    if (Date.now() - ref.getTime() > DISPUTE_WINDOW_HOURS * 3600_000)
      throw new HttpError(410, `Disputes must be raised within ${DISPUTE_WINDOW_HOURS} hours`);
    if ((await prisma.dispute.count({ where: { rideId: b.rideId } })) >= 2)
      throw new HttpError(429, "Dispute limit reached for this ride");
    const created = await prisma.dispute.create({
      data: { rideId: b.rideId, raisedBy: req.user.id, reason: b.reason, details: b.details },
    });
    ok(res, await resolveDispute(created.id, ev), 201);
  }),
);

// ---------------- Internal ----------------
app.get(
  "/internal/payments/by-ride/:rideId",
  internalOnly,
  wrap(async (req, res) => {
    const p = await prisma.payment.findUnique({ where: { rideId: req.params.rideId } });
    if (!p) throw new HttpError(404, "No payment yet");
    ok(res, { status: p.status, amount: p.amount, method: p.method });
  }),
);

app.get(
  "/internal/wallet/:userId",
  internalOnly,
  wrap(async (req, res) => ok(res, { walletPaise: await walletBalance(req.params.userId) })),
);

app.use(notFound);

app.use(errorHandler);

// ride.completed -> create the payment (and settle cash). Idempotent.
subscribe("events", async (m) => {
  if (m?.type === "ride.completed") {
    const d = m.data;
    await ensurePayment({
      rideId: d.rideId,
      riderId: d.riderId,
      driverId: d.driverId,
      finalFare: d.finalFare,
      paymentMethod: d.paymentMethod,
    });
  }
});

async function seedPricing() {
  if (await prisma.pricingRule.count()) return;
  const rules = [
    { vehicleType: "BIKE", baseFare: 2000, perKm: 600, perMin: 50, minFare: 3000 },
    { vehicleType: "AUTO", baseFare: 3000, perKm: 1000, perMin: 100, minFare: 5000 },
    { vehicleType: "CAR", baseFare: 5000, perKm: 1400, perMin: 150, minFare: 9000 },
  ];
  for (const r of rules) await prisma.pricingRule.create({ data: r });
  console.log("Seeded pricing rules");
}

const port = Number(process.env.PAYMENT_PORT ?? 4003);
seedPricing()
  .catch((e) => console.error("seed failed (is the DB pushed?)", e.message))
  .finally(() => app.listen(port, () => console.log(`payment-service on :${port}`)));
