import type { Metadata } from "next";
import { DriverDashboard } from "@/components/driver/DriverDashboard";

export const metadata: Metadata = { title: "Driver · RideX" };

export default function DriverHome() {
  return <DriverDashboard />;
}
