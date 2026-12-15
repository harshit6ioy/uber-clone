import { unstable_rethrow } from "next/navigation";
import { NextResponse } from "next/server";
import { ZodError } from "zod";

// Every API response uses this envelope: { success, data, error }.
// See docs/ARCHITECTURE.md section 5.1 for the list of error codes.

export const ERROR_STATUS = {
  VALIDATION_ERROR: 400,
  INVALID_OTP: 400,
  PHONE_REQUIRED: 400,
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  INVALID_TRANSITION: 409,
  RIDE_TAKEN: 409,
  ACTIVE_RIDE_EXISTS: 409,
  RATE_LIMITED: 429,
  INTERNAL_ERROR: 500,
  UPSTREAM_ERROR: 502,
} as const;

export type ErrorCode = keyof typeof ERROR_STATUS;

export type ApiError = { code: ErrorCode; message: string; details?: unknown };

export type ApiResponse<T> =
  { success: true; data: T; error: null } | { success: false; data: null; error: ApiError };

/** Throw this for expected failures; handle() turns it into a JSON response. */
export class AppError extends Error {
  constructor(
    public readonly code: ErrorCode,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = "AppError";
  }

  get status(): number {
    return ERROR_STATUS[this.code];
  }
}

export function ok<T>(data: T, init?: ResponseInit) {
  return NextResponse.json<ApiResponse<T>>({ success: true, data, error: null }, init);
}

export function fail(code: ErrorCode, message: string, details?: unknown) {
  const error: ApiError = details === undefined ? { code, message } : { code, message, details };
  return NextResponse.json<ApiResponse<never>>(
    { success: false, data: null, error },
    { status: ERROR_STATUS[code] },
  );
}

/** Converts any thrown value into a safe API response. */
export function toErrorResponse(err: unknown) {
  if (err instanceof AppError) return fail(err.code, err.message, err.details);
  if (err instanceof ZodError) {
    return fail("VALIDATION_ERROR", "Invalid input", err.flatten());
  }
  if (err instanceof SyntaxError) {
    return fail("VALIDATION_ERROR", "Request body must be valid JSON");
  }
  console.error("[api] unexpected error", err);
  return fail("INTERNAL_ERROR", "Something went wrong. Please try again.");
}

/**
 * Wraps a route handler so thrown errors become envelope responses.
 * Usage: export const POST = handle(async (req, ctx) => ok({ ... }));
 */
export function handle<Ctx>(fn: (req: Request, ctx: Ctx) => Promise<Response>) {
  return async (req: Request, ctx: Ctx): Promise<Response> => {
    try {
      return await fn(req, ctx);
    } catch (err) {
      // Let Next.js internal control-flow errors (e.g. the prerender bail-out
      // thrown by connection() with Cache Components) pass through untouched.
      unstable_rethrow(err);
      return toErrorResponse(err);
    }
  };
}
