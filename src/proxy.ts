import { getToken } from "next-auth/jwt";
import { NextResponse, type NextRequest } from "next/server";
import { routeDecision } from "@/lib/roles";

// Page-level redirects by role (UX only). API routes do their own checks
// with requireUser()/requireRole(); never rely on this file for security.
export async function proxy(request: NextRequest) {
  const token = await getToken({ req: request, secret: process.env.NEXTAUTH_SECRET });
  const target = routeDecision(request.nextUrl.pathname, token?.role ?? null);
  if (!target) return NextResponse.next();
  return NextResponse.redirect(new URL(target, request.url));
}

export const config = {
  matcher: ["/", "/login", "/register", "/rider/:path*", "/driver/:path*", "/admin/:path*"],
};
