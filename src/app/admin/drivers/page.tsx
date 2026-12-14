import type { Metadata } from "next";
import { DriverApprovals } from "@/components/admin/DriverApprovals";

export const metadata: Metadata = { title: "Drivers · RideX Admin" };

export default function AdminDrivers() {
  return <DriverApprovals />;
}
