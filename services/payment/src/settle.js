import { isUniqueViolation } from "@ridex/shared";
import { db } from "./db.js";

export const COMMISSION_RATE = 0.2;

/**
 * Create the Payment for a completed ride. Idempotent: safe if the event arrives twice
 * or if the rider's "pay" request creates it first.
 */
export async function ensurePayment(d) {
  // ON CONFLICT DO NOTHING: if two requests race, one inserts and the other simply reads the winner's row.
  await db.query(
    `INSERT INTO "Payment" ("rideId", "riderId", "driverId", "amount", "method", "status")
     VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT ("rideId") DO NOTHING`,
    [d.rideId, d.riderId, d.driverId, d.finalFare, d.paymentMethod, d.paymentMethod === "CASH" ? "PAID" : "PENDING"],
  );
  const payment = await db.find("Payment", { rideId: d.rideId });
  if (payment.method === "CASH" && payment.status === "PAID") await settle(payment.rideId);
  return payment;
}

/** Write ledger rows exactly once per ride: rider debit, driver share, platform commission. */
export async function settle(rideId) {
  const p = await db.find("Payment", { rideId });
  if (!p || p.status !== "PAID") return;
  if (await db.maybe(`SELECT 1 AS x FROM "LedgerEntry" WHERE "rideId" = $1 AND "type" = 'COMMISSION'`, [rideId]))
    return;
  const commission = Math.round(p.amount * COMMISSION_RATE);
  const driverShare = p.amount - commission;
  try {
    // All four rows or none. A unique index (one COMMISSION per ride) makes double settlement impossible.
    await db.tx(async (t) => {
      await t.insert("LedgerEntry", { rideId, account: `RIDER:${p.riderId}`, amount: -p.amount, type: "FARE" });
      await t.insert("LedgerEntry", { rideId, account: `DRIVER:${p.driverId}`, amount: driverShare, type: "FARE" });
      // Online: platform holds the money, so the driver wallet is credited.
      // Cash: the driver already holds the cash, so the platform commission is debited from the wallet.
      await t.insert("LedgerEntry", {
        rideId,
        account: `DRIVER_WALLET:${p.driverId}`,
        amount: p.method === "CASH" ? -commission : driverShare,
        type: "WALLET",
      });
      await t.insert("LedgerEntry", { rideId, account: "PLATFORM", amount: commission, type: "COMMISSION" });
    });
  } catch (e) {
    if (!isUniqueViolation(e)) throw e; // someone else settled at the same moment: fine
  }
}

export async function walletBalance(userId) {
  const r = await db.one(`SELECT COALESCE(SUM("amount"), 0) AS total FROM "LedgerEntry" WHERE "account" = $1`, [
    `DRIVER_WALLET:${userId}`,
  ]);
  return r.total;
}
