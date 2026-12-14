import type { CurrentUser } from "@/lib/auth-guard";
import { prisma } from "@/lib/prisma";
import type { Viewer } from "@/lib/ride-dto";

export async function viewerFor(user: CurrentUser): Promise<Viewer> {
  if (user.role !== "DRIVER") return { id: user.id, role: user.role };
  const profile = await prisma.driverProfile.findUnique({
    where: { userId: user.id },
    select: { id: true },
  });
  return { id: user.id, role: user.role, driverProfileId: profile?.id ?? null };
}
