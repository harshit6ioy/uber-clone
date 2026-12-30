import { handle, ok } from "@/lib/api";
import { requireRole } from "@/lib/auth-guard";
import { listOffers } from "@/lib/rides";

// GET /api/driver/offers → open ride offers for this driver.
// Polling fallback for the ride:offer socket event (Phase 6).
export const GET = handle(async () => {
  const user = await requireRole("DRIVER");
  return ok({ offers: await listOffers(user.id) });
});
