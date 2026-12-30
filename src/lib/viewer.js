import { prisma } from "@/lib/prisma";

export async function viewerFor(user) {
  if (user.role !== "DRIVER") return { id: user.id, role: user.role };
  const profile = await prisma.driverProfile.findUnique({
    where: { userId: user.id },
    select: { id: true },
  });
  return { id: user.id, role: user.role, driverProfileId: profile?.id ?? null };
}
