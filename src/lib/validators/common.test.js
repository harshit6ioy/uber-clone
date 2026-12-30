import { describe, expect, it } from "vitest";
import { Pagination, Place, Point } from "./common";

describe("common validators", () => {
  it("rejects out-of-range coordinates", () => {
    expect(Point.safeParse({ lat: 91, lng: 0 }).success).toBe(false);
    expect(Point.safeParse({ lat: 28.6, lng: 77.2 }).success).toBe(true);
  });

  it("trims and requires an address", () => {
    expect(Place.safeParse({ lat: 1, lng: 1, address: "   " }).success).toBe(false);
    expect(Place.parse({ lat: 1, lng: 1, address: " CP, Delhi " }).address).toBe("CP, Delhi");
  });

  it("coerces and caps pagination", () => {
    expect(Pagination.parse({})).toEqual({ page: 1, limit: 20 });
    expect(Pagination.parse({ page: "2", limit: "10" })).toEqual({ page: 2, limit: 10 });
    expect(Pagination.safeParse({ limit: "500" }).success).toBe(false);
  });
});
