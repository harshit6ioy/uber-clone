import { jwtVerify, SignJWT } from "jose";
import { z } from "zod";

// Short-lived token that lets a logged-in browser connect to the Socket.IO server.
// Signed by Next.js (GET /api/socket/token), verified by socket-server/.

export const SOCKET_TOKEN_TTL_SECONDS = 60 * 60;

const Claims = z.object({
  sub: z.string().min(1),
  role: z.enum(["RIDER", "DRIVER", "ADMIN"]),
  driverProfileId: z.string().nullable().optional(),
});

export type SocketUser = {
  userId: string;
  role: "RIDER" | "DRIVER" | "ADMIN";
  driverProfileId: string | null;
};

const key = (secret: string) => new TextEncoder().encode(secret);

export async function signSocketToken(user: SocketUser, secret: string, now = Date.now()) {
  const exp = Math.floor(now / 1000) + SOCKET_TOKEN_TTL_SECONDS;
  const token = await new SignJWT({ role: user.role, driverProfileId: user.driverProfileId })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(user.userId)
    .setIssuedAt(Math.floor(now / 1000))
    .setExpirationTime(exp)
    .setAudience("ridex-socket")
    .sign(key(secret));
  return { token, expiresAt: new Date(exp * 1000).toISOString() };
}

/** Returns the user, or null for a missing/forged/expired token. */
export async function verifySocketToken(
  token: unknown,
  secret: string,
): Promise<SocketUser | null> {
  if (typeof token !== "string" || !token) return null;
  try {
    const { payload } = await jwtVerify(token, key(secret), {
      audience: "ridex-socket",
      algorithms: ["HS256"],
    });
    const claims = Claims.parse(payload);
    return {
      userId: claims.sub,
      role: claims.role,
      driverProfileId: claims.driverProfileId ?? null,
    };
  } catch {
    return null;
  }
}
