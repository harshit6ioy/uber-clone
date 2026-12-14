import { randomInt, timingSafeEqual } from "node:crypto";

/** 4-digit ride OTP, e.g. "0427". Uses a crypto RNG, not Math.random. */
export function generateOtp(): string {
  return randomInt(0, 10_000).toString().padStart(4, "0");
}

/** Constant-time compare so response timing doesn't leak digits. */
export function otpMatches(expected: string, given: string): boolean {
  const a = Buffer.from(expected);
  const b = Buffer.from(given);
  return a.length === b.length && timingSafeEqual(a, b);
}
