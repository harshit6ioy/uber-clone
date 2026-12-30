import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { AppError, fail, handle, ok, toErrorResponse } from "./api";

describe("api envelope", () => {
  it("ok() wraps data with success true", async () => {
    const res = ok({ id: "r1" });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ success: true, data: { id: "r1" }, error: null });
  });

  it("fail() uses the status mapped to the error code", async () => {
    const res = fail("RIDE_TAKEN", "Ride already taken");
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({
      success: false,
      data: null,
      error: { code: "RIDE_TAKEN", message: "Ride already taken" },
    });
  });

  it("AppError becomes its own code and status", async () => {
    const res = toErrorResponse(new AppError("FORBIDDEN", "Drivers only"));
    expect(res.status).toBe(403);
    expect((await res.json()).error.code).toBe("FORBIDDEN");
  });

  it("ZodError becomes VALIDATION_ERROR with details", async () => {
    const parsed = z.object({ score: z.number().min(1) }).safeParse({ score: 0 });
    const res = toErrorResponse(parsed.error);
    const body = await res.json();
    expect(res.status).toBe(400);
    expect(body.error.code).toBe("VALIDATION_ERROR");
    expect(body.error.details.fieldErrors.score).toBeDefined();
  });

  it("unknown errors become INTERNAL_ERROR without leaking the message", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const res = toErrorResponse(new Error("db password is hunter2"));
    const body = await res.json();
    expect(res.status).toBe(500);
    expect(body.error.code).toBe("INTERNAL_ERROR");
    expect(JSON.stringify(body)).not.toContain("hunter2");
    spy.mockRestore();
  });

  it("handle() catches thrown errors", async () => {
    const route = handle(async () => {
      throw new AppError("NOT_FOUND", "Ride not found");
    });
    const res = await route(new Request("http://x/api"), {});
    expect(res.status).toBe(404);
  });
});
