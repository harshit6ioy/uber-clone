import { handler, ok } from "@/lib/api";
import { loadRideFor } from "@/lib/rides";

export const GET = handler<{ params: { id: string } }>(null, async (_r, { params }, user) => {
  const { ride, isRider } = await loadRideFor(params.id, user);
  const { otp, ...rest } = ride;
  return ok({
    ...rest,
    otp: isRider ? otp : undefined, // only the rider sees the OTP
    driver: ride.driver && {
      name: ride.driver.user.name, vehicleName: ride.driver.vehicleName, vehicleNo: ride.driver.vehicleNo,
      rating: ride.driver.rating, lat: ride.driver.lat, lng: ride.driver.lng,
    },
  });
});
