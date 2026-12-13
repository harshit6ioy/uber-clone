import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthCard } from "@/components/auth/AuthCard";
import { LoginForm } from "@/components/auth/LoginForm";
import { isGoogleEnabled } from "@/lib/auth";

export const metadata: Metadata = { title: "Log in · RideX" };

export default function LoginPage() {
  return (
    <AuthCard title="Welcome back" subtitle="Log in as a rider, driver or admin.">
      {/* LoginForm reads ?callbackUrl, so it renders at request time */}
      <Suspense fallback={<div className="h-64 animate-pulse rounded-xl bg-zinc-100" />}>
        <LoginForm googleEnabled={isGoogleEnabled} />
      </Suspense>
    </AuthCard>
  );
}
