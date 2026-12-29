// Where each role lands after login, and which URL areas belong to which role.
export const ROLE_HOME = {
  RIDER: "/rider",
  DRIVER: "/driver",
  ADMIN: "/admin",
};

const AREA_ROLE = [
  { prefix: "/rider", role: "RIDER" },
  { prefix: "/driver", role: "DRIVER" },
  { prefix: "/admin", role: "ADMIN" },
];

const AUTH_PAGES = ["/login", "/register"];

function matches(pathname, prefix) {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

/**
 * Pure routing decision used by src/proxy.js (easy to unit test).
 * Returns the path to redirect to, or null to let the request through.
 * This only improves UX; every API route still checks the role itself.
 */
export function routeDecision(pathname, role) {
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
export function safeCallbackUrl(url, role) {
  if (url && url.startsWith("/") && !url.startsWith("//") && routeDecision(url, role) === null) {
    return url;
  }
  return ROLE_HOME[role];
}
