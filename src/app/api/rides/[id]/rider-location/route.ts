import { handle, ok } from "@/lib/api";
import { requireRole } from "@/lib/auth-guard";
import { updateRiderLocation } from "@/lib/rides";
import { Id } from "@/lib/validators/common";
import { RiderLocationSchema } from "@/lib/validators/ride";

type Ctx = { params: Promise<{ id: string }> };

// PATCH /api/rides/:id/rider-location { lat, lng } → the ride's rider, while ACCEPTED/ARRIVED.
// Saved on the ride, then announced to the driver as "rider:location".
export const PATCH = handle(async (req, { params }: Ctx) => {
  const user = await requireRole("RIDER");
  const point = RiderLocationSchema.parse(await req.json().catch(() => ({})));
  await updateRiderLocation(Id.parse((await params).id), user.id, point);
  return ok({ ok: true });
});
