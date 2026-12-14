import type { Metadata } from "next";
import { PricingEditor } from "@/components/admin/PricingEditor";

export const metadata: Metadata = { title: "Pricing · RideX Admin" };

export default function AdminPricing() {
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold text-zinc-900">Pricing</h1>
        <p className="text-sm text-zinc-600">
          Fare = max(minimum, base + per km × distance + per minute × time), rounded up to the
          rupee. Rides already booked keep their upfront fare.
        </p>
      </div>
      <PricingEditor />
    </div>
  );
}
