import { getServerSession } from "next-auth";
import type { Role } from "@/generated/prisma/enums";
import { AppError } from "@/lib/api";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export type CurrentUser = { id: string; name: string; email: string; role: Role };

/**
 * The real security check for API routes (proxy.ts is only for page redirects).
 * Reads the session, then re-checks the user in the DB so deactivated or
 * deleted accounts are refused immediately, not when their JWT expires.
 */
export async function requireUser(): Promise<CurrentUser> {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) throw new AppError("UNAUTHENTICATED", "Please log in");

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { id: true, name: true, email: true, role: true, isActive: true },
  });
  if (!user) throw new AppError("UNAUTHENTICATED", "Please log in again");
  if (!user.isActive) throw new AppError("FORBIDDEN", "Your account has been deactivated");

  return { id: user.id, name: user.name, email: user.email, role: user.role };
}

export async function requireRole(...roles: Role[]): Promise<CurrentUser> {
  const user = await requireUser();
  if (!roles.includes(user.role)) {
    throw new AppError(
      "FORBIDDEN",
      `Only ${roles.join(" or ").toLowerCase()} accounts can do this`,
    );
  }
  return user;
}
