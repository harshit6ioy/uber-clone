import { handle, ok } from "@/lib/api";
import { requireRole } from "@/lib/auth-guard";
import { getDriverReviews } from "@/lib/rides";
import { Id } from "@/lib/validators/common";

type Ctx = { params: Promise<{ id: string }> };

// GET /api/rides/:id/driver-reviews → the ride's rider only: latest reviews of the assigned driver
export const GET = handle(async (_req, { params }: Ctx) => {
  const user = await requireRole("RIDER"); // reads cookies, so this route is always dynamic
  const reviews = await getDriverReviews(Id.parse((await params).id), user.id);
  return ok({ reviews });
});
