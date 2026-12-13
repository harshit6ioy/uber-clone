import { prisma } from "@/lib/prisma";
import { handler, ok, HttpError } from "@/lib/api";
import { getRazorpay } from "@/lib/razorpay";
import { z } from "zod";

/** Amount always comes from the DB (locked quote + waiting fee), never from the client. */
export const POST = handler(["RIDER"], async (req, _c, user) => {
  const { rideId } = z.object({ rideId: z.string() }).parse(await req.json());
  const ride = await prisma.ride.findUnique({ where: { id: rideId }, include: { payment: true } });
  if (!ride || ride.riderId !== user.id) throw new HttpError(404, "Ride not found");
  if (ride.status !== "COMPLETED" || !ride.payment) throw new HttpError(409, "Ride not ready for payment");
  if (ride.payment.status === "PAID") throw new HttpError(409, "Already paid");
  if (ride.payment.razorpayOrderId) return ok({ orderId: ride.payment.razorpayOrderId, amount: ride.payment.amount, keyId: process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID });

  const order = await getRazorpay().orders.create({
    amount: ride.payment.amount, currency: "INR", receipt: ride.id.slice(0, 40), notes: { rideId: ride.id },
  });
  await prisma.payment.update({ where: { id: ride.payment.id }, data: { razorpayOrderId: order.id, method: "ONLINE" } });
  return ok({ orderId: order.id, amount: ride.payment.amount, keyId: process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID });
});
