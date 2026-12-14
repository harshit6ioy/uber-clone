"use client";

import { useParams } from "next/navigation";
import { Suspense } from "react";
import { TripView } from "@/components/driver/TripView";

function WithId() {
  const { id } = useParams<{ id: string }>();
  return <TripView id={id} />;
}

export default function Page() {
  return (
    <Suspense fallback={<div className="h-96 animate-pulse rounded-2xl bg-zinc-100" />}>
      <WithId />
    </Suspense>
  );
}
