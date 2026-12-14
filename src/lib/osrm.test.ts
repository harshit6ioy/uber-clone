import { describe, expect, it, vi } from "vitest";
import { buildRouteUrl, getRoute, parseRoute } from "./osrm";

const okBody = {
  code: "Ok",
  routes: [
    {
      distance: 4697.4,
      duration: 343.7,
      geometry: {
        type: "LineString",
        coordinates: [
          [77.2167, 28.6315],
          [77.2295, 28.6129],
        ],
      },
    },
  ],
};

describe("osrm", () => {
  it("puts longitude first in the URL", () => {
    const url = buildRouteUrl(
      "https://osrm.test/",
      { lat: 28.6, lng: 77.2 },
      { lat: 28.7, lng: 77.1 },
    );
    expect(url).toBe(
      "https://osrm.test/route/v1/driving/77.2,28.6;77.1,28.7?overview=full&geometries=geojson",
    );
  });

  it("converts metres/seconds to km (1 decimal) and whole minutes (rounded up)", () => {
    expect(parseRoute(okBody as never)).toMatchObject({ distanceKm: 4.7, durationMin: 6 });
  });

  it("throws UPSTREAM_ERROR when there is no route", () => {
    expect(() => parseRoute({ code: "NoRoute" })).toThrow(/No road route/);
  });

  it("maps network failures to UPSTREAM_ERROR", async () => {
    const failing = vi.fn().mockRejectedValue(new Error("ECONNRESET"));
    await expect(getRoute({ lat: 1, lng: 1 }, { lat: 2, lng: 2 }, failing)).rejects.toMatchObject({
      code: "UPSTREAM_ERROR",
    });
  });

  it("returns the parsed route on success", async () => {
    const fake = vi.fn().mockResolvedValue(new Response(JSON.stringify(okBody)));
    const route = await getRoute(
      { lat: 28.6315, lng: 77.2167 },
      { lat: 28.6129, lng: 77.2295 },
      fake,
    );
    expect(route.distanceKm).toBe(4.7);
    expect(fake.mock.calls[0][0]).toContain("77.2167,28.6315;77.2295,28.6129");
  });
});
