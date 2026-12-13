"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { getSession, signIn } from "next-auth/react";
import { useState } from "react";
import { GoogleButton } from "@/components/auth/GoogleButton";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { safeCallbackUrl } from "@/lib/roles";

const ERROR_TEXT: Record<string, string> = {
  CredentialsSignin: "Wrong email or password, or the account is deactivated.",
  AccessDenied: "This account can't sign in. It may be deactivated.",
  OAuthAccountNotLinked:
    "This email is already registered with a password. Log in with it instead.",
};

export function LoginForm({ googleEnabled }: { googleEnabled: boolean }) {
  const router = useRouter();
  const params = useSearchParams();
  const callbackUrl = params.get("callbackUrl");
  const [error, setError] = useState<string | null>(() => {
    const e = params.get("error");
    return e ? (ERROR_TEXT[e] ?? "Login failed. Please try again.") : null;
  });
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    const form = new FormData(e.currentTarget);
    const res = await signIn("credentials", {
      email: form.get("email"),
      password: form.get("password"),
      redirect: false,
    });
    if (!res || res.error) {
      setError(ERROR_TEXT[res?.error ?? ""] ?? res?.error ?? "Login failed. Please try again.");
      setLoading(false);
      return;
    }
    const session = await getSession();
    const role = session?.user.role;
    router.replace(role ? safeCallbackUrl(callbackUrl, role) : "/");
    router.refresh();
  }

  return (
    <>
      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        {error && <Alert>{error}</Alert>}
        <Input label="Email" name="email" type="email" autoComplete="email" required />
        <Input
          label="Password"
          name="password"
          type="password"
          autoComplete="current-password"
          required
        />
        <Button type="submit" loading={loading} className="w-full">
          Log in
        </Button>
      </form>
      {googleEnabled && <GoogleButton />}
      <p className="mt-6 text-center text-sm text-zinc-600">
        New to RideX?{" "}
        <Link href="/register" className="font-semibold text-emerald-700 hover:underline">
          Create an account
        </Link>
      </p>
    </>
  );
}
