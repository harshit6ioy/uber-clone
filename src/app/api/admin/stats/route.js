import { handle, ok } from "@/lib/api";
import { getStats } from "@/lib/admin";
import { requireRole } from "@/lib/auth-guard";

// GET /api/admin/stats → counts, today's revenue and a 7-day series
export const GET = handle(async () => {
  await requireRole("ADMIN");
  return ok(await getStats());
});
