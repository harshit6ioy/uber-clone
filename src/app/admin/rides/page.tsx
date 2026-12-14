import type { Metadata } from "next";
import { RideMonitor } from "@/components/admin/RideMonitor";

export const metadata: Metadata = { title: "Rides · RideX Admin" };

export default function AdminRides() {
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <h1 className="text-2xl font-bold text-zinc-900">Rides</h1>
      <RideMonitor />
    </div>
  );
}
