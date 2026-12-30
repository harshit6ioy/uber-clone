// Socket.IO event names and payloads shared by the browser, the Next.js API and
// socket-server/. See docs/ARCHITECTURE.md section 6.
//
// Server → client events and what each one carries:
//   ride:offer         { rideId, vehicleType, pickup, drop, distanceKm, durationMin,
//                        fare, boostAmount, pickupDistanceKm, expiresAt }
//                      pickup/drop are { lat, lng, address }; fare is the total in paise,
//                      including boostAmount (what the rider added, shown as "+₹20 boost")
//   ride:offer:closed  { rideId, reason: "TAKEN" | "CANCELLED" | "EXPIRED" }
//   ride:accepted      { rideId }
//   ride:status        { rideId, status, at, cancelledBy? }
//   driver:location    { rideId, lat, lng, heading?, at }
//   rider:location     { rideId, lat, lng, at }
//   driver:approval    { status: "APPROVED" | "REJECTED", reason? }

export const rooms = {
  user: (userId) => `user:${userId}`,
  ride: (rideId) => `ride:${rideId}`,
};
