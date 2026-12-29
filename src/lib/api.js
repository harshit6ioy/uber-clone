import { unstable_rethrow } from "next/navigation";
import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { AppError, ERROR_STATUS } from "./errors.js";

export { AppError, ERROR_STATUS };

// Every API response uses this envelope: { success, data, error }.

export function ok(data, init) {
  return NextResponse.json({ success: true, data, error: null }, init);
}

export function fail(code, message, details) {
  const error = details === undefined ? { code, message } : { code, message, details };
  return NextResponse.json({ success: false, data: null, error }, { status: ERROR_STATUS[code] });
}

/** Converts any thrown value into a safe API response. */
export function toErrorResponse(err) {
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
export function handle(fn) {
  return async (req, ctx) => {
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
