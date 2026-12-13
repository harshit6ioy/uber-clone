import { prisma } from "./db.js";

export const COMMISSION_RATE = 0.2;

/**
 * Create the Payment for a completed ride. Idempotent: safe if the event arrives twice
 * or if the rider's "pay" request creates it first.
 */
export async function ensurePayment(d) {
  let payment = await prisma.payment.findUnique({ where: { rideId: d.rideId } });
  if (!payment) {
    try {
      payment = await prisma.payment.create({
        data: {
          rideId: d.rideId,
          riderId: d.riderId,
          driverId: d.driverId,
          amount: d.finalFare,
          method: d.paymentMethod,
          status: d.paymentMethod === "CASH" ? "PAID" : "PENDING",
        },
      });
    } catch {
      payment = await prisma.payment.findUniqueOrThrow({ where: { rideId: d.rideId } }); // lost a race: use the winner
    }
  }
  if (payment.method === "CASH" && payment.status === "PAID") await settle(payment.rideId);
  return payment;
}

/** Write ledger rows exactly once per ride: rider debit, driver share, platform commission. */
export async function settle(rideId) {
  const p = await prisma.payment.findUnique({ where: { rideId } });
  if (!p || p.status !== "PAID") return;
  if (await prisma.ledgerEntry.findFirst({ where: { rideId, type: "COMMISSION" } })) return;
  const commission = Math.round(p.amount * COMMISSION_RATE);
  const driverShare = p.amount - commission;
  await prisma.ledgerEntry.createMany({
    data: [
      { rideId, account: `RIDER:${p.riderId}`, amount: -p.amount, type: "FARE" },
      { rideId, account: `DRIVER:${p.driverId}`, amount: driverShare, type: "FARE" },
      // Online: platform holds the money, so the driver wallet is credited.
      // Cash: the driver already holds the cash, so the platform commission is debited from the wallet.
      {
        rideId,
        account: `DRIVER_WALLET:${p.driverId}`,
        amount: p.method === "CASH" ? -commission : driverShare,
        type: "WALLET",
      },
      { rideId, account: "PLATFORM", amount: commission, type: "COMMISSION" },
    ],
  });
}

export async function walletBalance(userId) {
  const r = await prisma.ledgerEntry.aggregate({
    where: { account: `DRIVER_WALLET:${userId}` },
    _sum: { amount: true },
  });
  return r._sum.amount ?? 0;
}
