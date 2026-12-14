import { handle, ok } from "@/lib/api";
import { requireUser } from "@/lib/auth-guard";
import { toRideDTO } from "@/lib/ride-dto";
import { getActiveRide } from "@/lib/rides";
import { viewerFor } from "@/lib/viewer";

// GET /api/rides/active → the caller's ride in progress (restores the UI after a refresh)
export const GET = handle(async () => {
  const user = await requireUser();
  const ride = await getActiveRide(user);
  return ok({ ride: ride ? toRideDTO(ride, await viewerFor(user)) : null });
});
