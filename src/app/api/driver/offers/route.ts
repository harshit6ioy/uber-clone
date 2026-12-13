import { prisma } from "@/lib/prisma";
import { handler, ok } from "@/lib/api";
import { haversineKm } from "@/lib/geo";

/** Polling fallback for ride offers (works even without the socket server). */
export const GET = handler(["DRIVER"], async (_r, _c, user) => {
  const d = await prisma.driverProfile.findUnique({ where: { userId: user.id } });
  if (!d || d.status !== "APPROVED" || !d.isOnline || d.lat == null || d.lng == null) return ok([]);
  const rides = await prisma.ride.findMany({
    where: { status: "REQUESTED", vehicleType: d.vehicleType, requestedAt: { gte: new Date(Date.now() - 120_000) } },
    include: { quote: true }, take: 20,
  });
  return ok(rides
    .map((r) => ({
      rideId: r.id, pickupAddress: r.quote.pickupAddress, dropAddress: r.quote.dropAddress, fare: r.quotedFare,
      distanceToPickupKm: Number(haversineKm(d.lat!, d.lng!, r.quote.pickupLat, r.quote.pickupLng).toFixed(2)),
    }))
    .filter((r) => r.distanceToPickupKm <= 5)
    .sort((a, b) => a.distanceToPickupKm - b.distanceToPickupKm));
});
