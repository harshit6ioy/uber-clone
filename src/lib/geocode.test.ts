import { describe, expect, it, vi } from "vitest";
import { reverseGeocode, searchPlaces, shortLabel } from "./geocode";

const indiaGate = {
  display_name: "India Gate, Kartavya Path, Chanakya Puri Tehsil, New Delhi, Delhi, 110001, India",
  lat: "28.6129332",
  lon: "77.2294928",
};
const json = (body: unknown) => new Response(JSON.stringify(body));

describe("geocode", () => {
  it("shortens long Nominatim names", () => {
    expect(shortLabel(indiaGate)).toBe(
      "India Gate, Kartavya Path, Chanakya Puri Tehsil, New Delhi",
    );
  });

  it("searches once and serves repeats from the cache (case/space-insensitive)", async () => {
    const fake = vi.fn().mockImplementation(async () => json([indiaGate]));
    const first = await searchPlaces("Unique Gate Query", fake);
    const second = await searchPlaces("  unique   gate query ", fake);
    expect(first).toEqual([
      { label: expect.stringContaining("India Gate"), lat: 28.6129332, lng: 77.2294928 },
    ]);
    expect(second).toEqual(first);
    expect(fake).toHaveBeenCalledTimes(1);
    const url = fake.mock.calls[0][0] as URL;
    expect(url.pathname).toBe("/search");
    expect(url.searchParams.get("format")).toBe("jsonv2");
    expect(fake.mock.calls[0][1].headers["User-Agent"]).toBeTruthy();
  });

  it("labels unknown reverse lookups by coordinates", async () => {
    const fake = vi.fn().mockResolvedValue(json({ error: "Unable to geocode" }));
    const r = await reverseGeocode(10.12345, 20.54321, fake);
    expect(r.label).toBe("Pinned location (10.1235, 20.5432)");
  });

  it("maps HTTP errors to UPSTREAM_ERROR", async () => {
    const fake = vi.fn().mockResolvedValue(new Response("busy", { status: 429 }));
    await expect(searchPlaces("another query", fake)).rejects.toMatchObject({
      code: "UPSTREAM_ERROR",
    });
  });
});
