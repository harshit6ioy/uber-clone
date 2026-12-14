import { describe, expect, it } from "vitest";
import { assertCanChangeOnline } from "./driver";
import { DriverDecisionSchema, normalizeVehicleNo, OnboardSchema } from "./validators/driver";

describe("assertCanChangeOnline", () => {
  const approved = { status: "APPROVED" as const, isOnline: false };

  it("lets approved drivers go online", () => {
    expect(() => assertCanChangeOnline(approved, true, false)).not.toThrow();
  });

  it("blocks pending and rejected drivers from going online", () => {
    expect(() =>
      assertCanChangeOnline({ status: "PENDING", isOnline: false }, true, false),
    ).toThrow(/approval/);
    expect(() =>
      assertCanChangeOnline({ status: "REJECTED", isOnline: false }, true, false),
    ).toThrow(/rejected/);
  });

  it("blocks going offline during a trip", () => {
    expect(() => assertCanChangeOnline({ ...approved, isOnline: true }, false, true)).toThrow(
      expect.objectContaining({ code: "ACTIVE_RIDE_EXISTS" }),
    );
  });

  it("always allows pending drivers to stay offline", () => {
    expect(() =>
      assertCanChangeOnline({ status: "PENDING", isOnline: false }, false, false),
    ).not.toThrow();
  });
});

describe("driver validators", () => {
  it("normalizes vehicle numbers", () => {
    expect(normalizeVehicleNo(" dl 01 ab-1234 ")).toBe("DL01AB1234");
    expect(
      OnboardSchema.parse({ vehicleType: "CAR", vehicleNo: "mh12 xy 9", vehicleName: " Swift " }),
    ).toEqual({
      vehicleType: "CAR",
      vehicleNo: "MH12XY9",
      vehicleName: "Swift",
    });
  });

  it("rejects vehicle numbers without a state code", () => {
    expect(
      OnboardSchema.safeParse({ vehicleType: "CAR", vehicleNo: "1234", vehicleName: "Swift" })
        .success,
    ).toBe(false);
  });

  it("requires a reason when rejecting a driver", () => {
    expect(DriverDecisionSchema.safeParse({ status: "REJECTED" }).success).toBe(false);
    expect(
      DriverDecisionSchema.safeParse({ status: "REJECTED", reason: "Blurry RC" }).success,
    ).toBe(true);
    expect(DriverDecisionSchema.safeParse({ status: "APPROVED" }).success).toBe(true);
  });
});
