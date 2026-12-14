import { beforeEach, describe, expect, it, vi } from "vitest";

const getServerSession = vi.fn();
const findUnique = vi.fn();

vi.mock("next-auth", () => ({ getServerSession: (...a: unknown[]) => getServerSession(...a) }));
vi.mock("@/lib/auth", () => ({ authOptions: {} }));
vi.mock("@/lib/prisma", () => ({
  prisma: { user: { findUnique: (...a: unknown[]) => findUnique(...a) } },
}));

const { requireRole, requireUser } = await import("./auth-guard");

const rider = { id: "u1", name: "Riya", email: "r@x.dev", role: "RIDER", isActive: true };

describe("auth guards", () => {
  beforeEach(() => {
    getServerSession.mockReset();
    findUnique.mockReset();
  });

  it("rejects requests without a session", async () => {
    getServerSession.mockResolvedValue(null);
    await expect(requireUser()).rejects.toMatchObject({ code: "UNAUTHENTICATED" });
  });

  it("rejects deactivated users even with a valid session", async () => {
    getServerSession.mockResolvedValue({ user: { id: "u1" } });
    findUnique.mockResolvedValue({ ...rider, isActive: false });
    await expect(requireUser()).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("uses the role from the database, not the token", async () => {
    getServerSession.mockResolvedValue({ user: { id: "u1", role: "ADMIN" } });
    findUnique.mockResolvedValue(rider);
    await expect(requireRole("ADMIN")).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(requireRole("RIDER")).resolves.toMatchObject({ id: "u1", role: "RIDER" });
  });
});
