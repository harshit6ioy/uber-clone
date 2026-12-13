import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { verifyWebhookSignature } from "@/lib/razorpay";
import { logEvent, settleRide } from "@/lib/rides";

export async function POST(req: Request) {
  const raw = await req.text(); // raw body is required for signature verification
  const sig = req.headers.get("x-razorpay-signature") ?? "";
  if (!process.env.RAZORPAY_WEBHOOK_SECRET || !verifyWebhookSignature(raw, sig))
    return NextResponse.json({ error: "invalid signature" }, { status: 400 });

  const event = JSON.parse(raw);
  if (event.event === "payment.captured" || event.event === "order.paid") {
    const p = event.payload?.payment?.entity;
    const orderId = p?.order_id ?? event.payload?.order?.entity?.id;
    if (orderId) {
      const payment = await prisma.payment.findUnique({ where: { razorpayOrderId: orderId } });
      if (payment) {
        await prisma.payment.updateMany({
          where: { id: payment.id, status: { not: "PAID" } },
          data: { status: "PAID", razorpayPaymentId: p?.id ?? undefined },
        });
        await settleRide(payment.rideId);
        await logEvent(payment.rideId, "PAID_WEBHOOK");
      }
    }
  } else if (event.event === "payment.failed") {
    const orderId = event.payload?.payment?.entity?.order_id;
    if (orderId) await prisma.payment.updateMany({ where: { razorpayOrderId: orderId, status: "PENDING" }, data: { status: "FAILED" } });
  }
  return NextResponse.json({ received: true });
}
