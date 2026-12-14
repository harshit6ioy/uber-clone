import { handle, ok } from "@/lib/api";
import { requireUser } from "@/lib/auth-guard";
import { toRideDTO } from "@/lib/ride-dto";
import { getRideFor } from "@/lib/rides";
import { Id } from "@/lib/validators/common";
import { viewerFor } from "@/lib/viewer";

type Ctx = { params: Promise<{ id: string }> };

// GET /api/rides/:id → rider, assigned driver, offered driver (while REQUESTED) or admin
export const GET = handle(async (_req, { params }: Ctx) => {
  const user = await requireUser();
  const id = Id.parse((await params).id);
  const ride = await getRideFor(id, user);
  return ok({ ride: toRideDTO(ride, await viewerFor(user)) });
});
