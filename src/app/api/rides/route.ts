import crypto from "crypto";
import { prisma } from "@/lib/prisma";
import { handler, ok, HttpError } from "@/lib/api";
import { createRideSchema } from "@/lib/validators";
import { verifyQuote } from "@/lib/fare";
import { findNearbyDrivers } from "@/lib/matching";
import { logEvent } from "@/lib/rides";
import { emit } from "@/lib/realtime";

export const POST = handler(["RIDER"], async (req, _c, user) => {
  const b = createRideSchema.parse(await req.json());
  const q = await prisma.fareQuote.findUnique({ where: { id: b.quoteId } });
  if (!q || q.riderId !== user.id) throw new HttpError(404, "Quote not found");
  if (q.usedAt) throw new HttpError(409, "Quote already used");
  if (q.expiresAt < new Date()) throw new HttpError(410, "Quote expired. Please get a fresh price.");
  if (!verifyQuote({
    id: q.id, riderId: q.riderId, total: q.total, distanceM: q.distanceM, durationSec: q.durationSec,
    surgeMultiplier: q.surgeMultiplier, pricingVersion: q.pricingVersion, expiresAt: q.expiresAt,
  }, q.signature)) throw new HttpError(400, "Quote signature invalid");
  if (q.surgeMultiplier > 1 && !b.acknowledgeSurge)
    throw new HttpError(409, `Fares are ${q.surgeMultiplier}x right now. Please confirm to continue.`);

  const active = await prisma.ride.findFirst({
    where: { riderId: user.id, status: { in: ["REQUESTED", "ACCEPTED", "ARRIVED", "STARTED"] } },
  });
  if (active) throw new HttpError(409, "You already have an active ride");

  // Burn the quote atomically so it can't be used twice.
  const burned = await prisma.fareQuote.updateMany({
    where: { id: q.id, usedAt: null },
    data: { usedAt: new Date(), surgeAcknowledgedAt: q.surgeMultiplier > 1 ? new Date() : null },
  });
  if (burned.count === 0) throw new HttpError(409, "Quote already used");

  const ride = await prisma.ride.create({
    data: {
      riderId: user.id, quoteId: q.id, vehicleType: q.vehicleType, quotedFare: q.total,
      otp: String(crypto.randomInt(1000, 10000)), paymentMethod: b.paymentMethod,
    },
  });
  await logEvent(ride.id, "REQUESTED", { quotedFare: q.total, surge: q.surgeMultiplier });

  const nearby = await findNearbyDrivers(q.pickupLat, q.pickupLng, q.vehicleType);
  await Promise.all(nearby.map(({ driver, km }) =>
    emit(`user:${driver.userId}`, "ride:offer", {
      rideId: ride.id, pickupAddress: q.pickupAddress, dropAddress: q.dropAddress,
      fare: q.total, distanceToPickupKm: Number(km.toFixed(2)),
    })));
  return ok({ id: ride.id, otp: ride.otp, driversNotified: nearby.length }, 201);
});

export const GET = handler(null, async (_req, _c, user) => {
  const where = user.role === "DRIVER" ? { driver: { userId: user.id } } : user.role === "RIDER" ? { riderId: user.id } : {};
  const rides = await prisma.ride.findMany({
    where, orderBy: { requestedAt: "desc" }, take: 50,
    include: { quote: { select: { pickupAddress: true, dropAddress: true } }, payment: true },
  });
  return ok(rides);
});
