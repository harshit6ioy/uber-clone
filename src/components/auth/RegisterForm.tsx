"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { signIn } from "next-auth/react";
import { useState } from "react";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { apiFetch, ApiClientError } from "@/lib/api-client";
import { ROLE_HOME } from "@/lib/roles";
import { RegisterSchema } from "@/lib/validators/auth";

type FieldErrors = Partial<Record<"name" | "email" | "password" | "phone", string>>;
type Role = "RIDER" | "DRIVER";

const ROLE_OPTIONS: { value: Role; title: string; text: string }[] = [
  { value: "RIDER", title: "I want to ride", text: "Book bikes, autos and cars" },
  { value: "DRIVER", title: "I want to drive", text: "Earn by accepting rides" },
];

export function RegisterForm() {
  const router = useRouter();
  const [role, setRole] = useState<Role>("RIDER");
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    const form = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    const parsed = RegisterSchema.safeParse({ ...form, role });
    if (!parsed.success) {
      // Same Zod schema as the server, so users see errors before submitting.
      const flat = parsed.error.flatten().fieldErrors;
      setFieldErrors(
        Object.fromEntries(Object.entries(flat).map(([k, v]) => [k, v?.[0]])) as FieldErrors,
      );
      return;
    }
    setFieldErrors({});
    setLoading(true);
    try {
      await apiFetch("/api/auth/register", { method: "POST", body: JSON.stringify(parsed.data) });
      const res = await signIn("credentials", {
        email: parsed.data.email,
        password: parsed.data.password,
        redirect: false,
      });
      if (res?.error)
        throw new Error("Account created, but automatic login failed. Please log in.");
      router.replace(ROLE_HOME[role]);
      router.refresh();
    } catch (err) {
      setError(
        err instanceof ApiClientError || err instanceof Error ? err.message : "Sign-up failed",
      );
      setLoading(false);
    }
  }

  return (
    <>
      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        {error && <Alert>{error}</Alert>}
        <fieldset className="grid grid-cols-2 gap-3">
          <legend className="sr-only">Account type</legend>
          {ROLE_OPTIONS.map((o) => (
            <button
              key={o.value}
              type="button"
              aria-pressed={role === o.value}
              onClick={() => setRole(o.value)}
              className={`rounded-xl border p-3 text-left transition ${role === o.value ? "border-emerald-600 bg-emerald-50 ring-1 ring-emerald-600" : "border-zinc-300 hover:bg-zinc-50"}`}
            >
              <span className="block text-sm font-semibold text-zinc-900">{o.title}</span>
              <span className="block text-xs text-zinc-600">{o.text}</span>
            </button>
          ))}
        </fieldset>
        <Input label="Full name" name="name" autoComplete="name" error={fieldErrors.name} />
        <Input
          label="Email"
          name="email"
          type="email"
          autoComplete="email"
          error={fieldErrors.email}
        />
        <Input
          label="Mobile number (optional)"
          name="phone"
          type="tel"
          inputMode="numeric"
          placeholder="98XXXXXXXX"
          autoComplete="tel-national"
          error={fieldErrors.phone}
        />
        <Input
          label="Password"
          name="password"
          type="password"
          autoComplete="new-password"
          error={fieldErrors.password}
        />
        <Button type="submit" loading={loading} className="w-full">
          {role === "DRIVER" ? "Create driver account" : "Create rider account"}
        </Button>
        {role === "DRIVER" && (
          <p className="text-xs text-zinc-500">
            Next you&apos;ll add your vehicle. An admin approves drivers before they can go online.
          </p>
        )}
      </form>
      <p className="mt-6 text-center text-sm text-zinc-600">
        Already have an account?{" "}
        <Link href="/login" className="font-semibold text-emerald-700 hover:underline">
          Log in
        </Link>
      </p>
    </>
  );
}
