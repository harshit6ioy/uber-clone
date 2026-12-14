import type { VehicleType } from "@/generated/prisma/enums";
import { calculateFare } from "@/lib/fare";
import { findNearbyDrivers } from "@/lib/matching";
import { getRoute, type RouteGeometry } from "@/lib/osrm";
import { getPricingRules, VEHICLE_TYPES } from "@/lib/pricing";
import type { FareEstimateInput } from "@/lib/validators/geo";

export type FareOption = {
  vehicleType: VehicleType;
  fare: number; // paise
  surgeMultiplier: number;
  nearbyDrivers: number;
};

export type FareEstimate = {
  distanceKm: number;
  durationMin: number;
  routeGeometry: RouteGeometry;
  options: FareOption[];
};

/** One OSRM call, fares for every vehicle type. Reused by POST /api/rides in Phase 5. */
export async function estimateFares({ pickup, drop }: FareEstimateInput): Promise<FareEstimate> {
  const [route, rules, nearby] = await Promise.all([
    getRoute(pickup, drop),
    getPricingRules(),
    findNearbyDrivers(pickup),
  ]);

  const surgeMultiplier = 1; // surge is an optional Phase 8 feature
  const options = VEHICLE_TYPES.map((vehicleType) => ({
    vehicleType,
    fare: calculateFare(rules[vehicleType], route.distanceKm, route.durationMin, surgeMultiplier),
    surgeMultiplier,
    nearbyDrivers: nearby.filter((d) => d.vehicleType === vehicleType).length,
  }));

  return {
    distanceKm: route.distanceKm,
    durationMin: route.durationMin,
    routeGeometry: route.geometry,
    options,
  };
}
