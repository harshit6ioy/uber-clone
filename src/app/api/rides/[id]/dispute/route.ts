import { prisma } from "@/lib/prisma";
import { handler, ok, HttpError } from "@/lib/api";
import { disputeSchema } from "@/lib/validators";
import { DISPUTE_WINDOW_HOURS, resolveDispute } from "@/lib/disputes";
import { loadRideFor } from "@/lib/rides";

export const POST = handler<{ params: { id: string } }>(["RIDER"], async (req, { params }, user) => {
  const b = disputeSchema.parse(await req.json());
  const { ride } = await loadRideFor(params.id, user);
  const ref = ride.completedAt ?? ride.cancelledAt ?? ride.requestedAt;
  if (Date.now() - ref.getTime() > DISPUTE_WINDOW_HOURS * 3600_000)
    throw new HttpError(410, `Disputes must be raised within ${DISPUTE_WINDOW_HOURS} hours`);
  const open = await prisma.dispute.count({ where: { rideId: ride.id } });
  if (open >= 2) throw new HttpError(429, "Dispute limit reached for this ride");
  const created = await prisma.dispute.create({ data: { rideId: ride.id, raisedBy: user.id, reason: b.reason, details: b.details } });
  const resolved = await resolveDispute(created.id);
  return ok(resolved, 201);
});
