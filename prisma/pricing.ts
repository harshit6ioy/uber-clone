// Default pricing in paise (₹1 = 100 paise). See docs/ARCHITECTURE.md section 4.1.
export const DEFAULT_PRICING = [
  { vehicleType: "BIKE", baseFare: 2000, perKm: 600, perMin: 50, minFare: 3000 },
  { vehicleType: "AUTO", baseFare: 3000, perKm: 1000, perMin: 100, minFare: 5000 },
  { vehicleType: "CAR", baseFare: 5000, perKm: 1400, perMin: 150, minFare: 9000 },
] as const;
