import { prisma } from "@/lib/prisma";
import { handler, ok, HttpError } from "@/lib/api";
import { verifyPaymentSchema } from "@/lib/validators";
import { verifyCheckoutSignature } from "@/lib/razorpay";
import { logEvent, settleRide } from "@/lib/rides";

/** Fast-path after checkout. The webhook is still the source of truth; both are idempotent. */
export const POST = handler(["RIDER"], async (req, _c, user) => {
  const b = verifyPaymentSchema.parse(await req.json());
  if (!verifyCheckoutSignature(b.razorpay_order_id, b.razorpay_payment_id, b.razorpay_signature))
    throw new HttpError(400, "Invalid payment signature");
  const payment = await prisma.payment.findUnique({ where: { razorpayOrderId: b.razorpay_order_id }, include: { ride: true } });
  if (!payment || payment.ride.riderId !== user.id) throw new HttpError(404, "Payment not found");
  await prisma.payment.updateMany({
    where: { id: payment.id, status: { not: "PAID" } },
    data: { status: "PAID", razorpayPaymentId: b.razorpay_payment_id },
  });
  await settleRide(payment.rideId);
  await logEvent(payment.rideId, "PAID", { paymentId: b.razorpay_payment_id });
  return ok({ status: "PAID" });
});
