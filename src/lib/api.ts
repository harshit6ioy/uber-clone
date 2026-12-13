import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { getSession } from "./auth";

type Role = "RIDER" | "DRIVER" | "ADMIN";

export const ok = <T,>(data: T, status = 200) =>
  NextResponse.json({ success: true, data, error: null }, { status });

export const fail = (message: string, status = 400) =>
  NextResponse.json({ success: false, data: null, error: message }, { status });

export class HttpError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

/** Wrap a handler: auth + role check + uniform error responses. */
export function handler<C = unknown>(
  roles: Role[] | null,
  fn: (req: Request, ctx: C, user: { id: string; role: Role }) => Promise<NextResponse>,
) {
  return async (req: Request, ctx: C) => {
    try {
      const session = await getSession();
      if (!session?.user) throw new HttpError(401, "Not signed in");
      if (roles && !roles.includes(session.user.role)) throw new HttpError(403, "Forbidden");
      return await fn(req, ctx, { id: session.user.id, role: session.user.role });
    } catch (e) {
      if (e instanceof HttpError) return fail(e.message, e.status);
      if (e instanceof ZodError) return fail(e.errors.map((x) => `${x.path.join(".")}: ${x.message}`).join("; "), 422);
      console.error(e);
      return fail("Internal server error", 500);
    }
  };
}
