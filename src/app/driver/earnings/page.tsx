import type { Metadata } from "next";
import { EarningsView } from "@/components/earnings/EarningsView";

export const metadata: Metadata = { title: "Earnings · RideX" };

export default function DriverEarnings() {
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <h1 className="text-2xl font-bold text-zinc-900">Earnings</h1>
      <EarningsView />
    </div>
  );
}
