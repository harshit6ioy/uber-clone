"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { ME_KEY } from "@/hooks/useMe";
import { apiFetch } from "@/lib/api-client";
import { Phone } from "@/lib/validators/auth";

/** Asks for a mobile number (Google sign-ups don't have one). Shown before booking. */
export function PhoneForm() {
  const queryClient = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const save = useMutation({
    mutationFn: (phone: string) =>
      apiFetch("/api/me", { method: "PATCH", body: JSON.stringify({ phone }) }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ME_KEY }),
    onError: (err) => setError(err.message),
  });

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const parsed = Phone.safeParse(new FormData(e.currentTarget).get("phone"));
    if (!parsed.success) return setError(parsed.error.issues[0].message);
    setError(null);
    save.mutate(parsed.data);
  }

  return (
    <form onSubmit={onSubmit} className="space-y-3 rounded-xl border border-line p-3">
      <p className="text-sm text-ink">
        Add your mobile number so your driver can call you at pickup. It is shared only during the
        ride.
      </p>
      <Input
        label="Mobile number"
        name="phone"
        type="tel"
        inputMode="numeric"
        placeholder="98XXXXXXXX"
        autoComplete="tel-national"
        error={error ?? undefined}
      />
      <Button type="submit" className="w-full" loading={save.isPending}>
        Save number
      </Button>
    </form>
  );
}
