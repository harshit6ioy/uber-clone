import { handle, ok } from "@/lib/api";
import { requireRole } from "@/lib/auth-guard";
import { rejectRide } from "@/lib/rides";
import { Id } from "@/lib/validators/common";

// POST /api/rides/:id/reject → driver declines an offer
export const POST = handle(async (_req, { params }) => {
  const user = await requireRole("DRIVER");
  await rejectRide(Id.parse((await params).id), user.id);
  return ok({ ok: true });
});
