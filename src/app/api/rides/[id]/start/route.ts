import { handle, ok } from "@/lib/api";
import { requireRole } from "@/lib/auth-guard";
import { toRideDTO } from "@/lib/ride-dto";
import { startRide } from "@/lib/rides";
import { Id } from "@/lib/validators/common";
import { StartRideSchema } from "@/lib/validators/ride";
import { viewerFor } from "@/lib/viewer";

type Ctx = { params: Promise<{ id: string }> };

// POST /api/rides/:id/start { otp } → ARRIVED → STARTED when the rider's code matches
export const POST = handle(async (req, { params }: Ctx) => {
  const user = await requireRole("DRIVER");
  const { otp } = StartRideSchema.parse(await req.json().catch(() => ({})));
  const ride = await startRide(Id.parse((await params).id), user.id, otp);
  return ok({ ride: toRideDTO(ride, await viewerFor(user)) });
});
