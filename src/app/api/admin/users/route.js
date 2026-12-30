import { handle, ok } from "@/lib/api";
import { listUsers } from "@/lib/admin";
import { requireRole } from "@/lib/auth-guard";
import { AdminUsersQuery } from "@/lib/validators/admin";

// GET /api/admin/users?role=&q=&page=&limit= → q matches name, email or phone
export const GET = handle(async (req) => {
  await requireRole("ADMIN");
  const query = AdminUsersQuery.parse(Object.fromEntries(new URL(req.url).searchParams));
  const { items, total } = await listUsers(query);
  return ok({ items, page: query.page, limit: query.limit, total });
});
