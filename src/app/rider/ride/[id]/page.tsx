"use client";

import { useParams } from "next/navigation";
import { Suspense } from "react";
import { RideTracker } from "@/components/ride/RideTracker";

function WithId() {
  const { id } = useParams<{ id: string }>();
  return <RideTracker id={id} />;
}

export default function Page() {
  return (
    <Suspense fallback={<div className="h-96 animate-pulse rounded-2xl bg-zinc-100" />}>
      <WithId />
    </Suspense>
  );
}
