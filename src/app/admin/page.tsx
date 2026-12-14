import type { Metadata } from "next";
import { AdminOverview } from "@/components/admin/AdminOverview";

export const metadata: Metadata = { title: "Overview · RideX Admin" };

export default function AdminHome() {
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold text-zinc-900">Overview</h1>
      <AdminOverview />
    </div>
  );
}
