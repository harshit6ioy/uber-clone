import { prisma } from "@/lib/prisma";
import { handler, ok, HttpError } from "@/lib/api";
import { rateSchema } from "@/lib/validators";

export const POST = handler<{ params: { id: string } }>(["RIDER"], async (req, { params }, user) => {
  const b = rateSchema.parse(await req.json());
  const ride = await prisma.ride.findUnique({ where: { id: params.id } });
  if (!ride || ride.riderId !== user.id) throw new HttpError(404, "Ride not found");
  if (ride.status !== "COMPLETED" || !ride.driverId) throw new HttpError(409, "Only completed rides can be rated");
  const rating = await prisma.rating.create({ data: { rideId: ride.id, score: b.score, comment: b.comment } }).catch(() => {
    throw new HttpError(409, "Already rated");
  });
  const d = await prisma.driverProfile.findUniqueOrThrow({ where: { id: ride.driverId } });
  const count = d.ratingCount + 1;
  await prisma.driverProfile.update({
    where: { id: d.id },
    data: { ratingCount: count, rating: (d.rating * d.ratingCount + b.score) / count },
  });
  return ok(rating, 201);
});
