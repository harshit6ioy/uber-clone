import bcrypt from "bcryptjs";
import { beforeEach, describe, expect, it, vi } from "vitest";

const findUnique = vi.fn();
vi.mock("@/lib/prisma", () => ({
  prisma: { user: { findUnique: (...a: unknown[]) => findUnique(...a) } },
}));

const { verifyCredentials } = await import("./auth");
const hash = bcrypt.hashSync("Password@123", 4);
const user = {
  id: "u1",
  name: "Riya",
  email: "riya@x.dev",
  role: "RIDER",
  password: hash,
  isActive: true,
};

describe("verifyCredentials", () => {
  beforeEach(() => findUnique.mockReset());

  it("returns the user (without password) for the right password", async () => {
    findUnique.mockResolvedValue(user);
    const out = await verifyCredentials({ email: "RIYA@x.dev", password: "Password@123" });
    expect(out).toEqual({ id: "u1", name: "Riya", email: "riya@x.dev", role: "RIDER" });
    expect(findUnique).toHaveBeenCalledWith(
      expect.objectContaining({ where: { email: "riya@x.dev" } }),
    );
  });

  it("returns null for a wrong password, unknown email, Google-only or inactive user", async () => {
    findUnique.mockResolvedValueOnce(user);
    expect(await verifyCredentials({ email: "riya@x.dev", password: "nope" })).toBeNull();
    findUnique.mockResolvedValueOnce(null);
    expect(await verifyCredentials({ email: "ghost@x.dev", password: "Password@123" })).toBeNull();
    findUnique.mockResolvedValueOnce({ ...user, password: null });
    expect(await verifyCredentials({ email: "riya@x.dev", password: "Password@123" })).toBeNull();
    findUnique.mockResolvedValueOnce({ ...user, isActive: false });
    expect(await verifyCredentials({ email: "riya@x.dev", password: "Password@123" })).toBeNull();
  });

  it("returns null for malformed input without touching the DB", async () => {
    expect(await verifyCredentials({ email: "not-an-email" })).toBeNull();
    expect(findUnique).not.toHaveBeenCalled();
  });
});
