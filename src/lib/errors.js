// The list of error codes and the HTTP status for each one.
// See docs/ARCHITECTURE.md section 5.1. This file imports nothing from Next.js,
// so plain Node scripts (scripts/simulate-driver.js) can use it too.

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
};

/** Throw this for expected failures; handle() in api.js turns it into a JSON response. */
export class AppError extends Error {
  constructor(code, message, details) {
    super(message);
    this.name = "AppError";
    this.code = code;
    this.details = details;
  }

  get status() {
    return ERROR_STATUS[this.code];
  }
}
