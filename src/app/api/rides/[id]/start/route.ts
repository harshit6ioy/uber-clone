import { prisma } from "@/lib/prisma";
import { handler, ok, HttpError } from "@/lib/api";
import { startSchema } from "@/lib/validators";
import { logEvent, notifyRide } from "@/lib/rides";

export const POST = handler<{ params: { id: string } }>(["DRIVER"], async (req, { params }, user) => {
  const { otp } = startSchema.parse(await req.json());
  const ride = await prisma.ride.findUnique({ where: { id: params.id }, include: { driver: true } });
  if (!ride || ride.driver?.userId !== user.id) throw new HttpError(404, "Ride not found");
  if (ride.otp !== otp) throw new HttpError(400, "Wrong OTP");
  const res = await prisma.ride.updateMany({ where: { id: ride.id, status: "ARRIVED" }, data: { status: "STARTED", startedAt: new Date() } });
  if (res.count === 0) throw new HttpError(409, "Invalid ride state");
  await logEvent(ride.id, "STARTED");
  await notifyRide(ride.id, "ride:status", { rideId: ride.id, status: "STARTED" }, ride.riderId, user.id);
  return ok({ status: "STARTED" });
});
