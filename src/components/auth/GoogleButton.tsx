"use client";

import { signIn } from "next-auth/react";
import { Button } from "@/components/ui/Button";

export function GoogleButton({ callbackUrl = "/" }: { callbackUrl?: string }) {
  return (
    <>
      <div className="my-5 flex items-center gap-3 text-xs text-zinc-400">
        <span className="h-px flex-1 bg-zinc-200" /> or <span className="h-px flex-1 bg-zinc-200" />
      </div>
      <Button
        type="button"
        variant="secondary"
        className="w-full"
        onClick={() => signIn("google", { callbackUrl })}
      >
        Continue with Google (riders)
      </Button>
    </>
  );
}
