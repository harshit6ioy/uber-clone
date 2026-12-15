import { describe, expect, it } from "vitest";
import { RegisterSchema } from "./auth";

const valid = {
  name: "Riya",
  email: "Riya@Example.com ",
  password: "secret123",
  phone: "9876543210",
  role: "RIDER",
};

describe("RegisterSchema", () => {
  it("normalizes email and defaults role", () => {
    const out = RegisterSchema.parse({ ...valid, role: undefined });
    expect(out.email).toBe("riya@example.com");
    expect(out.role).toBe("RIDER");
  });

  it("refuses ADMIN self-registration", () => {
    expect(RegisterSchema.safeParse({ ...valid, role: "ADMIN" }).success).toBe(false);
  });

  it("requires a valid Indian mobile number", () => {
    expect(RegisterSchema.safeParse({ ...valid, phone: "12345" }).success).toBe(false);
    expect(RegisterSchema.parse({ ...valid, phone: " 9876543210 " }).phone).toBe("9876543210");
    expect(RegisterSchema.safeParse({ ...valid, phone: "" }).success).toBe(false);
    expect(RegisterSchema.safeParse({ ...valid, phone: undefined }).success).toBe(false);
  });

  it("enforces password length 8..72", () => {
    expect(RegisterSchema.safeParse({ ...valid, password: "short" }).success).toBe(false);
    expect(RegisterSchema.safeParse({ ...valid, password: "x".repeat(73) }).success).toBe(false);
  });
});
