import { describe, it, expect, beforeAll } from "vitest";
import { computeFare, computeSurge, finalFare, signQuote, verifyQuote, MAX_SURGE } from "../src/fare.js";
import { decodePolyline, haversineKm } from "../src/geo.js";
import { canTransition } from "../src/rideStateMachine.js";

beforeAll(() => {
  process.env.QUOTE_SIGNING_SECRET = "test-secret";
});

const rule = { baseFare: 5000, perKm: 1400, perMin: 150, minFare: 9000 };
describe("fare", () => {
  it("computes a normal fare without surge", () => {
    const f = computeFare({ distanceM: 10000, durationSec: 1200, staticDurationSec: 1200, rule, demandRatio: 1 });
    expect(f.surgeMultiplier).toBe(1);
    expect(f.total).toBe(5000 + 14000 + 3000 + 500);
  });
  it("applies the minimum fare", () => {
    const f = computeFare({ distanceM: 200, durationSec: 60, staticDurationSec: 60, rule, demandRatio: 1 });
    expect(f.total).toBe(9000 + 500);
  });
  it("surges on heavy traffic and caps the multiplier", () => {
    expect(computeSurge(1, 2000, 1000)).toBeGreaterThan(1);
    expect(computeSurge(100, 5000, 1000)).toBe(1.75);
    expect(computeSurge(100, 5000, 1000)).toBeLessThanOrEqual(MAX_SURGE);
  });
  it("waiting fee has a grace period and a hard 20% ceiling", () => {
    expect(finalFare(10000, 2).waitFee).toBe(0);
    expect(finalFare(10000, 1000).waitFee).toBe(2000);
    expect(finalFare(10000, 5).total).toBe(10000 + 400);
  });
});
describe("quote signature", () => {
  const q = {
    id: "q1",
    riderId: "u1",
    total: 20000,
    distanceM: 5000,
    durationSec: 600,
    surgeMultiplier: 1,
    pricingVersion: "v1",
    expiresAt: new Date("2030-01-01"),
  };
  it("accepts an untouched quote", () => expect(verifyQuote(q, signQuote(q))).toBe(true));
  it("rejects a tampered price", () => expect(verifyQuote({ ...q, total: 100 }, signQuote(q))).toBe(false));
});
describe("geo and state machine", () => {
  it("haversine ~ 111 km per degree latitude", () => expect(haversineKm(0, 0, 1, 0)).toBeGreaterThan(110));
  it("decodes an encoded polyline", () => {
    const pts = decodePolyline("_p~iF~ps|U_ulLnnqC_mqNvxq`@");
    expect(pts[0][0]).toBeCloseTo(38.5, 1);
    expect(pts).toHaveLength(3);
  });
  it("blocks invalid ride transitions", () => {
    expect(canTransition("REQUESTED", "ACCEPTED")).toBe(true);
    expect(canTransition("COMPLETED", "REQUESTED")).toBe(false);
    expect(canTransition("STARTED", "CANCELLED")).toBe(false);
  });
});
