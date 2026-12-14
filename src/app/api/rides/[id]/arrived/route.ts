import { handle, ok } from "@/lib/api";
import { requireRole } from "@/lib/auth-guard";
import { toRideDTO } from "@/lib/ride-dto";
import { markArrived } from "@/lib/rides";
import { Id } from "@/lib/validators/common";
import { viewerFor } from "@/lib/viewer";

type Ctx = { params: Promise<{ id: string }> };

// POST /api/rides/:id/arrived → assigned driver only, ACCEPTED → ARRIVED
export const POST = handle(async (_req, { params }: Ctx) => {
  const user = await requireRole("DRIVER");
  const ride = await markArrived(Id.parse((await params).id), user.id);
  return ok({ ride: toRideDTO(ride, await viewerFor(user)) });
});
