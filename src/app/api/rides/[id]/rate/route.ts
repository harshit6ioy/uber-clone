import { handle, ok } from "@/lib/api";
import { requireRole } from "@/lib/auth-guard";
import { rateRide } from "@/lib/rides";
import { Id } from "@/lib/validators/common";
import { RateRideSchema } from "@/lib/validators/ride";

type Ctx = { params: Promise<{ id: string }> };

// POST /api/rides/:id/rate { score 1-5, comment? } → rider, once, COMPLETED rides only
export const POST = handle(async (req, { params }: Ctx) => {
  const user = await requireRole("RIDER");
  const input = RateRideSchema.parse(await req.json().catch(() => ({})));
  const rating = await rateRide(Id.parse((await params).id), user.id, input);
  return ok({ rating }, { status: 201 });
});
