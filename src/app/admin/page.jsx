import { AdminOverview } from "@/components/admin/AdminOverview";

export const metadata = { title: "Overview · RideX Admin" };

export default function AdminHome() {
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold text-ink">Overview</h1>
      <AdminOverview />
    </div>
  );
}
