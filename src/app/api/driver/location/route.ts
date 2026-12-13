import { prisma } from "@/lib/prisma";
import { handler, ok, HttpError } from "@/lib/api";
import { locationSchema } from "@/lib/validators";
import { emit } from "@/lib/realtime";

export const PATCH = handler(["DRIVER"], async (req, _c, user) => {
  const { lat, lng } = locationSchema.parse(await req.json());
  const d = await prisma.driverProfile.findUnique({ where: { userId: user.id } });
  if (!d) throw new HttpError(404, "Driver profile not found");
  await prisma.driverProfile.update({ where: { id: d.id }, data: { lat, lng, lastSeenAt: new Date() } });
  const ride = await prisma.ride.findFirst({ where: { driverId: d.id, status: { in: ["ACCEPTED", "ARRIVED", "STARTED"] } } });
  if (ride) {
    await prisma.rideLocation.create({ data: { rideId: ride.id, lat, lng } }); // dispute evidence
    await emit(`user:${ride.riderId}`, "driver:location", { rideId: ride.id, lat, lng });
  }
  return ok({ saved: true });
});
