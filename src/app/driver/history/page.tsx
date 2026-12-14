import type { Metadata } from "next";
import { RideHistory } from "@/components/history/RideHistory";

export const metadata: Metadata = { title: "My trips · RideX" };

export default function DriverHistory() {
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <h1 className="text-2xl font-bold text-zinc-900">My trips</h1>
      <RideHistory role="driver" />
    </div>
  );
}
