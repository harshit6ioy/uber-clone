import { describe, expect, it } from "vitest";
import { generateOtp, otpMatches } from "./otp";

describe("otp", () => {
  it("is always 4 digits (with leading zeros)", () => {
    for (let i = 0; i < 500; i++) expect(generateOtp()).toMatch(/^\d{4}$/);
  });

  it("compares exactly", () => {
    expect(otpMatches("0427", "0427")).toBe(true);
    expect(otpMatches("0427", "427")).toBe(false);
    expect(otpMatches("0427", "0428")).toBe(false);
  });
});
