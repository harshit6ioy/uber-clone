import { prisma } from "@/lib/prisma";
import { handler, ok, HttpError } from "@/lib/api";
import { logEvent, notifyRide } from "@/lib/rides";
import { haversineKm } from "@/lib/geo";

export const POST = handler<{ params: { id: string } }>(["DRIVER"], async (_r, { params }, user) => {
  const ride = await prisma.ride.findUnique({ where: { id: params.id }, include: { driver: true, quote: true } });
  if (!ride || ride.driver?.userId !== user.id) throw new HttpError(404, "Ride not found");
  if (ride.driver.lat == null || ride.driver.lng == null) throw new HttpError(400, "Share your location first");
  if (haversineKm(ride.driver.lat, ride.driver.lng, ride.quote.pickupLat, ride.quote.pickupLng) > 0.3)
    throw new HttpError(400, "You are not at the pickup point yet (must be within 300 m)");
  const res = await prisma.ride.updateMany({ where: { id: ride.id, status: "ACCEPTED" }, data: { status: "ARRIVED", arrivedAt: new Date() } });
  if (res.count === 0) throw new HttpError(409, "Invalid ride state");
  await logEvent(ride.id, "ARRIVED");
  await notifyRide(ride.id, "ride:status", { rideId: ride.id, status: "ARRIVED" }, ride.riderId, user.id);
  return ok({ status: "ARRIVED" });
});
