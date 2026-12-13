import { prisma } from "./prisma";
import { emit } from "./realtime";
import { HttpError } from "./api";
import type { Prisma } from "@prisma/client";

export const COMMISSION_RATE = 0.2;

export const logEvent = (rideId: string, type: string, payload?: Prisma.InputJsonValue) =>
  prisma.rideEvent.create({ data: { rideId, type, payload } });

export async function loadRideFor(rideId: string, user: { id: string; role: string }) {
  const ride = await prisma.ride.findUnique({
    where: { id: rideId },
    include: { driver: { include: { user: { select: { id: true, name: true } } } }, quote: true, payment: true, rating: true },
  });
  if (!ride) throw new HttpError(404, "Ride not found");
  const isRider = ride.riderId === user.id;
  const isDriver = ride.driver?.userId === user.id;
  if (!isRider && !isDriver && user.role !== "ADMIN") throw new HttpError(403, "Forbidden");
  return { ride, isRider, isDriver };
}

export async function notifyRide(rideId: string, event: string, payload: unknown, riderId: string, driverUserId?: string | null) {
  await Promise.all([
    emit(`ride:${rideId}`, event, payload),
    emit(`user:${riderId}`, event, payload),
    driverUserId ? emit(`user:${driverUserId}`, event, payload) : Promise.resolve(),
  ]);
}

/** Record fare + commission once a ride is paid. Idempotent per ride. */
export async function settleRide(rideId: string) {
  const ride = await prisma.ride.findUnique({ where: { id: rideId }, include: { payment: true, driver: true } });
  if (!ride?.driverId || !ride.payment || ride.finalFare == null) return;
  const already = await prisma.ledgerEntry.findFirst({ where: { rideId, type: "COMMISSION" } });
  if (already) return;
  const commission = Math.round(ride.finalFare * COMMISSION_RATE);
  const driverShare = ride.finalFare - commission;
  await prisma.$transaction([
    prisma.ledgerEntry.create({ data: { rideId, account: `RIDER:${ride.riderId}`, amount: -ride.finalFare, type: "FARE" } }),
    prisma.ledgerEntry.create({ data: { rideId, account: `DRIVER:${ride.driverId}`, amount: driverShare, type: "FARE" } }),
    prisma.ledgerEntry.create({ data: { rideId, account: "PLATFORM", amount: commission, type: "COMMISSION" } }),
    // Online: platform holds the money, driver wallet is credited.
    // Cash: driver already holds the cash, so platform commission is debited from the wallet.
    prisma.driverProfile.update({
      where: { id: ride.driverId },
      data: { walletPaise: { increment: ride.payment.method === "CASH" ? -commission : driverShare } },
    }),
  ]);
}
