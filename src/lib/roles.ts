import type { Role } from "@/generated/prisma/enums";

// Where each role lands after login, and which URL areas belong to which role.
export const ROLE_HOME: Record<Role, string> = {
  RIDER: "/rider",
  DRIVER: "/driver",
  ADMIN: "/admin",
};

const AREA_ROLE: { prefix: string; role: Role }[] = [
  { prefix: "/rider", role: "RIDER" },
  { prefix: "/driver", role: "DRIVER" },
  { prefix: "/admin", role: "ADMIN" },
];

const AUTH_PAGES = ["/login", "/register"];

function matches(pathname: string, prefix: string) {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

/**
 * Pure routing decision used by src/proxy.ts (easy to unit test).
 * Returns the path to redirect to, or null to let the request through.
 * This only improves UX; every API route still checks the role itself.
 */
export function routeDecision(pathname: string, role: Role | null): string | null {
  const area = AREA_ROLE.find((a) => matches(pathname, a.prefix));

  if (area) {
    if (!role) return `/login?callbackUrl=${encodeURIComponent(pathname)}`;
    if (role !== area.role) return ROLE_HOME[role];
    return null;
  }

  // Logged-in users don't need the landing, login or register pages.
  if (role && (pathname === "/" || AUTH_PAGES.some((p) => matches(pathname, p)))) {
    return ROLE_HOME[role];
  }
  return null;
}

/** Only allow same-site relative callback URLs (prevents open redirects). */
export function safeCallbackUrl(url: string | null | undefined, role: Role): string {
  if (url && url.startsWith("/") && !url.startsWith("//") && routeDecision(url, role) === null) {
    return url;
  }
  return ROLE_HOME[role];
}
