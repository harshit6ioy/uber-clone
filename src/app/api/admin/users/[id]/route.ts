import { handle, ok } from "@/lib/api";
import { setUserActive } from "@/lib/admin";
import { requireRole } from "@/lib/auth-guard";
import { Id } from "@/lib/validators/common";
import { SetUserActiveSchema } from "@/lib/validators/admin";

type Ctx = { params: Promise<{ id: string }> };

// PATCH /api/admin/users/:id { isActive } → not yourself, not mid-ride; drivers forced offline
export const PATCH = handle(async (req, { params }: Ctx) => {
  const admin = await requireRole("ADMIN");
  const { isActive } = SetUserActiveSchema.parse(await req.json().catch(() => ({})));
  return ok(await setUserActive(admin.id, Id.parse((await params).id), isActive));
});
