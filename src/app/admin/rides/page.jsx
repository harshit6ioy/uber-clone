import { RideMonitor } from "@/components/admin/RideMonitor";

export const metadata = { title: "Rides · RideX Admin" };

export default function AdminRides() {
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <h1 className="text-2xl font-bold text-ink">Rides</h1>
      <RideMonitor />
    </div>
  );
}
