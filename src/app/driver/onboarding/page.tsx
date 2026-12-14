"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { OnboardingForm } from "@/components/driver/OnboardingForm";
import { useDriverMe } from "@/hooks/useDriverMe";

export default function DriverOnboardingPage() {
  const router = useRouter();
  const { data, isPending } = useDriverMe();
  const profile = data?.driverProfile;
  const locked = profile && profile.status !== "REJECTED";

  // Pending/approved drivers have nothing to fill in here.
  useEffect(() => {
    if (locked) router.replace("/driver");
  }, [locked, router]);

  if (isPending || locked) return <div className="h-80 animate-pulse rounded-2xl bg-zinc-100" />;

  return (
    <div className="mx-auto max-w-lg rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm">
      <h1 className="text-xl font-bold text-zinc-900">Add your vehicle</h1>
      <p className="mt-1 mb-5 text-sm text-zinc-600">
        {profile?.status === "REJECTED"
          ? `Your last application was rejected: ${profile.rejectionReason}. Fix the details and resubmit.`
          : "Tell us what you drive. You can start taking rides once an admin approves you."}
      </p>
      <OnboardingForm previous={profile} />
    </div>
  );
}
