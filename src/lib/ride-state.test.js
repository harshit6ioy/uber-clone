import { describe, expect, it } from "vitest";
import { allowedFrom, canTransition, CANCELLABLE_BY, isTerminal } from "./ride-state";

describe("ride state machine", () => {
  it("allows the happy path", () => {
    expect(canTransition("REQUESTED", "ACCEPTED")).toBe(true);
    expect(canTransition("ACCEPTED", "ARRIVED")).toBe(true);
    expect(canTransition("ARRIVED", "STARTED")).toBe(true);
    expect(canTransition("STARTED", "COMPLETED")).toBe(true);
  });

  it("blocks invalid jumps", () => {
    expect(canTransition("COMPLETED", "REQUESTED")).toBe(false);
    expect(canTransition("REQUESTED", "STARTED")).toBe(false); // can't skip OTP
    expect(canTransition("STARTED", "CANCELLED")).toBe(false);
    expect(canTransition("NO_DRIVER", "ACCEPTED")).toBe(false);
  });

  it("lists predecessors for WHERE clauses", () => {
    expect(allowedFrom("CANCELLED").sort()).toEqual([
      "ACCEPTED",
      "ARRIVED",
      "REQUESTED",
      "SCHEDULED",
    ]);
    expect(allowedFrom("ACCEPTED")).toEqual(["REQUESTED"]);
    expect(allowedFrom("REQUESTED")).toEqual(["SCHEDULED"]);
  });

  it("knows terminal states", () => {
    expect(isTerminal("COMPLETED")).toBe(true);
    expect(isTerminal("NO_DRIVER")).toBe(true);
    expect(isTerminal("ARRIVED")).toBe(false);
  });

  it("cancel rules are a subset of the state machine", () => {
    for (const s of [...CANCELLABLE_BY.RIDER, ...CANCELLABLE_BY.DRIVER]) {
      expect(canTransition(s, "CANCELLED")).toBe(true);
    }
    expect(CANCELLABLE_BY.DRIVER).not.toContain("REQUESTED");
    expect(CANCELLABLE_BY.DRIVER).not.toContain("SCHEDULED");
  });

  it("a scheduled ride must be dispatched before a driver can accept it", () => {
    expect(canTransition("SCHEDULED", "REQUESTED")).toBe(true);
    expect(canTransition("SCHEDULED", "ACCEPTED")).toBe(false);
    expect(canTransition("SCHEDULED", "CANCELLED")).toBe(true);
  });
});
