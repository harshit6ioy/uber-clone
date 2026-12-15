import { describe, expect, it, vi } from "vitest";
import { addressLabel, reverseGeocode, searchPlaces, shortLabel } from "./geocode";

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

  it("builds colony-level labels from address parts", () => {
    const base = { display_name: "x", lat: "0", lon: "0" };
    expect(
      addressLabel({
        ...base,
        name: "Outer Circle",
        address: { road: "Outer Circle", suburb: "Connaught Place", city: "New Delhi" },
      }),
    ).toEqual({ label: "Outer Circle, Connaught Place, New Delhi", vague: false });
    expect(
      addressLabel({
        ...base,
        name: "PAP Chowk",
        address: { junction: "PAP Chowk", road: "GT road", city: "Jalandhar" },
      }),
    ).toEqual({ label: "PAP Chowk, GT road, Jalandhar", vague: false });
    expect(
      addressLabel({
        ...base,
        address: {
          house_number: "12",
          road: "Lajpat Rai Road",
          neighbourhood: "Model Town",
          suburb: "Ward 4",
          city: "Jalandhar",
        },
      }),
    ).toEqual({ label: "12, Lajpat Rai Road, Model Town, Ward 4, Jalandhar", vague: false });
    expect(
      addressLabel({ ...base, address: { city: "Jalandhar", county: "Jalandhar I" } }),
    ).toEqual({ label: "Jalandhar", vague: true });
  });

  it("adds the nearest colony from Overpass when the spot is city-level only", async () => {
    const fake = vi.fn(async (url: URL | string) => {
      if (String(url).includes("interpreter")) {
        return json({
          elements: [
            { lat: 31.33, lon: 75.6, tags: { name: "Far Nagar" } },
            { center: { lat: 31.3141, lon: 75.6042 }, tags: { name: "Guru Nanak Colony" } },
          ],
        });
      }
      return json({
        display_name: "Jalandhar",
        lat: "31.314",
        lon: "75.604",
        address: { city: "Jalandhar" },
      });
    });
    const r = await reverseGeocode(31.314, 75.604, fake as unknown as typeof fetch);
    expect(r.label).toBe("Near Guru Nanak Colony, Jalandhar");
    const nominatimUrl = fake.mock.calls[0][0] as URL;
    expect(nominatimUrl.searchParams.get("zoom")).toBe("18");
    expect(nominatimUrl.searchParams.get("addressdetails")).toBe("1");
  });

  it("keeps the city label when Overpass fails", async () => {
    const fake = vi.fn(async (url: URL | string) =>
      String(url).includes("interpreter")
        ? new Response("busy", { status: 504 })
        : json({
            display_name: "Jalandhar",
            lat: "31.2",
            lon: "75.5",
            address: { city: "Jalandhar" },
          }),
    );
    const r = await reverseGeocode(31.2, 75.5, fake as unknown as typeof fetch);
    expect(r.label).toBe("Jalandhar");
  });
});
