import { prisma } from "@/lib/prisma";
import { handler, ok, HttpError } from "@/lib/api";
import { logEvent, notifyRide } from "@/lib/rides";

export const POST = handler<{ params: { id: string } }>(["DRIVER"], async (_r, { params }, user) => {
  const driver = await prisma.driverProfile.findUnique({ where: { userId: user.id } });
  if (!driver || driver.status !== "APPROVED") throw new HttpError(403, "Driver not approved");
  const busy = await prisma.ride.findFirst({ where: { driverId: driver.id, status: { in: ["ACCEPTED", "ARRIVED", "STARTED"] } } });
  if (busy) throw new HttpError(409, "Finish your current ride first");

  // Only one driver can win: conditional update.
  const res = await prisma.ride.updateMany({
    where: { id: params.id, status: "REQUESTED", driverId: null, vehicleType: driver.vehicleType },
    data: { status: "ACCEPTED", driverId: driver.id, acceptedAt: new Date() },
  });
  if (res.count === 0) throw new HttpError(409, "Ride already taken or unavailable");
  const ride = await prisma.ride.findUniqueOrThrow({ where: { id: params.id } });
  await logEvent(ride.id, "ACCEPTED", { driverId: driver.id });
  await notifyRide(ride.id, "ride:status", { rideId: ride.id, status: "ACCEPTED" }, ride.riderId, user.id);
  return ok({ id: ride.id, status: ride.status });
});
