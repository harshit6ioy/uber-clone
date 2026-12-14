import { handle, ok } from "@/lib/api";
import { requireRole } from "@/lib/auth-guard";
import { toRideDTO } from "@/lib/ride-dto";
import { cancelRide } from "@/lib/rides";
import { Id } from "@/lib/validators/common";
import { CancelRideSchema } from "@/lib/validators/ride";
import { viewerFor } from "@/lib/viewer";

type Ctx = { params: Promise<{ id: string }> };

// POST /api/rides/:id/cancel { reason? } → rider (REQUESTED/ACCEPTED/ARRIVED) or driver (ACCEPTED/ARRIVED)
export const POST = handle(async (req, { params }: Ctx) => {
  const user = await requireRole("RIDER", "DRIVER");
  const body = CancelRideSchema.parse(await req.json().catch(() => ({})));
  const ride = await cancelRide(Id.parse((await params).id), user, body.reason);
  return ok({ ride: toRideDTO(ride, await viewerFor(user)) });
});
