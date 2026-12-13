import { prisma } from "@/lib/prisma";
import { handler, ok, HttpError } from "@/lib/api";
import { finalFare } from "@/lib/fare";
import { logEvent, notifyRide, settleRide } from "@/lib/rides";

export const POST = handler<{ params: { id: string } }>(["DRIVER"], async (_r, { params }, user) => {
  const ride = await prisma.ride.findUnique({ where: { id: params.id }, include: { driver: true } });
  if (!ride || ride.driver?.userId !== user.id) throw new HttpError(404, "Ride not found");
  if (ride.status !== "STARTED") throw new HttpError(409, "Ride has not started");

  // Rider pays the quote. Only a justified waiting fee can be added (capped at +20%).
  const waitMin = ride.arrivedAt && ride.startedAt ? (ride.startedAt.getTime() - ride.arrivedAt.getTime()) / 60000 : 0;
  const { waitFee, total } = finalFare(ride.quotedFare, waitMin);

  const res = await prisma.ride.updateMany({
    where: { id: ride.id, status: "STARTED" },
    data: { status: "COMPLETED", completedAt: new Date(), finalFare: total, waitFee },
  });
  if (res.count === 0) throw new HttpError(409, "Invalid ride state");

  const isCash = ride.paymentMethod === "CASH";
  await prisma.payment.create({
    data: { rideId: ride.id, amount: total, method: ride.paymentMethod, status: isCash ? "PAID" : "PENDING" },
  });
  if (isCash) await settleRide(ride.id);
  await logEvent(ride.id, "COMPLETED", { quoted: ride.quotedFare, waitFee, final: total });
  await notifyRide(ride.id, "ride:status", { rideId: ride.id, status: "COMPLETED", finalFare: total }, ride.riderId, user.id);
  return ok({ status: "COMPLETED", finalFare: total, waitFee });
});
