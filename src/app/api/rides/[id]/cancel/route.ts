import { prisma } from "@/lib/prisma";
import { handler, ok, HttpError } from "@/lib/api";
import { canTransition } from "@/lib/rideStateMachine";
import { loadRideFor, logEvent, notifyRide } from "@/lib/rides";

export const POST = handler<{ params: { id: string } }>(["RIDER", "DRIVER"], async (_r, { params }, user) => {
  const { ride, isRider, isDriver } = await loadRideFor(params.id, user);
  if (!isRider && !isDriver) throw new HttpError(403, "Forbidden");
  if (!canTransition(ride.status, "CANCELLED")) throw new HttpError(409, `Cannot cancel a ${ride.status} ride`);
  const res = await prisma.ride.updateMany({
    where: { id: ride.id, status: ride.status },
    data: { status: "CANCELLED", cancelledAt: new Date(), cancelledBy: isRider ? "RIDER" : "DRIVER" },
  });
  if (res.count === 0) throw new HttpError(409, "Ride state changed, try again");
  await logEvent(ride.id, "CANCELLED", { by: isRider ? "RIDER" : "DRIVER" });
  await notifyRide(ride.id, "ride:status", { rideId: ride.id, status: "CANCELLED" }, ride.riderId, ride.driver?.userId);
  return ok({ status: "CANCELLED" });
});
