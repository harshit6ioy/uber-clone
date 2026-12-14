import { AppError, handle, ok } from "@/lib/api";
import { requireUser } from "@/lib/auth-guard";
import { getEnv } from "@/lib/env";
import { signSocketToken } from "@/lib/socket-token";
import { viewerFor } from "@/lib/viewer";

// GET /api/socket/token → 1-hour JWT for connecting to the Socket.IO server.
export const GET = handle(async () => {
  const user = await requireUser();
  const secret = getEnv().SOCKET_JWT_SECRET;
  if (!secret) throw new AppError("UPSTREAM_ERROR", "Real-time updates are not configured");
  const viewer = await viewerFor(user);
  return ok(
    await signSocketToken(
      { userId: user.id, role: user.role, driverProfileId: viewer.driverProfileId ?? null },
      secret,
    ),
  );
});
