import { describe, expect, it } from "vitest";
import { geoJsonToLatLngs, parseCenter } from "./map-config";

describe("map config", () => {
  it("parses a valid center and falls back on bad input", () => {
    expect(parseCenter("19.07,72.87")).toEqual({ lat: 19.07, lng: 72.87 });
    expect(parseCenter("nonsense")).toEqual({ lat: 28.6139, lng: 77.209 });
    expect(parseCenter("200,10")).toEqual({ lat: 28.6139, lng: 77.209 });
    expect(parseCenter(undefined)).toEqual({ lat: 28.6139, lng: 77.209 });
  });

  it("flips GeoJSON [lng, lat] into Leaflet [lat, lng]", () => {
    expect(geoJsonToLatLngs([[77.2, 28.6]])).toEqual([[28.6, 77.2]]);
  });
});
